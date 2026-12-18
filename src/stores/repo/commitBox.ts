import type { Commit, GitAction, WorkingTreeFile } from '@/types/git'
import { sortFilesForDisplay } from '@/features/working-tree/fileStatus'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { useUiStore } from '@/stores/ui'
import type { RepositoryState } from './types'

type CommitBoxStore = RepositoryState & {
  canCommit: boolean
  headCommit: Commit | undefined
  repository: RepositoryState['repository']
  stagedFiles: { length: number }
  unstagedFiles: RepositoryState['workingTree']
  workingTree: RepositoryState['workingTree']
  runAction(action: GitAction, options?: { skipConfirm?: boolean }): Promise<boolean>
}

/** One action for the whole selection; `meta.paths` avoids a snapshot per file. */
function pathsAction(
  kind: GitAction['kind'],
  files: WorkingTreeFile[],
): GitAction {
  // A partially staged file can appear in both panes; act on its path once.
  const paths = [...new Set(files.map((file) => file.path))]
  return paths.length === 1
    ? { kind, target: paths[0] }
    : { kind, meta: { paths } }
}

export const commitBoxActions = {
  async toggleStaged(this: CommitBoxStore, fileId: string): Promise<void> {
    const file = this.workingTree.find((f) => f.id === fileId)
    if (!file) return
    const diffStore = useRepoDiffStore()
    const followsSelection =
      !file.staged &&
      diffStore.selectedFilePath === file.path &&
      diffStore.selectedFileStaged === false
    const unstagedIndex = followsSelection
      ? sortFilesForDisplay(this.unstagedFiles).findIndex((f) => f.path === file.path)
      : -1
    const ok = await this.runAction({
      kind: file.staged ? 'unstage' : 'stage',
      target: file.path,
    })
    if (!ok || !followsSelection) return

    // Staging the open file advances to the next pending unstaged file so the
    // user can keep working through the list without reselecting.
    const remaining = sortFilesForDisplay(this.unstagedFiles)
    if (remaining.length === 0) {
      const staged = this.workingTree.find((f) => f.path === file.path && f.staged)
      if (staged) diffStore.selectFile(staged.path, { staged: true })
      else diffStore.selectFile(null)
      return
    }
    const next = remaining[Math.min(Math.max(unstagedIndex, 0), remaining.length - 1)]
    diffStore.selectFile(next.path, { staged: next.staged })
  },

  async resolveConflictOurs(this: CommitBoxStore, path: string): Promise<void> {
    await this.runAction({ kind: 'resolve-conflict-ours', target: path }, { skipConfirm: true })
    await useRepoDiffStore().afterConflictAction(path)
  },

  async resolveConflictTheirs(this: CommitBoxStore, path: string): Promise<void> {
    await this.runAction({ kind: 'resolve-conflict-theirs', target: path }, { skipConfirm: true })
    await useRepoDiffStore().afterConflictAction(path)
  },

  async saveConflictResolution(
    this: CommitBoxStore,
    path: string,
    content: string,
  ): Promise<boolean> {
    return this.runAction(
      { kind: 'save-conflict-resolution', target: path, meta: { content } },
      { skipConfirm: true },
    )
  },

  async markConflict(this: CommitBoxStore, path: string): Promise<void> {
    await this.runAction({ kind: 'mark-conflict', target: path }, { skipConfirm: true })
    await useRepoDiffStore().afterConflictAction(path)
  },

  async markConflictResolved(this: CommitBoxStore, path: string): Promise<void> {
    await this.runAction({ kind: 'mark-conflict-resolved', target: path }, { skipConfirm: true })
    await useRepoDiffStore().afterConflictAction(path)
  },

  /** Marks every conflicted file resolved by staging it as-is. */
  async markAllConflictsResolved(this: CommitBoxStore): Promise<boolean> {
    const paths = [
      ...new Set(
        this.workingTree
          .filter((file) => file.status === 'conflicted')
          .map((file) => file.path),
      ),
    ]
    if (paths.length === 0) return false
    const selected = useRepoDiffStore().selectedFilePath
    const ok = await this.runAction(
      { kind: 'mark-conflicts-resolved', meta: { paths } },
      { skipConfirm: true },
    )
    if (selected) await useRepoDiffStore().afterConflictAction(selected)
    return ok
  },

  async applyStashFile(this: CommitBoxStore, stashRef: string, path: string): Promise<boolean> {
    return this.runAction(
      { kind: 'apply-stash-file', target: path, meta: { stash: stashRef } },
      { skipConfirm: true },
    )
  },

  async stashSelectedFiles(this: CommitBoxStore): Promise<boolean> {
    const files = useRepoDiffStore().selectedFiles.filter(
      (file) => file.status !== 'conflicted',
    )
    if (files.length === 0) return false
    const paths = [...new Set(files.map((file) => file.path))]
    const branch = this.repository?.currentBranch
    const message = branch ? `WIP on ${branch}` : 'WIP'
    const ok = await this.runAction({
      kind: 'stash-files',
      meta: { paths, message },
    })
    if (ok) useRepoDiffStore().clearFileSelection()
    return ok
  },

  async stageSelectedFiles(this: CommitBoxStore): Promise<boolean> {
    const files = useRepoDiffStore().selectedFiles.filter(
      (file) => !file.staged && file.status !== 'conflicted',
    )
    if (files.length === 0) return false
    const ok = await this.runAction(pathsAction('stage', files))
    if (ok) useRepoDiffStore().clearFileSelection()
    return ok
  },

  async unstageSelectedFiles(this: CommitBoxStore): Promise<boolean> {
    const files = useRepoDiffStore().selectedFiles.filter((file) => file.staged)
    if (files.length === 0) return false
    const ok = await this.runAction(pathsAction('unstage', files))
    if (ok) useRepoDiffStore().clearFileSelection()
    return ok
  },

  async discardSelectedFiles(this: CommitBoxStore): Promise<boolean> {
    const files = useRepoDiffStore().selectedFiles.filter(
      (file) => file.status !== 'conflicted',
    )
    if (files.length === 0) return false
    const ok = await this.runAction(pathsAction('discard-file', files))
    if (ok) useRepoDiffStore().clearFileSelection()
    return ok
  },

  stageAll(this: CommitBoxStore): void {
    void this.runAction({ kind: 'stage-all' })
  },

  unstageAll(this: CommitBoxStore): void {
    void this.runAction({ kind: 'unstage-all' })
  },

  async discardAllChanges(this: CommitBoxStore): Promise<void> {
    if (this.workingTree.length === 0) return
    if (this.stagedFiles.length > 0) {
      const ok = await this.runAction({ kind: 'unstage-all' }, { skipConfirm: true })
      if (!ok) return
    }
    await this.runAction({ kind: 'discard-all' })
  },

  setAmend(this: CommitBoxStore, value: boolean): void {
    const next = Boolean(value)
    if (next === this.amend) return
    if (next) {
      const head = this.headCommit
      if (!head) return
      this.preAmendDraft = {
        message: this.commitMessage,
        description: this.commitDescription,
      }
      this.amend = true
      this.commitMessage = head.subject ?? ''
      this.commitDescription = head.body ?? ''
    } else {
      this.amend = false
      if (this.preAmendDraft) {
        this.commitMessage = this.preAmendDraft.message
        this.commitDescription = this.preAmendDraft.description
        this.preAmendDraft = null
      }
    }
  },

  async commit(this: CommitBoxStore, options: { thenPush?: boolean; forcePush?: boolean } = {}): Promise<void> {
    if (!this.canCommit) return
    const { thenPush = false, forcePush = false } = options

    let kind: GitAction['kind']
    if (thenPush && forcePush) {
      kind = 'commit-and-force-push'
    } else if (thenPush) {
      kind = 'commit-and-push'
    } else {
      kind = this.amend ? 'amend' : 'commit'
    }

    const ok = await this.runAction({
      kind,
      meta: {
        message: this.commitMessage,
        body: this.commitDescription,
        signOff: useUiStore().signOffCommit,
        sign: useUiStore().signCommit,
        amend: this.amend,
      },
    })
    // Keep the draft when the commit fails (hook, auth, signing): the message
    // the user typed must survive so they can fix the problem and retry.
    if (!ok) return
    // Close the open working-tree file diff so the commit graph is visible again.
    useRepoDiffStore().selectFile(null)
    this.commitMessage = ''
    this.commitDescription = ''
    this.amend = false
    this.preAmendDraft = null
  },
}
