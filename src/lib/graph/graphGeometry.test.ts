import { describe, expect, it } from 'vitest'
import { graphEdgePath } from './graphEdgePath'
import { mergeMarkerRadius, nodeEdgeEndInset, NODE_RING_WIDTH } from './nodeEdgeInset'
import { NODE_EDGE_PADDING, nodeCenterX, nodeStripWidth } from './graphViewport'

describe('graphEdgePath', () => {
  it('draws a straight vertical line when lanes match', () => {
    expect(graphEdgePath(10, 5, 10, 35)).toBe('M10 5 L10 35')
  })

  it('draws a smooth merge with a rounded corner near the source row', () => {
    const d = graphEdgePath(10, 5, 30, 35, 5, 'merge')
    expect(d).toBe('M10 5 L25 5 Q30 5 30 10 L30 35')
    expect(d).toContain('Q')
  })

  it('anchors branch forks with a rounded corner near the target row', () => {
    const d = graphEdgePath(10, 5, 30, 35, 5, 'laneChange')
    expect(d).toBe('M10 5 L10 30 Q10 35 15 35 L30 35')
    expect(d).toContain('Q')
  })

  it('anchors convergences with a rounded corner near the target row', () => {
    const d = graphEdgePath(30, 5, 10, 35, 5, 'converge')
    expect(d).toBe('M30 5 L30 30 Q30 35 25 35 L10 35')
    expect(d).toContain('Q')
  })

  it('mirrors the merge corner when lanes are flipped left', () => {
    const d = graphEdgePath(30, 5, 10, 35, 5, 'merge')
    expect(d).toBe('M30 5 L15 5 Q10 5 10 10 L10 35')
    expect(d).toContain('Q')
  })
})

describe('nodeEdgeEndInset', () => {
  it('stops one pixel inside the avatar ring for regular nodes', () => {
    const nodeSize = 21
    expect(nodeEdgeEndInset(nodeSize, false)).toBe(nodeSize / 2 + NODE_RING_WIDTH - 1)
  })

  it('stops inside the merge marker, which is smaller than the avatar', () => {
    const nodeSize = 21
    expect(mergeMarkerRadius(nodeSize)).toBe(5.5)
    expect(nodeEdgeEndInset(nodeSize, true)).toBe(4.5)
  })

  it('keeps the merge marker at its minimum size on small zoom levels', () => {
    expect(mergeMarkerRadius(10)).toBe(3)
    expect(nodeEdgeEndInset(10, true)).toBe(2)
  })

  it('never returns a negative inset', () => {
    expect(nodeEdgeEndInset(0, true)).toBeGreaterThanOrEqual(0)
    expect(nodeEdgeEndInset(1, false)).toBeGreaterThanOrEqual(0)
  })
})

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
