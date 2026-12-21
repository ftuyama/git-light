import { computed, type ComputedRef } from 'vue'
import { storeToRefs } from 'pinia'
import { graphEdgePath } from '@/lib/graph/graphEdgePath'
import { commitMatchesFilter, isGraphFiltering, stashMatchesFilter } from '@/lib/graph/graphFilter'
import { stashVirtualIndexByStash } from '@/lib/graph/stashGraphRows'
import {
  resolvePendingWipLane,
  resolveWorktreeWipLanes,
  resolveWorktreeWipRanks,
  worktreeWipEntryPoint,
} from '@/lib/graph/worktreeWipLanes'
import { buildCommitIndex } from '@/lib/graph/commitIndex'
import { nodeEdgeEndInset } from '@/lib/graph/nodeEdgeInset'
import { nodeCenterX } from '@/lib/graph/graphViewport'
import { laneColor } from '@/lib/utils'
import type { GraphRow } from '@/lib/graph/stashGraphRows'
import { useRepositoryStore } from '@/stores/repository'
import { useSelectionStore } from '@/stores/selection'
import type { Author } from '@/types/git'
import { laneX, LANE_LEFT_PAD, LANE_RIGHT_PAD, rowCenterY } from './useCommitGraphZoom'

export interface VisibleEdge {
  key: string
  d: string
  color: string
  dashed?: boolean
  dimmed?: boolean
  /** Both ends sit on nodes, so it stays drawn above the lane fade. */
  pinned?: boolean
}

export interface VisibleNode {
  key: string
  cx: number
  cy: number
  color: string
  selected: boolean
  merge: boolean
  author?: Author
  pending?: boolean
  stash?: boolean
  stashIndex?: number
  dimmed?: boolean
}

