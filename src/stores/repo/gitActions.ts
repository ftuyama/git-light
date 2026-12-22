import type { GitAction } from '@/types/git'
import type { Branch } from '@/types/git'
import { credentialHintFor } from '@shared/git/credentialHints'
import { isDestructiveAction } from '@shared/git/destructive'
import { gitService } from '@/lib/git'
import { saveBranchFavorites } from '@/lib/tauri/favorites'
import { usePromptStore } from '@/stores/prompt'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { useSelectionStore, PENDING_BRANCH_ROW } from '@/stores/selection'
import { useToastStore } from '@/stores/toast'
import { useUiStore } from '@/stores/ui'
import { useGitOutputStore } from '@/stores/gitOutput'
import { mergeMetaForMode, type MergeMode } from '@/lib/mergeMode'
import { sameRepoPath } from '@/lib/git/repoPath'
import { findWorktreeForBranch } from '@/lib/git/worktree'
import { persistResolvedConflictFiles } from '@/lib/conflicts/resolvedStore'
import { translate } from '@/locales'
import {
  conflictResolutionPaths,
  describeAction,
  isBranchSwitchAction,
  isOperationAdvanceAction,
  labelForOperation,
  scopesForAction,
} from './actionHelpers'
import { headCommitIndex as computeHeadCommitIndex } from '@/lib/graph/pendingGraphRow'
import { suppressWatcherRefresh } from './refreshScheduler'
import type { RepositoryState } from './types'
import type { PullDefault } from '@/lib/preferences'

/** Silent background fetch (auto-fetch) bookkeeping. A `setTimeout` chain
 * (not `setInterval`) so a slow fetch never overlaps the next tick. */
let autoFetchTimer: ReturnType<typeof setTimeout> | undefined
let autoFetchInFlight = false
/** Serializes favorite writes so rapid toggles cannot land out of order. */
let favoritesQueue: Promise<void> = Promise.resolve()

function clearAutoFetchTimer(): void {
  if (autoFetchTimer !== undefined) {
    clearTimeout(autoFetchTimer)
    autoFetchTimer = undefined
  }
}

/** True while a silent auto-fetch is running. `lifecycle.onProgress`
 * uses this to ignore backend progress noise from background fetches. */
export function isAutoFetchInFlight(): boolean {
  return autoFetchInFlight
}

/** True for the git checkout actions, which can be blocked by local changes. */
function isCheckoutAction(kind: GitAction['kind']): boolean {
  return kind === 'checkout' || kind === 'checkout-commit' || kind === 'checkout-tag'
}

/** Actions that end in a plain `git push`, so a non-fast-forward rejection can
 * be recovered by pulling the remote commits or force-pushing over them. */
function isPushAction(kind: GitAction['kind']): boolean {
  return kind === 'push' || kind === 'commit-and-push'
}

/** Resolve a repo-relative path for filesystem/shell APIs, rejecting traversal. */
function resolveRepoPath(root: string, target: string): string | null {
  const full = target.startsWith('/') ? target : `${root}/${target}`
  const resolved: string[] = []
  for (const part of full.split('/')) {
    if (part === '..') {
      if (resolved.length === 0 || resolved[resolved.length - 1] === '..') return null
      resolved.pop()
    } else {
      resolved.push(part)
    }
  }
  const safe = resolved.join('/')
  // Boundary check: `/x/repo` must not accept `/x/repo-evil/file`.
  const rootPrefix = root.endsWith('/') ? root : `${root}/`
  return safe === root || safe.startsWith(rootPrefix) ? safe : null
}

type GitActionsStore = RepositoryState & {
  inProgressOperation: boolean
  refreshSnapshot: (
    scopes?: import('@shared/git/models').SnapshotScope[],
    extra?: Pick<import('@shared/git/models').SnapshotOptions, 'invalidateCommits'>,
  ) => Promise<void>
  runAction(action: GitAction, options?: { skipConfirm?: boolean }): Promise<boolean>
  syncResolvedConflictPaths(action: GitAction): void
  switchRepository(path: string): Promise<boolean>
  runPullDefault(): Promise<boolean>
  runPullMode(mode: PullDefault): Promise<boolean>
  restartAutoFetch(): void
  stopAutoFetch(): void
  runAutoFetch(): Promise<void>
  checkoutBranchForIntegrate(branch: Branch): Promise<boolean>
  checkoutAtHost(name: string, remote?: string): Promise<boolean>
  removeWorktreeAndDeleteBranch(worktreePath: string, branchName: string): Promise<void>
  beginCreateBranch(options?: { startPoint?: string; sha?: string }): void
  submitBranchCreation(name: string): Promise<void>
}

