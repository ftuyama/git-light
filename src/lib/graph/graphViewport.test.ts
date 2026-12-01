import { describe, expect, it } from 'vitest'
import { NODE_EDGE_PADDING, nodeCenterX, nodeStripWidth } from './graphViewport'
import { NODE_RING_WIDTH } from './nodeEdgeInset'

describe('nodeCenterX', () => {
  it('leaves nodes inside the column untouched', () => {
    expect(nodeCenterX(60, 21, 300)).toBe(60)
  })

  it('pins a node past the right edge, ring and padding included', () => {
    const edge = 21 / 2 + NODE_RING_WIDTH + NODE_EDGE_PADDING
    expect(nodeCenterX(280, 21, 56)).toBe(56 - edge)
  })

  it('pins every lane past the edge to the same position', () => {
    expect(nodeCenterX(400, 21, 56)).toBe(nodeCenterX(120, 21, 56))
  })

  it('keeps the node inside a column narrower than the strip itself', () => {
    const edge = 21 / 2 + NODE_RING_WIDTH + NODE_EDGE_PADDING
    expect(nodeCenterX(30, 21, 12)).toBe(edge)
  })
})

describe('nodeStripWidth', () => {
  it('centers the avatar inside the strip', () => {
    const nodeSize = 21
    const width = nodeStripWidth(nodeSize)
    const center = nodeCenterX(400, nodeSize, width)
    expect(center).toBe(width / 2)
  })
})