export function useCommitGraphOverlay(options: {
  virtualItems: ComputedRef<{ index: number }[]>
  rows: ComputedRef<GraphRow[]>
  hasPendingRow: ComputedRef<boolean>
  headIndex: ComputedRef<number>
  pendingRowSelected: ComputedRef<boolean>
  rowHeight: ComputedRef<number>
  laneWidth: ComputedRef<number>
  nodeSize: ComputedRef<number>
  graphColumnWidth: ComputedRef<number>
  resolveCommitIndex: (virtualIndex: number) => number | null
  resolveStashIndex: (virtualIndex: number) => number | null
  resolveWorktreeRow: (
    virtualIndex: number,
  ) => { worktreeId: string; commitIndex: number } | null
  virtualIndexForCommitIndex: (commitIndex: number) => number
}) {
  const repo = useRepositoryStore()
  const selection = useSelectionStore()
  const { selectedSha, selectedStash, graphFilter } = storeToRefs(selection)
  /** Filtered rows/layout the graph actually renders (see `repo.graphView`). */
  const graphView = computed(() => repo.graphView)
  const viewCommits = computed(() => graphView.value.commits)
  const {
    virtualItems,
    rows,
    hasPendingRow,
    headIndex,
    pendingRowSelected,
    rowHeight,
    laneWidth,
    nodeSize,
    graphColumnWidth,
    resolveCommitIndex,
    resolveStashIndex,
    resolveWorktreeRow,
    virtualIndexForCommitIndex,
  } = options

  /**
   * A squeezed column pins commit nodes inside its right edge instead of
   * letting them scroll out (GitKraken/GitCraft), so their own lane has to
   * bend in to reach them. Through-lanes keep their position and are clipped
   * by the column edge.
   */
  const nodeX = (lane: number): number =>
    nodeCenterX(laneX(lane, laneWidth.value), nodeSize.value, graphColumnWidth.value)

  const laneXAtRow = (row: number, lane: number): number =>
    displayLayout.value.nodes[row]?.lane === lane ? nodeX(lane) : laneX(lane, laneWidth.value)

  const commitIndexBySha = computed(() => buildCommitIndex(viewCommits.value))

  /** Layout with HEAD's foreign segment split out and the stash lanes inserted. */
  const displayLayout = computed(() => repo.graphDisplayLayout.layout)
  const stashLanes = computed(() => repo.graphDisplayLayout.lanes)
  const stashBoxX = (stashIndex: number): number =>
    nodeX(stashLanes.value[stashIndex] ?? 0)
  /** Stash boxes take their lane's color so each stash reads as its own line. */
  const stashColor = (stashIndex: number): string =>
    laneColor(stashLanes.value[stashIndex] ?? 0)

  /**
   * WIP nodes of other worktrees branch off their branch tip into a lane of
   * their own instead of sitting on the tip's lane like the checked-out
   * branch's pending row.
   */
  const worktreeWipAnchors = computed(() =>
    rows.value.flatMap((row) =>
      row.kind === 'worktree'
        ? [{ worktreeId: row.worktreeId, commitIndex: row.commitIndex }]
        : [],
    ),
  )
  const worktreeWipLanes = computed(() =>
    resolveWorktreeWipLanes({
      layout: displayLayout.value,
      anchors: worktreeWipAnchors.value,
      reservedLanes: stashLanes.value,
    }),
  )
  const worktreeWipRanks = computed(() =>
    resolveWorktreeWipRanks(worktreeWipAnchors.value),
  )
  const worktreeWipLane = (worktreeId: string, tipLane: number): number =>
    worktreeWipLanes.value.get(worktreeId) ?? tipLane
  const worktreeLaneCount = computed(() =>
    [...worktreeWipLanes.value.values()].reduce((count, lane) => Math.max(count, lane + 1), 0),
  )

  /**
   * Lanes of extras that actually sit between the pending row and HEAD. Only
   * those can collide with the pending WIP edge.
   */
  const pendingReservedLanes = computed<number[]>(() => {
    const headVirtual = virtualIndexForCommitIndex(headIndex.value)
    if (headVirtual < 0) return []
    const lanes = new Set<number>()
    rows.value.forEach((row, virtualIndex) => {
      if (virtualIndex >= headVirtual) return
      if (row.kind === 'stash') {
        lanes.add(stashLanes.value[row.stashIndex] ?? 0)
      } else if (row.kind === 'worktree') {
        const tipLane = displayLayout.value.nodes[row.commitIndex]?.lane ?? 0
        lanes.add(worktreeWipLane(row.worktreeId, tipLane))
      }
    })
    return [...lanes]
  })

  /**
   * The pending row stays at the top of the list, so its dashed edge reaches
   * HEAD across any newer rows. If another branch continues HEAD's lane above
   * it, the edge would pass through those commits; give the WIP its own lane
   * to the right so it curves into HEAD instead.
   */
  const pendingWipLane = computed(() =>
    resolvePendingWipLane({
      layout: displayLayout.value,
      headIndex: headIndex.value,
      reservedLanes: pendingReservedLanes.value,
    }),
  )

  const graphContentWidth = computed(() => {
    // `maxLanes` already counts the inserted stash lanes.
    const lanes = Math.max(
      1,
      displayLayout.value.maxLanes,
      worktreeLaneCount.value,
      pendingWipLane.value + 1,
    )
    return LANE_LEFT_PAD + LANE_RIGHT_PAD + lanes * laneWidth.value
  })

  const stashVirtualByStashMap = computed(() => stashVirtualIndexByStash(rows.value))

  /**
   * Tip of the branch being merged into the current one. The backend records
   * the merge source (branch name or short sha) in the repository state; the
   * graph draws a dashed edge from the WIP node to that tip so an unfinished
   * merge is visible in the lane where it belongs.
   */
  const mergeSourceSha = computed<string | null>(() => {
    const state = repo.repository?.state
    const source = state?.operationSource
    if (!state?.merging || !source) return null
    const branch = repo.branches.find(
      (candidate) =>
        candidate.name === source ||
        (candidate.kind === 'remote' &&
          candidate.remote != null &&
          `${candidate.remote}/${candidate.name}` === source),
    )
    if (branch) return branch.tipSha
    const commit = viewCommits.value.find(
      (candidate) => candidate.sha === source || candidate.sha.startsWith(source),
    )
    return commit?.sha ?? null
  })

  const visibleEdges = computed<VisibleEdge[]>(() => {
    const items = virtualItems.value
    if (items.length === 0) return []
    const edges: VisibleEdge[] = []
    const filtering = isGraphFiltering(graphFilter.value)

    const isCommitDimmed = (commitIndex: number): boolean => {
      if (!filtering) return false
      const commit = viewCommits.value[commitIndex]
      return commit ? !commitMatchesFilter(commit, graphFilter.value) : false
    }

    /**
     * Converging edges join the target lane at the next row's center. When a
     * node sits there, stop the stroke at its opaque ring: avatar images are
     * transparent at the circular edge, so a stroke reaching the center shows
     * through the node as a sliver of the branch color.
     *
     * The returned value is also the horizontal run left for the arc, which is
     * used as the corner radius below so the curve meets the node tangentially
     * instead of leaving a short flat stub at the join.
     */
    const convergeEndX = (band: number, toLane: number, x1: number, x2: number): number => {
      const node = displayLayout.value.nodes[band + 1]
      const commit = viewCommits.value[band + 1]
      if (!node || !commit || node.lane !== toLane) return x2
      const inset = nodeEdgeEndInset(nodeSize.value, commit.isMerge)
      if (inset <= 0) return x2
      return x2 + Math.sign(x1 - x2) * Math.min(inset, Math.abs(x1 - x2))
    }

    /**
     * Vertical inset for an edge end that touches a node in the given row and
     * lane. Straight strokes otherwise reach the node center and show through
     * the transparent edge of the avatar as a sliver of the branch color.
     */
    const nodeEndInset = (row: number, lane: number): number => {
      const node = displayLayout.value.nodes[row]
      const commit = viewCommits.value[row]
      if (!node || !commit || node.lane !== lane) return 0
      return nodeEdgeEndInset(nodeSize.value, commit.isMerge)
    }

    const visibleCommitIndices = items
      .map((item) => resolveCommitIndex(item.index))
      .filter((index): index is number => index !== null)

    if (visibleCommitIndices.length > 0) {
      const minCommit = Math.min(...visibleCommitIndices)
      const maxCommit = Math.max(...visibleCommitIndices)
      for (let band = minCommit; band <= maxCommit; band++) {
        const segments = displayLayout.value.bands[band]
        if (!segments) continue
        // Bands connect consecutive commit rows; stash/pending rows inserted
        // between them shift Y positions via the row map.
        const y1 = rowCenterY(virtualIndexForCommitIndex(band), rowHeight)
        const nextVirtual =
          band + 1 < viewCommits.value.length
            ? virtualIndexForCommitIndex(band + 1)
            : virtualIndexForCommitIndex(band) + 1
        const y2 = rowCenterY(nextVirtual, rowHeight)
        for (let i = 0; i < segments.length; i++) {
          const seg = segments[i]
          const x1 = laneXAtRow(band, seg.fromLane)
          const x2 = laneXAtRow(band + 1, seg.toLane)
          const x2e =
            seg.kind === 'converge' ? convergeEndX(band, seg.toLane, x1, x2) : x2
          // A converging edge that lands on a node should sweep into it: take
          // the whole horizontal run as the corner radius (capped to half a
          // lane) so there is no leftover straight segment against the ring.
          const cornerRadius =
            seg.kind === 'converge' && x2e !== x2
              ? Math.min(Math.abs(x1 - x2e), laneWidth.value * 0.5)
              : Math.min(seg.kind === 'merge' ? 9 : 6, laneWidth.value * 0.35)
          // Stop the stroke at the ring of a node it starts from (straight or
          // converge) or lands on (straight or merge). A convergence already
          // stops short horizontally through `convergeEndX`.
          const gap = Math.abs(y2 - y1)
          const sy = y2 >= y1 ? 1 : -1
          const startInset =
            seg.kind === 'straight' || seg.kind === 'converge'
              ? Math.min(nodeEndInset(band, seg.fromLane), gap / 2)
              : 0
          const endInset =
            seg.kind === 'straight' || seg.kind === 'merge'
              ? Math.min(nodeEndInset(band + 1, seg.toLane), gap / 2)
              : 0
          const d = graphEdgePath(
            x1,
            y1 + sy * startInset,
            x2e,
            y2 - sy * endInset,
            cornerRadius,
            seg.kind,
          )
          edges.push({ key: `${band}-${i}`, d, color: seg.color, dimmed: isCommitDimmed(band) })
        }
      }
    }

    const pendingVirtual = rows.value.findIndex((row) => row.kind === 'pending')
    if (
      hasPendingRow.value &&
      pendingVirtual >= 0 &&
      items[0].index <= pendingVirtual
    ) {
      const headVirtual = virtualIndexForCommitIndex(headIndex.value)
      if (items[items.length - 1].index >= headVirtual && headVirtual >= 0) {
        const headNode = displayLayout.value.nodes[headIndex.value]
        if (headNode) {
          const x = nodeX(pendingWipLane.value)
          const headX = nodeX(headNode.lane)
          const y1 = rowCenterY(pendingVirtual, rowHeight)
          const y2 = rowCenterY(headVirtual, rowHeight)
          if (pendingWipLane.value === headNode.lane) {
            const headInset = Math.min(
              nodeEndInset(headIndex.value, headNode.lane),
              Math.abs(y2 - y1) / 2,
            )
            edges.push({
              key: 'pending-head',
              d: graphEdgePath(x, y1, x, y2 - headInset),
              color: headNode.color,
              dashed: true,
              pinned: true,
            })
          } else {
            // Own lane: run down beside the rows above HEAD, then curve into
            // the commit's ring.
            const inset = Math.min(
              nodeEndInset(headIndex.value, headNode.lane),
              Math.abs(x - headX),
            )
            const endX = headX + Math.sign(x - headX) * inset
            const cornerRadius = Math.min(
              Math.abs(x - endX),
              laneWidth.value * 0.5,
            )
            edges.push({
              key: 'pending-head',
              d: graphEdgePath(x, y1, endX, y2, cornerRadius, 'converge'),
              color: headNode.color,
              dashed: true,
              pinned: true,
            })
          }

          // Dashed merge edge from the WIP node to the tip of the branch that
          // could not be merged, matching the pending commit's dotted node.
          const sourceIndex = mergeSourceSha.value
            ? commitIndexBySha.value.get(mergeSourceSha.value)
            : undefined
          const sourceNode = sourceIndex == null ? undefined : displayLayout.value.nodes[sourceIndex]
          if (sourceIndex != null && sourceNode) {
            const sourceVirtual = virtualIndexForCommitIndex(sourceIndex)
            const firstVisible = items[0].index
            const lastVisible = items[items.length - 1].index
            if (sourceVirtual >= firstVisible && sourceVirtual <= lastVisible) {
              const sourceY = rowCenterY(sourceVirtual, rowHeight)
              const sourceInset = Math.min(
                nodeEndInset(sourceIndex, sourceNode.lane),
                Math.abs(sourceY - y1) / 2,
              )
              edges.push({
                key: 'merge-conflict-source',
                d: graphEdgePath(
                  x,
                  y1,
                  nodeX(sourceNode.lane),
                  sourceY - (sourceY >= y1 ? sourceInset : -sourceInset),
                  9,
                  'merge',
                ),
                color: sourceNode.color,
                dashed: true,
                pinned: true,
              })
            }
          }
        }
      }
    }

    // Dashed segment from a dirty worktree's WIP node down to its branch tip.
    // The node sits in its own lane, so the segment runs down that lane and
    // curves into the tip, stopping at the tip avatar's ring.
    for (const item of items) {
      const row = resolveWorktreeRow(item.index)
      if (!row) continue
      const node = displayLayout.value.nodes[row.commitIndex]
      if (!node) continue
      const anchorVirtual = virtualIndexForCommitIndex(row.commitIndex)
      if (anchorVirtual < 0) continue
      if (anchorVirtual < items[0].index || anchorVirtual > items[items.length - 1].index) {
        continue
      }
      const x = nodeX(worktreeWipLane(row.worktreeId, node.lane))
      const tipX = nodeX(node.lane)
      const y1 = rowCenterY(item.index, rowHeight)
      const y2 = rowCenterY(anchorVirtual, rowHeight)
      const inset = Math.min(
        nodeEndInset(row.commitIndex, node.lane),
        Math.abs(x - tipX),
      )
      // Dirty worktrees sharing a tip enter its ring at staggered points so
      // their dashed edges do not collapse into one stroke near the node.
      const entry = worktreeWipEntryPoint({
        tipX,
        tipY: y2,
        inset,
        fromX: x,
        rank: worktreeWipRanks.value.get(row.worktreeId),
      })
      const cornerRadius = Math.min(Math.abs(x - entry.x), laneWidth.value * 0.5)
      edges.push({
        key: `worktree-${row.worktreeId}`,
        d: graphEdgePath(x, y1, entry.x, entry.y, cornerRadius, 'converge'),
        color: node.color,
        dashed: true,
        pinned: true,
      })
    }

    // Dotted connector anchored at the base commit circle: horizontal off
    // the base commit, then a rounded corner into the stash lane and up to
    // the stash box. Stashes without a loaded base commit stay floating
    // with no line.
    {
      const stashVirtualByStash = stashVirtualByStashMap.value
      const firstVisible = items[0].index
      const lastVisible = items[items.length - 1].index
      const indexBySha = commitIndexBySha.value
      repo.visibleStashes.forEach((stash, stashIndex) => {
        const stashVirtual = stashVirtualByStash.get(stashIndex)
        if (stashVirtual == null) return
        if (stashVirtual < firstVisible || stashVirtual > lastVisible) return
        const baseIndex = stash.baseSha ? (indexBySha.get(stash.baseSha) ?? -1) : -1
        if (baseIndex < 0) return
        const baseNode = displayLayout.value.nodes[baseIndex]
        if (!baseNode) return
        const baseVirtual = virtualIndexForCommitIndex(baseIndex)
        if (baseVirtual < firstVisible || baseVirtual > lastVisible) return
        const baseX = nodeX(baseNode.lane)
        const boxX = stashBoxX(stashIndex)
        const stashY = rowCenterY(stashVirtual, rowHeight)
        const baseY = rowCenterY(baseVirtual, rowHeight)
        edges.push({
          key: `stash-${stashIndex}`,
          d: graphEdgePath(baseX, baseY, boxX, stashY, 9, 'merge'),
          color: stashColor(stashIndex),
          dashed: true,
          pinned: true,
          dimmed: filtering && !stashMatchesFilter(stash, graphFilter.value),
        })
      })
    }

    return edges
  })

  const visibleNodes = computed<VisibleNode[]>(() => {
    const nodes: VisibleNode[] = []
    const filtering = isGraphFiltering(graphFilter.value)

    if (hasPendingRow.value) {
      const pendingVirtual = rows.value.findIndex((row) => row.kind === 'pending')
      const visible =
        pendingVirtual >= 0 &&
        virtualItems.value.some((item) => item.index === pendingVirtual)
      const headNode = displayLayout.value.nodes[headIndex.value]
      if (visible && headNode) {
        nodes.push({
          key: 'pending',
          cx: nodeX(pendingWipLane.value),
          cy: rowCenterY(pendingVirtual, rowHeight),
          color: headNode.color,
          selected: pendingRowSelected.value,
          merge: false,
          pending: true,
        })
      }
    }

    for (const item of virtualItems.value) {
      const worktreeRow = resolveWorktreeRow(item.index)
      if (worktreeRow) {
        const node = displayLayout.value.nodes[worktreeRow.commitIndex]
        if (node) {
          nodes.push({
            key: `worktree-${worktreeRow.worktreeId}`,
            cx: nodeX(worktreeWipLane(worktreeRow.worktreeId, node.lane)),
            cy: rowCenterY(item.index, rowHeight),
            color: node.color,
            selected: false,
            merge: false,
            pending: true,
          })
        }
        continue
      }
      const stashIndex = resolveStashIndex(item.index)
      if (stashIndex !== null) {
        const stash = repo.visibleStashes[stashIndex]
        nodes.push({
          key: `stash-${stashIndex}`,
          cx: stashBoxX(stashIndex),
          cy: rowCenterY(item.index, rowHeight),
          color: stashColor(stashIndex),
          selected: repo.visibleStashes[stashIndex]?.id === selectedStash.value,
          merge: false,
          stash: true,
          stashIndex,
          dimmed: filtering && stash ? !stashMatchesFilter(stash, graphFilter.value) : false,
        })
        continue
      }
      const commitIndex = resolveCommitIndex(item.index)
      if (commitIndex === null) continue
      const node = displayLayout.value.nodes[commitIndex]
      const commit = viewCommits.value[commitIndex]
      if (!node || !commit) continue
      nodes.push({
        key: node.sha,
        cx: nodeX(node.lane),
        cy: rowCenterY(item.index, rowHeight),
        color: node.color,
        selected: node.sha === selectedSha.value,
        merge: commit.isMerge,
        author: commit.author,
        dimmed: filtering && !commitMatchesFilter(commit, graphFilter.value),
      })
    }

    return nodes
  })

  return {
    graphContentWidth,
    visibleEdges,
    visibleNodes,
    layout: displayLayout,
    laneX: nodeX,
    stashColor,
    stashBoxX,
    worktreeWipLane,
    pendingWipLane,
  }
}
