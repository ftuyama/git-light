import type { GraphLayout } from './computeGraphLayout'

export interface WorktreeWipAnchor {
  worktreeId: string
  commitIndex: number
}

export interface WorktreeWipLaneOptions {
  layout: GraphLayout
  anchors: WorktreeWipAnchor[]
  /** Lanes already claimed by other graph extras, such as stash boxes. */
  reservedLanes?: number[]
}

export interface PendingWipLaneOptions {
  layout: GraphLayout
  headIndex: number
  /** Lanes claimed by stash boxes or linked-worktree WIP nodes. */
  reservedLanes?: number[]
}

/**
 * Picks the lane for each linked worktree's WIP node.
 *
 * The checked-out branch's pending row continues straight down its own lane,
 * but another worktree's WIP is uncommitted work on a branch that is not on
 * screen as its own line. Its node is placed in the first lane right of the
 * branch tip that is free of the band leading into that tip, so the dashed
 * segment can curve from there into the tip without running over another
 * branch. Every WIP keeps its own lane, which also keeps them from overlapping
 * when two worktrees sit on the same commit.
 */
export function resolvePendingWipLane(options: PendingWipLaneOptions): number {
  const { layout, headIndex, reservedLanes = [] } = options
  const headLane = layout.nodes[headIndex]?.lane ?? 0
  if (headIndex <= 0) return headLane

  // Rows above HEAD sit between the pending row and the commit it hangs from.
  // If any of them (or an extra WIP/stash lane) uses HEAD's lane, the dashed
  // edge would run through those rows and make them look part of HEAD.
  const blocked = new Set<number>(reservedLanes)
  let maxLane = headLane
  for (const lane of reservedLanes) maxLane = Math.max(maxLane, lane)
  for (let index = 0; index < headIndex; index++) {
    const node = layout.nodes[index]
    if (node) {
      blocked.add(node.lane)
      maxLane = Math.max(maxLane, node.lane)
    }
    for (const edge of layout.bands[index] ?? []) {
      blocked.add(edge.fromLane)
      blocked.add(edge.toLane)
      maxLane = Math.max(maxLane, edge.fromLane, edge.toLane)
    }
  }
  return blocked.has(headLane) ? maxLane + 1 : headLane
}

export function resolveWorktreeWipLanes(
  options: WorktreeWipLaneOptions,
): Map<string, number> {
  const { layout, anchors, reservedLanes = [] } = options
  const taken = new Set<number>(reservedLanes)
  const lanes = new Map<string, number>()

  for (const anchor of anchors) {
    const tipLane = layout.nodes[anchor.commitIndex]?.lane ?? 0
    const occupied = new Set<number>([tipLane, ...taken])
    // The WIP row sits directly above the tip commit, so its dashed segment
    // crosses the band that leads into that commit.
    const band = anchor.commitIndex > 0 ? layout.bands[anchor.commitIndex - 1] : undefined
    for (const edge of band ?? []) {
      occupied.add(edge.fromLane)
      occupied.add(edge.toLane)
    }

    let lane = tipLane + 1
    while (occupied.has(lane)) lane++
    taken.add(lane)
    lanes.set(anchor.worktreeId, lane)
  }

  return lanes
}
