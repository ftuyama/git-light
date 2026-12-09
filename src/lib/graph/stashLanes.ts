import { edgeColor, type GraphLayout } from './computeGraphLayout'
import { laneColor } from '@/lib/utils'

export interface StashLaneOptions {
  layout: GraphLayout
  stashes: { baseSha: string | null }[]
  indexBySha: Map<string, number>
  headIndex: number
  /** The current branch already shows a pending/WIP row in its own lane. */
  hasPendingRow: boolean
}

export interface StashLaneResult {
  /** Layout with the extra stash lanes inserted (other lanes shift right). */
  layout: GraphLayout
  /** Lane of each stash box, in the returned layout's coordinates. */
  lanes: number[]
}

/**
 * Places each stash box in its own swimlane, immediately right of the lane of
 * the commit it was stashed from.
 *
 * A stash created on the current tip may take the tip's own lane (it reads as
 * the branch's hanging row) — unless the pending/WIP row already occupies that
 * lane. Every other stash gets a fresh lane. Those lanes are *inserted*, so
 * other branches move right instead of sharing a column with a stash.
 */
export function placeStashes(options: StashLaneOptions): StashLaneResult {
  const { layout, stashes, indexBySha, headIndex, hasPendingRow } = options
  const headLane = layout.nodes[headIndex]?.lane ?? 0
  const maxLane = Math.max(
    1,
    layout.maxLanes,
    headLane + 1,
    ...layout.nodes.map((node) => node.lane + 1),
    ...layout.bands.flat().flatMap((edge) => [edge.fromLane + 1, edge.toLane + 1]),
  )

  const baseLanes: number[] = []
  const offsets: number[] = []
  const nextOffset = new Map<number, number>()
  let headSlotUsed = false

  for (const stash of stashes) {
    const baseIndex = stash.baseSha ? (indexBySha.get(stash.baseSha) ?? -1) : -1
    const baseLane = baseIndex >= 0 ? (layout.nodes[baseIndex]?.lane ?? headLane) : headLane
    baseLanes.push(baseLane)

    const anchoredOnTip = baseIndex >= 0 && baseIndex === headIndex
    if (anchoredOnTip && !hasPendingRow && !headSlotUsed) {
      headSlotUsed = true
      offsets.push(0)
      continue
    }
    // Relative slots start at 1: the base lane itself stays a branch lane.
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
  const stashLanes = baseLanes.map((baseLane, i) => {
    const offset = offsets[i]
    if (offset === 0) return mapLane(baseLane)
    return slotIndex.get(`${baseLane}:${offset}`) ?? mapLane(baseLane) + offset
  })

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
