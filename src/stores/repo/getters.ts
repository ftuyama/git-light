import { headCommitIndex as computeHeadCommitIndex } from '@/lib/graph/pendingGraphRow'
import { authorKey } from '@/lib/graph/authorKey'
import { translate } from '@/locales'
import { isHeadBranch } from '@/lib/git/headRef'
import { useUiStore } from '@/stores/ui'
import { buildGraphView, type GraphView } from './graphView'
import type { Branch, Commit } from '@/types/git'
import type { RepositoryState } from './types'

export const repositoryGetters = {
  localBranches: (state: RepositoryState): Branch[] =>
    state.branches.filter((b) => b.kind === 'local' && !isHeadBranch(b)),
  remoteBranches: (state: RepositoryState): Branch[] =>
    state.branches.filter((b) => b.kind === 'remote' && !isHeadBranch(b)),
  favoriteBranches: (state: RepositoryState): Branch[] =>
    state.branches.filter((b) => b.isFavorite && !isHeadBranch(b)),
  currentBranch: (state: RepositoryState): Branch | undefined => state.branches.find((b) => b.isCurrent),
  stagedFiles: (state: RepositoryState) => state.workingTree.filter((f) => f.staged),
  unstagedFiles: (state: RepositoryState) =>
    state.workingTree.filter((f) => !f.staged && f.status !== 'conflicted'),
  conflictedFiles: (state: RepositoryState) =>
    state.workingTree.filter((f) => f.status === 'conflicted'),
  hasPendingChanges(): boolean {
    return (
      this.unstagedFiles.length > 0 ||
      this.stagedFiles.length > 0 ||
      this.conflictedFiles.length > 0
    )
  },
  headCommitIndex(state: RepositoryState): number {
    return computeHeadCommitIndex(state.commits, state.repository?.headSha)
  },
  /**
   * The commit rows the graph renders: raw history narrowed by the view
   * filters, with a layout rebuilt for exactly those rows.
   */
  graphView(state: RepositoryState): GraphView {
    const ui = useUiStore()
    const hiddenBranchIds = ui.hiddenBranchIdsFor(state.repository?.path)
    if (
      !ui.graphOnlyMyWork &&
      ui.hiddenAuthors.length === 0 &&
      hiddenBranchIds.length === 0
    ) {
      return {
        commits: state.commits,
        layout: state.layout,
        headIndex: computeHeadCommitIndex(state.commits, state.repository?.headSha),
      }
    }
    const myAuthorKey = state.commitAuthor ? authorKey(state.commitAuthor) : ''
    return buildGraphView(state.commits, state.branches, state.repository?.headSha ?? null, {
      onlyMyWork: ui.graphOnlyMyWork,
      myAuthorKey: myAuthorKey || null,
      hiddenAuthorKeys: ui.hiddenAuthors.map((author) => author.key),
      hiddenBranchIds,
    })
  },
  headCommit(state: RepositoryState): Commit | undefined {
    const headSha = state.repository?.headSha
    if (headSha) {
      const bySha = state.commits.find((c) => c.sha === headSha)
      if (bySha) return bySha
    }
    return state.commits.find((c) => c.refs.some((r) => r.isHead))
  },
  canAmend(): boolean {
    return this.headCommit != null
  },
  hasUnresolvedConflicts(): boolean {
    return this.conflictedFiles.length > 0
  },
  canCommit(state: RepositoryState): boolean {
    const hasMessage = state.commitMessage.trim().length > 0
    if (state.amend) {
      if (!this.headCommit) return false
      return hasMessage || this.stagedFiles.length > 0
    }
    return hasMessage && this.stagedFiles.length > 0
  },
  hasOpenRepo: (state: RepositoryState): boolean => state.repository != null,
  /** A git action is running; conflicting UI is dimmed and made inert. */
  isProcessing: (state: RepositoryState): boolean => state.busyAction != null,
  repoState: (state: RepositoryState) => state.repository?.state,
  inProgressOperation(state: RepositoryState): boolean {
    const s = state.repository?.state
    if (!s) return false
    return s.merging || s.rebasing || s.cherryPicking || s.reverting || s.bisecting
  },
  canUndo(state: RepositoryState): boolean {
    return !!(
      state.repository?.canUndo &&
      !state.busyAction &&
      !state.refreshing &&
      !this.inProgressOperation
    )
  },
  canRedo(state: RepositoryState): boolean {
    return !!(
      state.repository?.canRedo &&
      !state.busyAction &&
      !state.refreshing &&
      !this.inProgressOperation
    )
  },
  undoTooltip(state: RepositoryState): string {
    const label = state.repository?.undoLabel
    if (!label) return translate('shell.operations.undo.tooltipPlain')
    // The label itself comes from the Rust undo journal, which is not localized.
    return translate('shell.operations.undo.tooltip', { label })
  },
  redoTooltip(state: RepositoryState): string {
    const label = state.repository?.redoLabel
    if (!label) return translate('shell.operations.undo.redoTooltipPlain')
    return translate('shell.operations.undo.redoTooltip', { label })
  },
}
