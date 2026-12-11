import { computed, nextTick, ref, watch, type ComputedRef, type Ref } from 'vue'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { storeToRefs } from 'pinia'
import { buildCommitIndex } from '@/lib/graph/commitIndex'
import { revealScrollAlign } from '@/lib/graph/revealScroll'
import { sameRepoPath } from '@/lib/git/repoPath'
import {
  buildGraphRows,
  commitVirtualIndexByCommit,
  stashVirtualIndexByStash,
  type GraphRow,
  type WorktreeWipAnchor,
} from '@/lib/graph/stashGraphRows'
import { useRepositoryStore } from '@/stores/repository'
import { useSelectionStore } from '@/stores/selection'

export function useCommitGraphVirtualList(options: {
  scrollEl: Ref<HTMLElement | null>
  rowHeight: ComputedRef<number>
  hasPendingRow: ComputedRef<boolean>
}) {
  const repo = useRepositoryStore()
  const selection = useSelectionStore()
  const { selectedSha, selectedStash } = storeToRefs(selection)
  const { scrollEl, rowHeight, hasPendingRow } = options

  const commitIndexBySha = computed(() => buildCommitIndex(repo.graphView.commits))

  /**
   * Dirty linked worktrees, anchored to their branch tip. The open checkout is
   * excluded: its own pending row already sits above the whole graph.
   */
  const worktreeAnchors = computed<WorktreeWipAnchor[]>(() =>
    repo.worktrees.flatMap((worktree) => {
      if (worktree.changes <= 0) return []
      if (sameRepoPath(worktree.path, repo.repository?.path)) return []
      const branch = repo.branches.find(
        (candidate) => candidate.kind === 'local' && candidate.name === worktree.branch,
      )
      if (!branch) return []
      const commitIndex = commitIndexBySha.value.get(branch.tipSha)
      return commitIndex == null ? [] : [{ worktreeId: worktree.id, commitIndex }]
    }),
  )

  /** Ordered rows: pending row, then commits with stashes/WIP rows above their anchor. */
  const rows = computed<GraphRow[]>(() =>
    buildGraphRows(
      repo.graphView.commits,
      hasPendingRow.value,
      repo.stashes,
      worktreeAnchors.value,
    ),
  )

  const commitVirtualByCommit = computed(() => commitVirtualIndexByCommit(rows.value))

  const pendingVirtualIndex = computed(() =>
    rows.value.findIndex((row) => row.kind === 'pending'),
  )

  const virtualizer = useVirtualizer(
    computed(() => ({
      count: rows.value.length,
      getScrollElement: () => scrollEl.value,
      estimateSize: () => rowHeight.value,
      overscan: 14,
    })),
  )

  const virtualItems = computed(() => virtualizer.value.getVirtualItems())
  const totalSize = computed(() => virtualizer.value.getTotalSize())

  function rowAt(virtualIndex: number): GraphRow | undefined {
    return rows.value[virtualIndex]
  }

  function resolveCommitIndex(virtualIndex: number): number | null {
    const row = rowAt(virtualIndex)
    return row?.kind === 'commit' ? row.commitIndex : null
  }

  function resolveStashIndex(virtualIndex: number): number | null {
    const row = rowAt(virtualIndex)
    return row?.kind === 'stash' ? row.stashIndex : null
  }

  function isPendingIndex(virtualIndex: number): boolean {
    return rowAt(virtualIndex)?.kind === 'pending'
  }

  function resolveWorktreeRow(
    virtualIndex: number,
  ): { worktreeId: string; commitIndex: number } | null {
    const row = rowAt(virtualIndex)
    return row?.kind === 'worktree' ? row : null
  }

  function virtualIndexForCommitIndex(commitIndex: number): number {
    return commitVirtualByCommit.value.get(commitIndex) ?? -1
  }

  function virtualIndexForStashId(stashId: string): number {
    const stashIndex = repo.stashes.findIndex((s) => s.id === stashId)
    if (stashIndex < 0) return -1
    return stashVirtualIndexByStash(rows.value).get(stashIndex) ?? -1
  }

  watch(rowHeight, () => virtualizer.value.measure())

  /**
   * Reveal token the graph has already claimed. A checkout sets both the
   * selection and the reveal request; the selection watcher must not scroll
   * with `auto` first, or the row would look visible and lose its centering.
   */
  let handledRevealToken = 0

  watch(selectedSha, (sha) => {
    if (sha) {
      const reveal = selection.revealRequest
      if (reveal && reveal.sha === sha && reveal.token !== handledRevealToken) {
        handledRevealToken = reveal.token
        return
      }
      const index = commitIndexBySha.value.get(sha) ?? -1
      if (index >= 0) {
        virtualizer.value.scrollToIndex(virtualIndexForCommitIndex(index), {
          align: 'auto',
        })
      }
      return
    }
    // A stash selection also clears selectedSha — don't jump to pending then.
    if (selectedStash.value) return
    if (pendingVirtualIndex.value >= 0) {
      virtualizer.value.scrollToIndex(pendingVirtualIndex.value, { align: 'auto' })
    }
  })

  watch(selectedStash, (stashId) => {
    if (!stashId) return
    const virtualIndex = virtualIndexForStashId(stashId)
    if (virtualIndex >= 0) {
      virtualizer.value.scrollToIndex(virtualIndex, { align: 'auto' })
    }
  })

  /**
   * Checkout reveal waiting for the graph to settle. Scrolling right when the
   * action finishes can land on the outgoing scroll element (the graph
   * re-mounts while the branch switch skeleton clears), which then resets to
   * the top; the pending request is re-applied once the new element and its
   * rows are in place.
   */
  const pendingReveal = ref<{ sha: string; token: number } | null>(null)

  function applyReveal(): void {
    const request = pendingReveal.value
    if (!request) return
    const element = scrollEl.value
    if (!element) return
    const commitIndex = commitIndexBySha.value.get(request.sha) ?? -1
    if (commitIndex < 0) return
    const virtualIndex = virtualIndexForCommitIndex(commitIndex)
    if (virtualIndex < 0) return
    const size = rowHeight.value
    const align = revealScrollAlign({
      rowTop: virtualIndex * size,
      rowHeight: size,
      scrollTop: element.scrollTop,
      viewportHeight: element.clientHeight,
    })
    if (!align) return
    virtualizer.value.scrollToIndex(virtualIndex, { align })
  }

  /**
   * Apply after Vue has patched the rows and the virtualizer has picked up the
   * new scroll element. The animation frame covers a measurement pass that
   * lands one paint after the patch.
   */
  function scheduleReveal(): void {
    void nextTick(() => {
      applyReveal()
      requestAnimationFrame(applyReveal)
    })
  }

  // Checkout and similar jumps mirror GitKraken: a commit already in view
  // keeps the scroll where it is, otherwise it is centered.
  watch(
    () => selection.revealRequest,
    (request) => {
      if (!request) return
      handledRevealToken = request.token
      pendingReveal.value = request
      scheduleReveal()
      // Bounded: after this window the request must not override a later scroll.
      setTimeout(() => {
        if (pendingReveal.value?.token === request.token) pendingReveal.value = null
      }, 2000)
    },
  )

  // The graph is unmounted behind the branch-switch skeleton and re-mounted
  // when it clears; re-apply on the new element instead of the outgoing one.
  watch(scrollEl, (element) => {
    if (element && pendingReveal.value) scheduleReveal()
  })

  // A refresh can land after the reveal request; retry once the target commit
  // (and its virtual index) is finally in the rows.
  watch(commitIndexBySha, () => {
    if (pendingReveal.value) scheduleReveal()
  })

  return {
    virtualizer,
    virtualItems,
    totalSize,
    rows,
    commitVirtualByCommit,
    resolveCommitIndex,
    resolveStashIndex,
    resolveWorktreeRow,
    isPendingIndex,
    virtualIndexForCommitIndex,
  }
}
