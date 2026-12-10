import { edgeColor, type GraphLayout } from './computeGraphLayout'
import { laneColor } from '@/lib/utils'

export interface StashLaneOptions {
  layout: GraphLayout
  stashes: { baseSha: string | null }[]
  indexBySha: Map<string, number>
  headIndex: number
  /** Commits whose branch already shows a WIP row (pending row or another worktree). */
  wipCommits?: Set<number>
}

export interface StashLaneResult {
  /** Layout with the extra stash lanes inserted (other lanes shift right). */
  layout: GraphLayout
  /** Lane of each stash box, in the returned layout's coordinates. */
  lanes: number[]
}

/**
 * Picks the lane for each stash box.
 *
 * A stash on the **tip** of a branch (nothing newer on its lane) and without a
 * WIP row shares that branch's lane, so it reads as the branch's hanging row.
 * Otherwise it gets an inserted lane of its own, right of the base lane: a
 * stash never lands in the middle of a branch line (newer commits below/above
 * it) and never doubles up with the WIP row. Inserted lanes shift the branches
 * right instead of a stash box borrowing their column.
 */
export function placeStashes(options: StashLaneOptions): StashLaneResult {
  const { layout, stashes, indexBySha, headIndex } = options
  const wipCommits = options.wipCommits ?? new Set<number>()
  const headLane = layout.nodes[headIndex]?.lane ?? 0
  let maxLane = Math.max(1, layout.maxLanes, headLane + 1)
  for (const node of layout.nodes) maxLane = Math.max(maxLane, node.lane + 1)
  for (const band of layout.bands) {
    for (const edge of band) {
      maxLane = Math.max(maxLane, edge.fromLane + 1, edge.toLane + 1)
    }
  }

  const baseLanes: number[] = []
  const offsets: number[] = []
  const nextOffset = new Map<number, number>()
  const sharedLane = new Set<number>()
  const wipLanes = new Set<number>()
  for (const index of wipCommits) {
    const lane = layout.nodes[index]?.lane
    if (lane != null) wipLanes.add(lane)
  }

  /** Is there a commit newer than `baseIndex` drawn on the same lane? */
  const hasNewerCommitOnLane = (baseIndex: number, lane: number): boolean =>
    layout.nodes.some((node, index) => index < baseIndex && node.lane === lane)

  for (const stash of stashes) {
    const baseIndex = stash.baseSha ? (indexBySha.get(stash.baseSha) ?? -1) : -1
    const baseLane = baseIndex >= 0 ? (layout.nodes[baseIndex]?.lane ?? headLane) : headLane
    baseLanes.push(baseLane)
    const canShare =
      baseIndex >= 0 &&
      // Only the tip of a branch can host the stash: anything newer on the
      // same lane would leave the box sitting in the middle of that line.
      !hasNewerCommitOnLane(baseIndex, baseLane) &&
      // Any WIP on the lane (the pending row or a dirty worktree) owns it.
      !wipLanes.has(baseLane) &&
      !sharedLane.has(baseLane)
    if (canShare) {
      sharedLane.add(baseLane)
      offsets.push(0)
      continue
    }
    // Relative slots start at 1: the base lane stays the branch/WIP lane.
    const next = nextOffset.get(baseLane) ?? 1
    offsets.push(next)
    nextOffset.set(baseLane, next + 1)
  }

  // Lanes inserted right after each base lane, to fit every slot.
  const insertions = new Map<number, number>()
  offsets.forEach((offset, i) => {
    if (offset === 0) return
    const baseLane = baseLanes[i]
    insertions.set(baseLane, Math.max(insertions.get(baseLane) ?? 0, offset))
  })

  const laneIndex = new Map<number, number>()
  const slotIndex = new Map<string, number>()
  let total = 0
  for (let lane = 0; lane < maxLane; lane++) {
    laneIndex.set(lane, total)
    total += 1
    const extra = insertions.get(lane) ?? 0
    for (let slot = 1; slot <= extra; slot++) {
      slotIndex.set(`${lane}:${slot}`, total)
      total += 1
    }
  }

  const mapLane = (lane: number): number => laneIndex.get(lane) ?? lane
  const stashLanes = baseLanes.map((baseLane, i) =>
    slotIndex.get(`${baseLane}:${offsets[i]}`) ?? mapLane(baseLane) + offsets[i],
  )

  return {
    layout: {
      maxLanes: Math.max(1, total),
      laneState: layout.laneState,
      nodes: layout.nodes.map((node) => ({
        ...node,
        lane: mapLane(node.lane),
        color: laneColor(mapLane(node.lane)),
      })),
      bands: layout.bands.map((band) =>
        band.map((edge) => {
          const fromLane = mapLane(edge.fromLane)
          const toLane = mapLane(edge.toLane)
          return {
            ...edge,
            fromLane,
            toLane,
            color: edgeColor(fromLane, toLane, edge.kind),
          }
        }),
      ),
    },
    lanes: stashLanes,
  }
}
