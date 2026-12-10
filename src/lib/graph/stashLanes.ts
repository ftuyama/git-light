import { edgeColor, type GraphLayout } from './computeGraphLayout'
import { laneColor } from '@/lib/utils'

export interface StashLaneOptions {
  layout: GraphLayout
  stashes: { baseSha: string | null }[]
  indexBySha: Map<string, number>
  headIndex: number
  /** Commits whose branch already shows a WIP row (pending row or another worktree). */
  wipCommits?: Set<number>
  /** Distinct branch labels drawing on each lane; >1 means the lane is shared. */
  laneBranchLabels?: Map<number, Set<string>>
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
 * A stash whose base commit belongs to a branch with no WIP row shares that
 * branch's lane, so it reads as the branch's hanging row. A branch that already
 * shows a WIP row keeps its lane for the WIP: its stashes get inserted lanes of
 * their own, right of the base lane, so no two hanging rows overlap. Extra
 * stashes on a shared base also get their own lanes, and lanes are inserted
 * (branches shift right) instead of sharing a column with a stash box.
 */
export function placeStashes(options: StashLaneOptions): StashLaneResult {
  const { layout, stashes, indexBySha, headIndex } = options
  const wipCommits = options.wipCommits ?? new Set<number>()
  const laneBranchLabels = options.laneBranchLabels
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

  for (const stash of stashes) {
    const baseIndex = stash.baseSha ? (indexBySha.get(stash.baseSha) ?? -1) : -1
    const baseLane = baseIndex >= 0 ? (layout.nodes[baseIndex]?.lane ?? headLane) : headLane
    baseLanes.push(baseLane)
    const canShare =
      baseIndex >= 0 &&
      // Any WIP on the lane (the pending row or a dirty worktree) owns it.
      !wipLanes.has(baseLane) &&
      !sharedLane.has(baseLane) &&
      // Only join a lane that unambiguously belongs to one branch. A lane
      // shared by another branch (e.g. a merged branch tip) would put the
      // stash box in the middle of that branch's line.
      (laneBranchLabels?.get(baseLane)?.size ?? 0) <= 1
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
