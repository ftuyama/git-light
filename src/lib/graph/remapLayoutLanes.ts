import { edgeColor, type GraphLayout } from './computeGraphLayout'
import { laneColor } from '@/lib/utils'

/**
 * Rewrites every node and edge lane through `mapLane`, recoloring by lane.
 * Shared by the initial head-lane remap and the stash lane insertion.
 */
export function remapLayoutLanes(
  layout: GraphLayout,
  mapLane: (lane: number) => number,
): GraphLayout {
  return {
    ...layout,
    nodes: layout.nodes.map((node) => {
      const lane = mapLane(node.lane)
      return { ...node, lane, color: laneColor(lane) }
    }),
    bands: layout.bands.map((band) =>
      band.map((edge) => {
        const fromLane = mapLane(edge.fromLane)
        const toLane = mapLane(edge.toLane)
        return { ...edge, fromLane, toLane, color: edgeColor(fromLane, toLane, edge.kind) }
      }),
    ),
  }
}
