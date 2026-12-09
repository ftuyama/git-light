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
  it('keeps a single stash on the current tip in the branch lane', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
      hasPendingRow: false,
    })
    expect(result.lanes).toEqual([0])
    // No extra lane inserted, so the remote branch keeps its column.
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 1])
  })

  it('inserts a new lane for a second tip stash and shifts other branches right', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'head' }, { baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
      hasPendingRow: false,
    })
    expect(result.lanes).toEqual([0, 1])
    // origin/fix/… moves out of the stash's lane.
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 2])
    expect(result.layout.nodes[1].color).toBe(laneColor(2))
    expect(result.layout.maxLanes).toBe(3)
  })

  it('pushes tip stashes right when the WIP row owns the branch lane', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'head' }, { baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
      hasPendingRow: true,
    })
    // WIP lane 0, stash@{0} lane 1, stash@{1} lane 2, remote branch lane 3.
    expect(result.lanes).toEqual([1, 2])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 3])
  })

  it('puts a stash based on an older commit in its own lane', () => {
    const result = placeStashes({
      layout: twoLaneLayout(),
      stashes: [{ baseSha: 'origin' }],
      indexBySha,
      headIndex: 0,
      hasPendingRow: false,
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
      hasPendingRow: false,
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
      hasPendingRow: false,
    })
    expect(result.lanes).toEqual([0, 2])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 1])
  })
})
