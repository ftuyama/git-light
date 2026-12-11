import { headCommitIndex as computeHeadCommitIndex } from '@/lib/graph/pendingGraphRow'
import { authorKey } from '@/lib/graph/authorKey'
import { buildCommitIndex } from '@/lib/graph/commitIndex'
import { placeStashes, type StashLaneResult } from '@/lib/graph/stashLanes'
import { branchColor } from '@/lib/utils'
import { translate } from '@/locales'
import { isHeadBranch } from '@/lib/git/headRef'
import { sameRepoPath } from '@/lib/git/repoPath'
import { useUiStore } from '@/stores/ui'
import { buildGraphView, type GraphView } from './graphView'
import type { Branch, Commit, Stash } from '@/types/git'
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
  /** Stashes the graph renders; hidden stashes stay in the sidebar and data. */
  visibleStashes(state: RepositoryState): Stash[] {
    const hidden = new Set(
      useUiStore().hiddenStashShasFor(state.repository?.path),
    )
    return hidden.size === 0 ? state.stashes : state.stashes.filter((s) => !hidden.has(s.sha))
  },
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
    const hiddenTagNames = ui.hiddenTagNamesFor(state.repository?.path)
    const hiddenRemoteNames = ui.hiddenRemoteNamesFor(state.repository?.path)
    const soloRefs = ui.soloRefsFor(state.repository?.path)
    if (
      !ui.graphOnlyMyWork &&
      ui.hiddenAuthors.length === 0 &&
      hiddenBranchIds.length === 0 &&
      hiddenTagNames.length === 0 &&
      hiddenRemoteNames.length === 0 &&
      soloRefs.length === 0
    ) {
      return {
        commits: state.commits,
        layout: state.layout,
        headIndex: computeHeadCommitIndex(state.commits, state.repository?.headSha),
      }
    }
    const myAuthorKey = state.commitAuthor ? authorKey(state.commitAuthor) : ''
    return buildGraphView(
      state.commits,
      state.branches,
      state.tags,
      state.repository?.headSha ?? null,
      {
        onlyMyWork: ui.graphOnlyMyWork,
        myAuthorKey: myAuthorKey || null,
        hiddenAuthorKeys: ui.hiddenAuthors.map((author) => author.key),
        hiddenBranchIds,
        hiddenTagNames,
        hiddenRemoteNames,
        soloRefs,
      },
    )
  },
  /**
   * The layout the commit graph actually draws: the filtered view with the
   * stash lanes inserted.
   */
  graphDisplayLayout(state: RepositoryState): StashLaneResult {
    // Pinia resolves sibling getters on `this` at runtime, but option getters
    // are typed as functions; the cast reaches the resolved value.
    const view = (this as unknown as { graphView: GraphView }).graphView
    const hasPending = (this as unknown as { hasPendingChanges: boolean }).hasPendingChanges
    const stashes = (this as unknown as { visibleStashes: Stash[] }).visibleStashes
    const indexBySha = buildCommitIndex(view.commits)

    // Commits that already show a WIP row: the pending row and dirty linked
    // worktree tips. A stash anchored at one of them must not share its lane.
    const wipCommits = new Set<number>()
    if (hasPending && view.headIndex >= 0) wipCommits.add(view.headIndex)
    for (const worktree of state.worktrees) {
      if (worktree.changes <= 0) continue
      if (sameRepoPath(worktree.path, state.repository?.path)) continue
      const branch = state.branches.find(
        (candidate) => candidate.kind === 'local' && candidate.name === worktree.branch,
      )
      const tipIndex = branch ? indexBySha.get(branch.tipSha) : undefined
      if (tipIndex != null) wipCommits.add(tipIndex)
    }

    return placeStashes({
      layout: view.layout,
      commits: view.commits,
      stashes,
      indexBySha,
      headIndex: view.headIndex,
      wipCommits,
    })
  },
  /**
   * Lane color of each branch, keyed by branch id, so the sidebar dot matches
   * the line the graph draws for that branch. Branches outside the filtered
   * view fall back to their unfiltered lane, then to the name-based color.
   */
  branchColors(state: RepositoryState): Map<string, string> {
    const view = (this as unknown as { graphView: GraphView }).graphView
    const displayLayout = (
      this as unknown as { graphDisplayLayout: StashLaneResult }
    ).graphDisplayLayout.layout
    const viewIndexBySha = buildCommitIndex(view.commits)
    const fullIndexBySha = buildCommitIndex(state.commits)
    const colors = new Map<string, string>()
    for (const branch of state.branches) {
      let tipIndex = viewIndexBySha.get(branch.tipSha)
      let color = tipIndex == null ? undefined : displayLayout.nodes[tipIndex]?.color
      if (color == null) {
        tipIndex = fullIndexBySha.get(branch.tipSha)
        color = tipIndex == null ? undefined : state.layout.nodes[tipIndex]?.color
      }
      colors.set(branch.id, color ?? branchColor(branch.name))
    }
    return colors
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
