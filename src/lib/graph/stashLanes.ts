import type { GraphLayout } from './computeGraphLayout'
import { remapLayoutLanes } from './remapLayoutLanes'

export interface StashLaneOptions {
  layout: GraphLayout
  /** Rows the layout was built from, used to detect commits mid-line. */
  commits: { sha: string; parents: string[] }[]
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
 * A stash on the **tip** of a branch — no child commit on its lane, so it is
 * the last commit of that line — and without a WIP row shares that branch's
 * lane, so it reads as the branch's hanging row. Otherwise it gets an inserted
 * lane of its own, right of the base lane: a stash never lands in the middle of
 * a branch line and never doubles up with the WIP row. Inserted lanes shift the
 * branches right instead of a stash box borrowing their column.
 */
export function placeStashes(options: StashLaneOptions): StashLaneResult {
  const { layout, commits, stashes, indexBySha, headIndex } = options
  const wipCommits = options.wipCommits ?? new Set<number>()
  const headLane = layout.nodes[headIndex]?.lane ?? 0

  // A commit with a child on its own lane sits in the middle of that line, so
  // a stash box there would land between commits.
  const midLine = new Set<string>()
  commits.forEach((commit, index) => {
    const childLane = layout.nodes[index]?.lane
    if (childLane == null) return
    for (const parent of commit.parents) {
      const parentIndex = indexBySha.get(parent)
      if (parentIndex != null && layout.nodes[parentIndex]?.lane === childLane) {
        midLine.add(parent)
      }
    }
  })

  const sharedLanes = new Set<number>()
  /** Next relative slot per base lane; slot 0 (share) is only used once. */
  const nextSlot = new Map<number, number>()
  const placements = stashes.map((stash) => {
    const baseSha = stash.baseSha
    const baseIndex = baseSha ? (indexBySha.get(baseSha) ?? -1) : -1
    const baseLane = baseIndex >= 0 ? (layout.nodes[baseIndex]?.lane ?? headLane) : headLane
    const canShare =
      baseSha != null &&
      baseIndex >= 0 &&
      // Only the tip of a branch can host the stash.
      !midLine.has(baseSha) &&
      // The stash's own base must not already carry a WIP row. A WIP on
      // another branch that merely reuses the column must not block it.
      !wipCommits.has(baseIndex) &&
      !sharedLanes.has(baseLane)

    if (canShare) {
      sharedLanes.add(baseLane)
      return { baseLane, slot: 0 }
    }
    const slot = nextSlot.get(baseLane) ?? 1
    nextSlot.set(baseLane, slot + 1)
    return { baseLane, slot }
  })

  // Inserted lanes shift the following lanes right: each base lane's slots get
  // the indexes right after its own, and everything after moves by the count.
  const maxLane = Math.max(1, layout.maxLanes)
  const shift = new Map<number, number>()
  let total = maxLane
  let inserted = 0
  for (let lane = 0; lane < maxLane; lane++) {
    shift.set(lane, inserted)
    inserted += (nextSlot.get(lane) ?? 1) - 1
  }
  total += inserted
  const mapLane = (lane: number): number => lane + (shift.get(lane) ?? inserted)

  return {
    layout: { ...remapLayoutLanes(layout, mapLane), maxLanes: total },
    lanes: placements.map(({ baseLane, slot }) => mapLane(baseLane) + slot),
  }
}