export const gitActions = {
  async runAction(
    this: GitActionsStore,
    action: GitAction,
    options?: { skipConfirm?: boolean },
  ): Promise<boolean> {
    // One git action at a time: two concurrent runs would clobber the shared
    // operation banner and let a second `git` race the first one.
    if (this.busyAction) return false
    const startPath = this.repository?.path
    if (!options?.skipConfirm && isDestructiveAction(action.kind)) {
      if (!startPath) return false
      // Defer until after context menus restore focus to their trigger.
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => resolve())
        })
      })
      const ok = await usePromptStore().confirm({
        title: translate('shell.prompts.confirmDestructive'),
        message: describeAction(action),
        confirmLabel: translate('shell.prompts.destructiveContinue'),
        danger: true,
      })
      if (!ok) return false
      // The dialog is not modal to the tab bar: if the user switched
      // repositories while it was open, the action must not run against the
      // repository they are now looking at.
      if (!sameRepoPath(startPath, this.repository?.path)) return false
    }

    if (action.kind === 'open-terminal') {
      // No embedded terminal: always open the system terminal.
      await gitService.openTerminal(this.repository?.path)
      return true
    }

    if (action.kind === 'reveal-in-finder' && action.target && this.repository) {
      const safe = resolveRepoPath(this.repository.path, action.target)
      if (!safe) {
        useToastStore().push(translate('shell.toasts.invalidPath'), 'error')
        return false
      }
      await gitService.revealPath(safe)
      return true
    }

    if (action.kind === 'open-file' && action.target && this.repository) {
      const safe = resolveRepoPath(this.repository.path, action.target)
      if (!safe) {
        useToastStore().push(translate('shell.toasts.invalidPath'), 'error')
        return false
      }
      try {
        await gitService.openPath(safe)
      } catch {
        useToastStore().push(
          translate('shell.toasts.couldNotOpen', { path: action.target }),
          'error',
        )
        return false
      }
      return true
    }

    if (action.kind === 'open-in-editor' && action.target && this.repository) {
      const safe = resolveRepoPath(this.repository.path, action.target)
      if (!safe) {
        useToastStore().push(translate('shell.toasts.invalidPath'), 'error')
        return false
      }
      try {
        await gitService.openInEditor(this.repository.path, action.target)
      } catch (error) {
        const fallback = translate('shell.toasts.couldNotOpen', { path: action.target })
        const message =
          typeof error === 'string' && error.trim()
            ? error
            : error instanceof Error && error.message.trim()
              ? error.message
              : fallback
        useToastStore().push(message, 'error')
        return false
      }
      return true
    }

    if (action.kind === 'open-diff-tool' && action.target && this.repository) {
      const safe = resolveRepoPath(this.repository.path, action.target)
      if (!safe) {
        useToastStore().push(translate('shell.toasts.invalidPath'), 'error')
        return false
      }
      try {
        await gitService.openInDiffTool(
          this.repository.path,
          action.target,
          action.meta?.staged === true,
          useUiStore().mergeTool || undefined,
        )
      } catch (error) {
        const fallback = translate('shell.toasts.couldNotOpen', { path: action.target })
        const message =
          typeof error === 'string' && error.trim()
            ? error
            : error instanceof Error && error.message.trim()
              ? error.message
              : fallback
        useToastStore().push(message, 'error')
        return false
      }
      return true
    }

    if (action.kind === 'open-merge-tool' && action.target && this.repository) {
      const safe = resolveRepoPath(this.repository.path, action.target)
      if (!safe) {
        useToastStore().push(translate('shell.toasts.invalidPath'), 'error')
        return false
      }
      let opened = false
      try {
        opened = await gitService.openInMergeTool(
          this.repository.path,
          action.target,
          useUiStore().mergeTool || undefined,
        )
      } catch (error) {
        const fallback = translate('shell.toasts.couldNotOpen', { path: action.target })
        const message =
          typeof error === 'string' && error.trim()
            ? error
            : error instanceof Error && error.message.trim()
              ? error.message
              : fallback
        useToastStore().push(message, 'error')
        return false
      }
      if (!opened) {
        const viewSettings = await usePromptStore().confirm({
          title: translate('shell.mergeTool.notFound'),
          message: translate('shell.mergeTool.notFound'),
          confirmLabel: translate('shell.mergeTool.viewSettings'),
          cancelLabel: translate('common.actions.cancel'),
        })
        if (viewSettings) useUiStore().openSettings('settings-merge-tool')
        return false
      }
      return true
    }

    if (action.kind === 'refresh') {
      this.busyAction = 'refresh'
      this.operation = translate('shell.operations.refreshing')
      this.refreshing = true
      try {
        await this.refreshSnapshot(undefined, { invalidateCommits: true })
      } finally {
        this.refreshing = false
        this.busyAction = null
        this.operation = null
      }
      useToastStore().push(translate('shell.toasts.refreshed'), 'success')
      return true
    }

    const toast = useToastStore()
    // A new action supersedes a previous failure notice.
    toast.dismissAlert()
    const switchingBranch = isBranchSwitchAction(action.kind)
    // Git emits HEAD/index events while the action runs; pause watcher-driven
    // refreshes for the whole action and let the post-action refresh below
    // paint the final state once.
    suppressWatcherRefresh()
    this.busyAction = action.kind
    this.operation = labelForOperation(action)
    this.branchSwitching = switchingBranch
    this.canCancel = [
      'fetch',
      'pull',
      'push',
      'push-tags',
      'force-push',
      'commit-and-push',
      'commit-and-force-push',
      'sync',
      'fetch-all',
    ].includes(action.kind)

    const result = await (async () => {
      try {
        return await gitService.execute(action)
      } finally {
        this.operation = null
        this.operationPhase = null
        this.busyAction = null
        this.branchSwitching = false
        this.canCancel = false
      }
    })()

    // Removing a worktree with uncommitted files is refused by git. Ask
    // separately before forcing it, since the changes will be lost.
    if (
      !result.ok &&
      action.kind === 'worktree-remove' &&
      result.errorCode === 'DirtyWorktree' &&
      action.meta?.force !== true
    ) {
      const ok = await usePromptStore().confirm({
        title: translate('shell.prompts.worktreeHasChangesTitle'),
        message: translate('shell.prompts.worktreeHasChangesMessage'),
        confirmLabel: translate('shell.prompts.worktreeForceRemove'),
        danger: true,
      })
      if (!ok || !sameRepoPath(startPath, this.repository?.path)) return false
      return this.runAction(
        { ...action, meta: { ...(action.meta ?? {}), force: true } },
        { skipConfirm: true },
      )
    }

    // A rejected push of the current branch gets its own recovery bar below;
    // toasting the raw git stderr ("To github.com:…") would only repeat the
    // same failure. `force-push` always pushes the current branch, so a push
    // of another branch (from the branch menu) cannot be recovered that way.
    const currentBranch = this.repository?.currentBranch
    const pushRejected =
      !result.ok &&
      result.errorCode === 'RemoteRejected' &&
      isPushAction(action.kind) &&
      Boolean(currentBranch) &&
      (action.target ?? currentBranch) === currentBranch

    const blockingFiles =
      !result.ok && result.errorCode === 'DirtyWorktree' && isCheckoutAction(action.kind)
        ? (result.files ?? [])
        : []
    if (!result.ok && blockingFiles.length > 0) {
      toast.showAlert({
        title: translate('shell.prompts.checkoutFailedTitle'),
        message: translate('shell.prompts.checkoutFailedMessage', {
          count: blockingFiles.length,
        }),
      })
    } else if (!pushRejected) {
      const hint =
        !result.ok && result.errorCode ? credentialHintFor(result.errorCode) : undefined
      const toastMessage = hint ? `${result.message} — ${hint}` : result.message
      if (result.noop) {
        toast.push(translate('workingTree.stash.nothingToStash'), 'info')
      } else {
        toast.push(toastMessage, result.ok ? 'success' : 'error')
      }
    }
    useGitOutputStore().log(startPath, action, result)
    // A switch while the action ran means the result belongs to the outgoing
    // repository: leave the tab on screen untouched.
    if (!sameRepoPath(startPath, this.repository?.path)) return result.ok
    // Git may still deliver debounced events from the action; keep the
    // watcher quiet until the refresh below has painted the final state.
    suppressWatcherRefresh()
    if (result.ok) {
      this.refreshing = true
      try {
        await this.refreshSnapshot(scopesForAction(action.kind))
      } finally {
        this.refreshing = false
      }
      this.syncResolvedConflictPaths(action)
      if (switchingBranch) {
        // Show the new HEAD centered, instead of the newest commit from any
        // branch, so commits on both sides of it stay visible.
        const headIndex = computeHeadCommitIndex(this.commits, this.repository?.headSha)
        const headSha = headIndex >= 0 ? this.commits[headIndex].sha : this.commits[0]?.sha
        useSelectionStore().revealCommit(headSha ?? null)
        useRepoDiffStore().resetOnRepoClose()
      }
    } else if (result.errorCode === 'MergeConflict' || this.inProgressOperation) {
      // A conflicting merge/rebase/cherry-pick leaves worktree state the UI
      // must show immediately; watcher events fired during the action were
      // suppressed, so refresh status here instead of waiting for the next one.
      await this.refreshSnapshot(['status', 'branches'])
      if (isOperationAdvanceAction(action.kind)) {
        this.syncResolvedConflictPaths(action)
      }
    }

    // A non-fast-forward rejection is the one push failure with a safe next
    // step, so offer it here instead of leaving the user with a toast.
    if (pushRejected) {
      const choice = await usePromptStore().confirmChoice({
        title: translate('shell.prompts.pushRejectedTitle'),
        message: translate('shell.prompts.pushRejectedMessage', { branch: currentBranch }),
        yesLabel: translate('shell.toolbar.pullFf'),
        noLabel: translate('shell.prompts.forcePush'),
        cancelLabel: translate('common.actions.cancel'),
        alternateDanger: true,
      })
      // The dialog is not modal to the tab bar: the user may have switched
      // repositories while it was open.
      if (!sameRepoPath(startPath, this.repository?.path)) return false
      if (choice === 'yes') return this.runPullMode('ff')
      if (choice === 'no') return this.runAction({ kind: 'force-push' }, { skipConfirm: true })
      return false
    }

    return result.ok
  },

  /** Keeps the resolved-files list in sync with the current operation. */
  syncResolvedConflictPaths(this: GitActionsStore, action: GitAction): void {
    if (!this.inProgressOperation) {
      this.resolvedConflictPaths = []
      persistResolvedConflictFiles(this.repository, [])
      return
    }
    const conflicted = new Set(
      this.workingTree
        .filter((file) => file.status === 'conflicted')
        .map((file) => file.path),
    )
    const next = new Set(
      this.resolvedConflictPaths.filter((path) => !conflicted.has(path)),
    )
    if (isOperationAdvanceAction(action.kind)) next.clear()
    for (const path of conflictResolutionPaths(action)) {
      if (!conflicted.has(path)) next.add(path)
    }
    this.resolvedConflictPaths = [...next]
    persistResolvedConflictFiles(this.repository, this.resolvedConflictPaths)
  },

  /** Runs the pull/fetch operation selected in the toolbar chevron. */
  async runPullDefault(this: GitActionsStore): Promise<boolean> {
    return this.runPullMode(useUiStore().pullDefault)
  },

  /** Runs one pull/fetch mode once, regardless of the saved default. */
  async runPullMode(this: GitActionsStore, mode: PullDefault): Promise<boolean> {
    if (mode === 'fetch-all') return this.runAction({ kind: 'fetch-all' })
    return this.runAction({ kind: 'pull', meta: { mode } })
  },

  restartAutoFetch(this: GitActionsStore): void {
    clearAutoFetchTimer()
    autoFetchInFlight = false
    // No repo open, or auto-fetch disabled in settings: stay stopped.
    if (!this.repository) return
    const intervalSec = useUiStore().autoFetchIntervalSec
    if (!intervalSec || intervalSec <= 0) return
    autoFetchTimer = setTimeout(() => {
      void this.runAutoFetch()
    }, intervalSec * 1000)
  },

  stopAutoFetch(): void {
    clearAutoFetchTimer()
    autoFetchInFlight = false
  },

  async runAutoFetch(this: GitActionsStore): Promise<void> {
    autoFetchTimer = undefined
    try {
      // Single-flight, and never compete with a manual operation:
      // a manual fetch/pull/push owns the progress banner and cancel.
      if (autoFetchInFlight) return
      if (!this.repository) return
      if (this.busyAction || this.inProgressOperation || this.refreshing || this.loading) return
      autoFetchInFlight = true
      try {
        // Bypass `runAction`: no toast, no operation banner, no cancel
        // button. Progress events from this fetch are ignored by
        // `lifecycle.onProgress` (see `isAutoFetchInFlight`).
        const result = await gitService.execute({ kind: 'fetch' })
        if (result.ok) {
          await this.refreshSnapshot(scopesForAction('fetch'))
        }
        // Silent on failure (offline, auth, no upstream): the next
        // tick retries, and the watcher still picks up local changes.
      } catch (err) {
        console.error('[git-light] auto-fetch failed:', err)
      } finally {
        autoFetchInFlight = false
      }
    } finally {
      // Reschedule from the current settings so interval changes apply
      // without reopening the repo.
      if (this.repository) this.restartAutoFetch()
    }
  },

  beginCreateBranch(
    this: GitActionsStore,
    options?: { startPoint?: string; sha?: string },
  ): void {
    const selection = useSelectionStore()
    let startPoint = options?.startPoint
    let sourceSha = options?.sha

    if (startPoint && !sourceSha) {
      const branch = this.branches.find((b) => b.name === startPoint)
      sourceSha = branch?.tipSha
    }

    if (!sourceSha) {
      const headCommit = this.commits.find((c) => c.refs.some((r) => r.isHead))
      sourceSha = headCommit?.sha ?? this.commits[0]?.sha
    }

    if (!sourceSha) {
      useToastStore().push(translate('shell.toasts.noCommit'), 'error')
      return
    }

    const headIndex = computeHeadCommitIndex(this.commits, this.repository?.headSha)
    const headSha = this.commits[headIndex]?.sha
    const hasPendingChanges =
      this.workingTree.some((f) => f.staged) ||
      this.workingTree.some((f) => !f.staged && f.status !== 'conflicted') ||
      this.workingTree.some((f) => f.status === 'conflicted')
    const usePendingRow =
      hasPendingChanges &&
      headIndex >= 0 &&
      sourceSha === headSha

    const creation = {
      display: usePendingRow ? PENDING_BRANCH_ROW : sourceSha,
      startPoint: startPoint ?? (usePendingRow ? undefined : sourceSha),
    } as const

    // Defer until after context menus restore focus to their trigger.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        selection.beginBranchCreation(creation)
      })
    })
  },

  async submitBranchCreation(this: GitActionsStore, name: string): Promise<void> {
    const selection = useSelectionStore()
    const pending = selection.branchCreation
    if (!pending) return

    const trimmed = name.trim()
    if (!trimmed) return

    const { startPoint } = pending
    selection.cancelBranchCreation()

    const created = await this.runAction({
      kind: 'create-branch',
      target: trimmed,
      meta: { name: trimmed, ...(startPoint ? { startPoint } : {}) },
    })
    if (!created) return

    const onNewBranch =
      this.branches.some((b) => b.isCurrent && b.name === trimmed) ||
      this.repository?.currentBranch === trimmed
    if (!onNewBranch) {
      await this.runAction({ kind: 'checkout', target: trimmed }, { skipConfirm: true })
    }
  },

  createBranch(this: GitActionsStore, startPoint?: string): void {
    this.beginCreateBranch({ startPoint })
  },

  async renameBranch(this: GitActionsStore, branchName: string): Promise<void> {
    const newName = await usePromptStore().prompt({
      title: translate('shell.prompts.renameBranchTitle'),
      message: translate('shell.prompts.renameBranchMessage', { name: branchName }),
      defaultValue: branchName,
    })
    if (!newName || newName === branchName) return
    await this.runAction({ kind: 'rename-branch', target: branchName, meta: { newName } })
  },

  async deleteBranch(this: GitActionsStore, branchName: string): Promise<void> {
    await this.runAction({ kind: 'delete-branch', target: branchName })
  },

  async deleteBranches(
    this: GitActionsStore,
    branchNames: string[],
    folder?: string,
  ): Promise<void> {
    const targets = [...new Set(branchNames.map((name) => name.trim()).filter(Boolean))]
    if (targets.length === 0) return

    // Defer until after context menus restore focus to their trigger.
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve())
      })
    })
    const dialogTitle = translate('shell.prompts.deleteBranchesTitle', { count: targets.length })
    const message = folder
      ? translate('shell.prompts.deleteBranchesFolderMessage', {
          count: targets.length,
          folder,
        })
      : translate('shell.prompts.deleteBranchesMessage', { count: targets.length })
    const ok = await usePromptStore().confirm({
      title: dialogTitle,
      message,
      confirmLabel: translate('common.actions.delete'),
      danger: true,
    })
    if (!ok) return

    for (const name of targets) {
      await this.runAction({ kind: 'delete-branch', target: name }, { skipConfirm: true })
    }
  },

  async setUpstream(this: GitActionsStore, branchName: string): Promise<void> {
    const upstream = await usePromptStore().prompt({
      title: translate('shell.prompts.setUpstreamTitle'),
      message: translate('shell.prompts.setUpstreamMessage', { name: branchName }),
      placeholder: 'origin/main',
    })
    if (!upstream) return
    await this.runAction({ kind: 'set-upstream', target: upstream })
  },

  async mergeBranch(this: GitActionsStore, mergeMode: MergeMode = 'default'): Promise<void> {
    const target = await usePromptStore().prompt({
      title: translate('shell.prompts.mergeTitle'),
      message: translate('shell.prompts.mergeMessage'),
      placeholder: 'feature/my-branch',
    })
    if (!target) return
    await this.runAction({ kind: 'merge', target, meta: mergeMetaForMode(mergeMode) })
  },

  async rebaseOnto(this: GitActionsStore): Promise<void> {
    const target = await usePromptStore().prompt({
      title: translate('shell.prompts.rebaseTitle'),
      message: translate('shell.prompts.rebaseMessage'),
      placeholder: 'main',
    })
    if (!target) return
    await this.runAction({ kind: 'rebase', target })
  },

  async integrateBranches(
    this: GitActionsStore,
    source: Branch,
    target: Branch,
    mode: 'merge' | 'rebase',
    mergeMode: MergeMode = 'default',
  ): Promise<void> {
    if (source.id === target.id) return

    if (this.busyAction || this.inProgressOperation) {
      useToastStore().push(translate('shell.toasts.operationInProgress'), 'error')
      return
    }

    if (mode === 'merge') {
      if (!target.isCurrent) {
        const switched = await this.checkoutBranchForIntegrate(target)
        if (!switched) return
      }
      await this.runAction({
        kind: 'merge',
        target: source.name,
        meta: mergeMetaForMode(mergeMode),
      })
      return
    }

    if (!source.isCurrent) {
      const switched = await this.checkoutBranchForIntegrate(source)
      if (!switched) return
    }
    await this.runAction({ kind: 'rebase', target: target.name })
  },

  async checkoutBranchForIntegrate(this: GitActionsStore, branch: Branch): Promise<boolean> {
    return this.checkoutAtHost(branch.name, branch.kind === 'remote' ? branch.remote : undefined)
  },

  /**
   * Checks `name` out in the checkout the user is looking at. Git refuses to
   * check a branch out twice, so when another worktree already holds it, take
   * the user there instead of failing the checkout.
   */
  async checkoutAtHost(
    this: GitActionsStore,
    name: string,
    remote?: string,
  ): Promise<boolean> {
    if (name === this.repository?.currentBranch) return true
    const holder = findWorktreeForBranch(this.worktrees, name, this.repository?.path)
    if (holder) return this.switchRepository(holder.path)
    return this.runAction({
      kind: 'checkout',
      target: name,
      ...(remote ? { meta: { remote } } : {}),
    })
  },

  async cherryPickCommit(this: GitActionsStore, sha?: string): Promise<void> {
    const target =
      sha ??
      (await usePromptStore().prompt({
        title: translate('shell.prompts.cherryPickTitle'),
        message: translate('shell.prompts.cherryPickMessage'),
        placeholder: 'abc1234',
      }))
    if (!target) return
    // Defer until after context menus restore focus to their trigger.
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve())
      })
    })
    const choice = await usePromptStore().confirmChoice({
      title: translate('shell.prompts.cherryPickTitle'),
      message: translate('shell.prompts.cherryPickCommitPrompt'),
      yesLabel: translate('common.labels.yes'),
      noLabel: translate('common.labels.no'),
      cancelLabel: translate('common.actions.cancel'),
    })
    if (choice === 'cancel') return
    await this.runAction({
      kind: 'cherry-pick',
      target,
      meta: { commit: choice === 'yes' },
    })
  },

  /** Rebase the contiguous selection's commits on top of `target`. */
  async rebaseSelectionOnto(this: GitActionsStore, target: string): Promise<boolean> {
    const selected = new Set(useSelectionStore().selectedShas)
    if (selected.size < 2) return false
    const commits = this.commits
    const indexes = commits
      .map((commit, index) => (selected.has(commit.sha) ? index : -1))
      .filter((index) => index >= 0)
      .sort((a, b) => a - b)
    if (indexes.length !== selected.size) {
      useToastStore().push(translate('graph.toast.selectionNotLoaded'), 'error')
      return false
    }
    for (let i = 0; i < indexes.length - 1; i++) {
      if (commits[indexes[i]].parents[0] !== commits[indexes[i + 1]].sha) {
        useToastStore().push(translate('graph.toast.linearRangeRequired'), 'error')
        return false
      }
    }
    const newest = commits[indexes[0]]
    if (newest.sha !== this.repository?.headSha) {
      useToastStore().push(translate('graph.toast.rebaseFromHead'), 'error')
      return false
    }
    const upstream = commits[indexes[indexes.length - 1]].parents[0]
    if (!upstream) {
      useToastStore().push(translate('graph.toast.rootCommitRange'), 'error')
      return false
    }
    return this.runAction({
      kind: 'rebase-range',
      target,
      meta: { upstream },
    })
  },

  async resetTo(this: GitActionsStore, mode: 'reset-soft' | 'reset-mixed' | 'reset-hard', sha?: string): Promise<void> {
    const target =
      sha ??
      (await usePromptStore().prompt({
        title: translate('shell.prompts.resetTitle'),
        message: translate('shell.prompts.resetMessage'),
        placeholder: 'HEAD~1',
      }))
    await this.runAction({ kind: mode, target: target || 'HEAD' })
  },

  async stashChanges(this: GitActionsStore): Promise<void> {
    const branch = this.repository?.currentBranch
    const message = branch ? `WIP on ${branch}` : 'WIP'
    await this.runAction({ kind: 'stash', meta: { message, includeUntracked: true } })
  },

  async renameStash(this: GitActionsStore, target: string, currentMessage: string): Promise<void> {
    const message = await usePromptStore().prompt({
      title: translate('shell.prompts.renameStashTitle'),
      message: translate('shell.prompts.renameStashMessage'),
      defaultValue: currentMessage,
    })
    if (message === null || message.trim() === '') return
    await this.runAction({ kind: 'rename-stash', target, meta: { message: message.trim() } })
  },

  async createTag(this: GitActionsStore): Promise<void> {
    const name = await usePromptStore().prompt({
      title: translate('shell.prompts.createTagTitle'),
      message: translate('shell.prompts.tagNameMessage'),
      placeholder: 'v1.0.0',
    })
    if (!name) return
    const message = await usePromptStore().prompt({
      title: translate('shell.prompts.tagMessageTitle'),
      message: translate('shell.prompts.tagMessageMessage'),
      placeholder: name,
    })
    await this.runAction({
      kind: 'create-tag',
      meta: { name, message: message ?? name, annotated: Boolean(message) },
    })
  },

  async createTagAt(this: GitActionsStore, sha: string): Promise<void> {
    const name = await usePromptStore().prompt({
      title: translate('shell.prompts.createTagTitle'),
      message: translate('shell.prompts.tagNameForSha', { sha: sha.slice(0, 7) }),
      placeholder: 'v1.0.0',
    })
    if (!name) return
    const message = await usePromptStore().prompt({
      title: translate('shell.prompts.tagMessageTitle'),
      message: translate('shell.prompts.tagMessageMessage'),
      placeholder: name,
    })
    await this.runAction({
      kind: 'create-tag',
      meta: { name, message: message ?? name, annotated: Boolean(message), sha },
    })
  },

  async addRemote(this: GitActionsStore): Promise<void> {
    const name = await usePromptStore().prompt({
      title: translate('shell.prompts.addRemoteTitle'),
      message: translate('shell.prompts.remoteNameMessage'),
      placeholder: 'origin',
    })
    if (!name) return
    const url = await usePromptStore().prompt({
      title: translate('shell.prompts.addRemoteTitle'),
      message: translate('shell.prompts.remoteUrlMessage'),
      placeholder: 'https://github.com/user/repo.git',
    })
    if (!url) return
    await this.runAction({ kind: 'remote-add', target: name, meta: { url } })
  },

  async addWorktree(this: GitActionsStore, defaultBranch?: string): Promise<void> {
    const path = await usePromptStore().prompt({
      title: translate('shell.prompts.addWorktreeTitle'),
      message: translate('shell.prompts.worktreePathMessage'),
      placeholder: '../my-repo-feature',
    })
    if (!path) return
    const branch = await usePromptStore().prompt({
      title: translate('shell.prompts.worktreeBranchTitle'),
      message: translate('shell.prompts.worktreeBranchMessage'),
      placeholder: 'feature/my-branch',
      ...(defaultBranch ? { defaultValue: defaultBranch } : {}),
    })
    await this.runAction({
      kind: 'worktree-add',
      meta: { path, ...(branch ? { branch } : {}) },
    })
  },

  async removeWorktree(this: GitActionsStore, worktreePath: string): Promise<void> {
    await this.runAction({ kind: 'worktree-remove', target: worktreePath })
  },

  async removeWorktreeAndDeleteBranch(
    this: GitActionsStore,
    worktreePath: string,
    branchName: string,
  ): Promise<void> {
    // Defer until after context menus restore focus to their trigger.
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve())
      })
    })
    const ok = await usePromptStore().confirm({
      title: translate('branches.worktrees.removeAndDeleteBranch'),
      message: translate('shell.prompts.deleteBranchesMessage', { count: 1 }),
      confirmLabel: translate('common.actions.delete'),
      danger: true,
    })
    if (!ok) return

    const removed = await this.runAction(
      { kind: 'worktree-remove', target: worktreePath },
      { skipConfirm: true },
    )
    if (!removed) return
    await this.runAction({ kind: 'delete-branch', target: branchName }, { skipConfirm: true })
  },

  async continueOperation(this: GitActionsStore): Promise<void> {
    const s = this.repository?.state
    if (s?.merging) await this.runAction({ kind: 'merge-continue' }, { skipConfirm: true })
    else if (s?.rebasing) await this.runAction({ kind: 'rebase-continue' }, { skipConfirm: true })
    else if (s?.cherryPicking) await this.runAction({ kind: 'cherry-pick-continue' }, { skipConfirm: true })
    else if (s?.reverting) await this.runAction({ kind: 'revert-continue' }, { skipConfirm: true })
  },

  async abortOperation(this: GitActionsStore): Promise<void> {
    const s = this.repository?.state
    if (!s) return
    const operation = s.merging
      ? 'merge'
      : s.rebasing
        ? 'rebase'
        : s.cherryPicking
          ? 'cherry-pick'
          : s.reverting
            ? 'revert'
            : null
    if (!operation) return
    const ok = await usePromptStore().confirm({
      title: translate('shell.prompts.abortOperationTitle'),
      message: translate('shell.prompts.abortOperationMessage', { operation }),
      confirmLabel: translate('shell.prompts.abortOperationConfirm'),
      danger: true,
    })
    if (!ok) return
    if (s.merging) await this.runAction({ kind: 'merge-abort' }, { skipConfirm: true })
    else if (s.rebasing) await this.runAction({ kind: 'rebase-abort' }, { skipConfirm: true })
    else if (s.cherryPicking) await this.runAction({ kind: 'cherry-pick-abort' }, { skipConfirm: true })
    else if (s.reverting) await this.runAction({ kind: 'revert-abort' }, { skipConfirm: true })
  },

  async skipRebaseOperation(this: GitActionsStore): Promise<void> {
    if (!this.repository?.state?.rebasing) return
    await this.runAction({ kind: 'rebase-skip' }, { skipConfirm: true })
  },

  async startBisect(this: GitActionsStore): Promise<void> {
    if (this.busyAction || this.inProgressOperation) {
      useToastStore().push(translate('shell.toasts.operationInProgress'), 'error')
      return
    }
    const bad = await usePromptStore().prompt({
      title: translate('shell.prompts.bisectTitle'),
      message: translate('shell.prompts.bisectBadMessage'),
      placeholder: 'HEAD',
    })
    if (bad === null) return
    const good = await usePromptStore().prompt({
      title: translate('shell.prompts.bisectTitle'),
      message: translate('shell.prompts.bisectGoodMessage'),
      placeholder: 'v1.0.0',
    })
    if (good === null) return
    await this.runAction({
      kind: 'bisect-start',
      meta: { bad: bad || 'HEAD', ...(good ? { good } : {}) },
    })
  },

  async bisectGood(this: GitActionsStore, sha?: string): Promise<void> {
    await this.runAction({ kind: 'bisect-good', ...(sha ? { target: sha } : {}) }, { skipConfirm: true })
  },

  async bisectBad(this: GitActionsStore, sha?: string): Promise<void> {
    await this.runAction({ kind: 'bisect-bad', ...(sha ? { target: sha } : {}) }, { skipConfirm: true })
  },

  async bisectSkip(this: GitActionsStore): Promise<void> {
    await this.runAction({ kind: 'bisect-skip' }, { skipConfirm: true })
  },

  async bisectReset(this: GitActionsStore): Promise<void> {
    await this.runAction({ kind: 'bisect-reset' }, { skipConfirm: true })
  },

  async lfsTrack(this: GitActionsStore): Promise<void> {
    const pattern = await usePromptStore().prompt({
      title: translate('shell.prompts.lfsTrackTitle'),
      message: translate('shell.prompts.lfsTrackMessage'),
      placeholder: '*.zip',
    })
    if (!pattern) return
    await this.runAction({ kind: 'lfs-track', target: pattern.trim() })
  },

  async lfsUntrack(this: GitActionsStore): Promise<void> {
    const pattern = await usePromptStore().prompt({
      title: translate('shell.prompts.lfsUntrackTitle'),
      message: translate('shell.prompts.lfsUntrackMessage'),
      placeholder: '*.zip',
    })
    if (!pattern) return
    await this.runAction({ kind: 'lfs-untrack', target: pattern.trim() })
  },

  async lfsPrune(this: GitActionsStore): Promise<void> {
    await this.runAction({ kind: 'lfs-prune' })
  },

  async toggleFavorite(this: GitActionsStore, branchId: string): Promise<void> {
    const branch = this.branches.find((b) => b.id === branchId)
    if (!branch || !this.repository) return
    const repoPath = this.repository.path
    const previous = branch.isFavorite
    branch.isFavorite = !previous
    // Serialize writes per toggle and roll the optimistic flip back when the
    // backend rejects it, so the UI never claims a favorite that was not saved.
    favoritesQueue = favoritesQueue.then(async () => {
      const favorites = this.branches.filter((b) => b.isFavorite).map((b) => b.name)
      try {
        await saveBranchFavorites(repoPath, favorites)
      } catch (error) {
        const target = this.branches.find((b) => b.id === branchId)
        if (target) target.isFavorite = previous
        const detail = error instanceof Error ? error.message : String(error)
        useToastStore().push(translate('shell.toasts.favoriteFailed', { detail }), 'error')
      }
    })
    await favoritesQueue
  },

  checkoutBranch(this: GitActionsStore, name: string): void {
    void this.checkoutAtHost(name)
  },

  checkoutRemoteBranch(this: GitActionsStore, branch: Branch): void {
    void this.checkoutAtHost(branch.name, branch.remote)
  },
}
