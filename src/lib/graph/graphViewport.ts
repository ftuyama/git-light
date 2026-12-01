import { NODE_RING_WIDTH } from './nodeEdgeInset'

/** Gap kept between an avatar's ring and the edges of the pinned node strip. */
export const NODE_EDGE_PADDING = 3

/** Half the space an avatar plus its ring takes, padding included. */
export function nodeOuterRadius(nodeSize: number): number {
  return nodeSize / 2 + NODE_RING_WIDTH + NODE_EDGE_PADDING
}

/** Width of the strip the pinned avatars sit in. */
export function nodeStripWidth(nodeSize: number): number {
  return nodeOuterRadius(nodeSize) * 2
}

/**
 * Keeps a commit node fully inside the graph column when the column is narrower
 * than the lanes it draws.
 *
 * GitKraken and GitCraft pin the node instead of letting it scroll out of view:
 * the avatar always stays visible, centered in its strip, and only its own lane
 * bends in to reach it.
 */
export function nodeCenterX(x: number, nodeSize: number, columnWidth: number): number {
  const edge = nodeOuterRadius(nodeSize)
  const high = Math.max(edge, columnWidth - edge)
  return Math.min(Math.max(x, edge), high)
}
