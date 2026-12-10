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
  it('shares the lane of a base branch that has no WIP row', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([0])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 1])
  })

  it('moves a stash out of a lane that already shows a WIP row', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
      wipCommits: new Set([0]),
    })
    expect(result.lanes).toEqual([1])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 2])
  })

  it('gives extra stashes on the same base their own inserted lane', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'head' }, { baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([0, 1])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 2])
    expect(result.layout.nodes[1].color).toBe(laneColor(2))
  })

  it('shares the lane of an older branch without a WIP row', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'origin' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([1])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 1])
  })

  it('does not share when the stash base is not the branch tip', () => {
    const result = placeStashes({
      layout: layout({
        nodes: [
          { sha: 'head', row: 0, lane: 0, color: '' },
          { sha: 'base', row: 1, lane: 0, color: '' },
          { sha: 'origin', row: 2, lane: 1, color: '' },
        ],
        bands: [[], [], []],
        maxLanes: 2,
      }),
      stashes: [{ baseSha: 'base' }],
      indexBySha: new Map([
        ['head', 0],
        ['base', 1],
        ['origin', 2],
      ]),
      headIndex: 0,
    })
    // A newer commit above `base` on its lane would leave the box mid-line.
    expect(result.lanes).toEqual([1])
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

  it('keeps stashes on different branches in their own branch lanes', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'head' }, { baseSha: 'origin' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([0, 1])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 1])
  })
})
