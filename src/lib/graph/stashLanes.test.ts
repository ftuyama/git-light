import { describe, expect, it } from 'vitest'
import { laneColor } from '@/lib/utils'
import { placeStashes } from './stashLanes'
import type { GraphLayout } from './computeGraphLayout'

function layout(partial: Partial<GraphLayout>): GraphLayout {
  return {
    nodes: partial.nodes ?? [],
    bands: partial.bands ?? [],
    maxLanes: partial.maxLanes ?? 1,
  }
}

/** HEAD on lane 0, a remote branch tip on lane 1. */
const indexBySha = new Map([
  ['head', 0],
  ['origin', 1],
])

function twoLaneLayout(): GraphLayout {
  return layout({
    nodes: [
      { sha: 'head', row: 0, lane: 0, color: '' },
      { sha: 'origin', row: 1, lane: 1, color: '' },
    ],
    bands: [
      [
        { fromLane: 0, toLane: 0, kind: 'straight', color: '' },
        { fromLane: 1, toLane: 1, kind: 'straight', color: '' },
      ],
    ],
    maxLanes: 2,
  })
}

describe('placeStashes', () => {
  it('never puts a stash on a branch lane', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([1])
    // The remote branch moves right instead of sharing the stash's lane.
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 2])
  })

  it('gives each tip stash its own inserted lane', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'head' }, { baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([1, 2])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 3])
    expect(result.layout.nodes[1].color).toBe(laneColor(3))
    expect(result.layout.maxLanes).toBe(4)
  })

  it('puts a stash based on an older commit in its own lane', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'origin' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([2])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 1])
  })

  it('gives floating stashes their own inserted lanes', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: null }, { baseSha: 'missing' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([1, 2])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 3])
  })

  it('keeps stashes on different bases in different lanes', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'head' }, { baseSha: 'origin' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([1, 3])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 2])
  })
})
