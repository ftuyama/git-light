import { defineStore } from 'pinia'
import { normalizeCompareRange, type CompareRange } from '@/lib/graph/compareRange'
import { useRepositoryStore } from './repository'

export type { CompareRange }

export const PENDING_BRANCH_ROW = '__pending__' as const

export type BranchCreationDisplay = typeof PENDING_BRANCH_ROW | string

export interface BranchCreation {
  /** Where to render the inline branch name input. */
  display: BranchCreationDisplay
  /** Git ref/SHA to create the branch from. */
  startPoint?: string
}

export type RevealMode = 'center' | 'center-if-outside'

function nextRevealRequest(
  current: { token: number } | null,
  sha: string,
  mode: RevealMode,
): { sha: string; token: number; mode: RevealMode } {
  return { sha, token: (current?.token ?? 0) + 1, mode }
}

export const useSelectionStore = defineStore('selection', {
  state: () => ({
    selectedSha: null as string | null,
    /** Additional commits selected with Cmd/Ctrl-click or Shift-click. */
    selectedShas: [] as string[],
    /** Anchor for extending the multi-selection range. */
    multiAnchorSha: null as string | null,
    selectedStash: null as string | null,
    selectedBranchId: null as string | null,
    hoveredSha: null as string | null,
    compareRange: null as CompareRange | null,
    branchCreation: null as BranchCreation | null,
    graphFilter: '' as string,
    /** Last "bring this commit into view" request; the graph watches it. */
    revealRequest: null as { sha: string; token: number; mode: RevealMode } | null,
  }),

  getters: {
    isCompareMode(): boolean {
      return this.compareRange != null
    },
    hasMultiSelection(state): boolean {
      return state.selectedShas.length > 1
    },
  },

  actions: {
    select(sha: string | null): void {
      this.selectedSha = sha
      this.selectedShas = sha ? [sha] : []
      this.multiAnchorSha = sha
      this.selectedStash = null
      this.selectedBranchId = null
      this.compareRange = null
      if (this.branchCreation) {
        if (this.branchCreation.display === PENDING_BRANCH_ROW) {
          if (sha !== null) this.branchCreation = null
        } else if (sha !== this.branchCreation.display) {
          this.branchCreation = null
        }
      }
    },

    /** Cmd/Ctrl-click: add or remove a commit from the batch selection. */
    toggleSha(sha: string): void {
      this.compareRange = null
      this.selectedStash = null
      this.selectedBranchId = null
      const index = this.selectedShas.indexOf(sha)
      if (index >= 0) {
        this.selectedShas = this.selectedShas.filter((entry) => entry !== sha)
        if (this.selectedShas.length === 0) {
          this.selectedSha = null
          this.multiAnchorSha = null
        } else if (this.selectedSha === sha) {
          this.selectedSha = this.selectedShas[this.selectedShas.length - 1] ?? null
        }
        return
      }
      this.selectedShas = [...this.selectedShas, sha]
      this.selectedSha = sha
      this.multiAnchorSha = sha
    },

    /** Shift-click: select every commit between the anchor and `sha`. */
    selectShaRange(sha: string): void {
      const repo = useRepositoryStore()
      const commits = repo.graphView.commits
      const anchorSha = this.multiAnchorSha ?? this.selectedSha ?? sha
      const from = commits.findIndex((commit) => commit.sha === anchorSha)
      const to = commits.findIndex((commit) => commit.sha === sha)
      if (from < 0 || to < 0) {
        this.select(sha)
        return
      }
      const [start, end] = from <= to ? [from, to] : [to, from]
      this.selectedShas = commits.slice(start, end + 1).map((commit) => commit.sha)
      this.selectedSha = sha
      this.selectedStash = null
      this.selectedBranchId = null
      this.compareRange = null
    },

    clearMultiSelection(): void {
      if (this.selectedSha) this.selectedShas = [this.selectedSha]
      else this.selectedShas = []
      this.multiAnchorSha = this.selectedSha
    },

    /** Compare the two selected commits (newest against oldest). */
    compareSelected(): void {
      const repo = useRepositoryStore()
      const selected = repo.graphView.commits.filter((commit) =>
        this.selectedShas.includes(commit.sha),
      )
      if (selected.length !== 2) return
      const newer = selected[0]
      const older = selected[1]
      this.selectedSha = newer.sha
      this.selectedShas = [newer.sha]
      this.multiAnchorSha = newer.sha
      this.selectedStash = null
      this.selectedBranchId = null
      this.compareRange = normalizeCompareRange(newer.sha, older.sha, repo.graphView.commits)
    },

    /** Select a stash row (e.g. `stash@{0}`); clears any commit selection. */
    selectStash(id: string | null): void {
      this.select(null)
      this.selectedStash = id
    },

    beginBranchCreation(options: BranchCreation): void {
      this.branchCreation = options
      this.selectedSha =
        options.display === PENDING_BRANCH_ROW ? null : options.display
      this.selectedShas = this.selectedSha ? [this.selectedSha] : []
      this.multiAnchorSha = this.selectedSha
      this.selectedBranchId = null
      this.compareRange = null
    },

    cancelBranchCreation(): void {
      this.branchCreation = null
    },

    setGraphFilter(query: string): void {
      this.graphFilter = query
    },

    /**
     * Select a commit and ask the graph to center it vertically.
     * The token makes repeating the same request scroll again.
     */
    revealCommit(sha: string | null): void {
      this.select(sha)
      if (!sha) return
      this.revealRequest = nextRevealRequest(this.revealRequest, sha, 'center')
    },

    /**
     * Select a commit and ask the graph to show it: the viewport only moves
     * when the row is outside it, and then centers the row.
     */
    revealCommitIfOutside(sha: string | null): void {
      this.select(sha)
      if (!sha) return
      this.revealRequest = nextRevealRequest(this.revealRequest, sha, 'center-if-outside')
    },

    /** Sidebar branch click: highlight the branch and center its tip commit. */
    selectBranch(branchId: string, tipSha: string): void {
      this.selectedBranchId = branchId
      this.selectedSha = tipSha
      this.selectedShas = [tipSha]
      this.multiAnchorSha = tipSha
      this.selectedStash = null
      this.compareRange = null
      this.revealRequest = nextRevealRequest(this.revealRequest, tipSha, 'center')
    },

    hover(sha: string | null): void {
      this.hoveredSha = sha
    },

    clearCompare(): void {
      this.compareRange = null
    },

    moveBy(delta: number): void {
      const repo = useRepositoryStore()
      const commits = repo.graphView.commits
      if (commits.length === 0) return
      const current = this.selectedSha
        ? commits.findIndex((c) => c.sha === this.selectedSha)
        : -1
      const next = Math.min(commits.length - 1, Math.max(0, current + delta))
      this.select(commits[next].sha)
    },

    selectIndex(index: number): void {
      const repo = useRepositoryStore()
      const commits = repo.graphView.commits
      if (index < 0 || index >= commits.length) return
      this.select(commits[index].sha)
    },
  },
})
