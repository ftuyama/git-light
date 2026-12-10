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

/** Commit rows matching a layout, with parent links for mid-line detection. */
function commitsFrom(
  graph: GraphLayout,
  parents: Record<string, string[]> = {},
): { sha: string; parents: string[] }[] {
  return graph.nodes.map((node) => ({ sha: node.sha, parents: parents[node.sha] ?? [] }))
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
    const graph = twoLaneLayout()
    const result = placeStashes({
      layout: graph,
      commits: commitsFrom(graph),
      stashes: [{ baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([0])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 1])
  })

  it('moves a stash out of a lane that already shows a WIP row', () => {
    const graph = twoLaneLayout()
    const result = placeStashes({
      layout: graph,
      commits: commitsFrom(graph),
      stashes: [{ baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
      wipCommits: new Set([0]),
    })
    expect(result.lanes).toEqual([1])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 2])
  })

  it('ignores a WIP that only reuses the same column on another commit', () => {
    const graph = layout({
      nodes: [
        { sha: 'head', row: 0, lane: 0, color: '' },
        { sha: 'older', row: 1, lane: 0, color: '' },
        { sha: 'origin', row: 2, lane: 1, color: '' },
      ],
      bands: [[], [], []],
      maxLanes: 2,
    })
    const result = placeStashes({
      layout: graph,
      commits: commitsFrom(graph),
      stashes: [{ baseSha: 'head' }],
      indexBySha: new Map([
        ['head', 0],
        ['older', 1],
        ['origin', 2],
      ]),
      headIndex: 0,
      wipCommits: new Set([1]),
    })
    expect(result.lanes).toEqual([0])
  })

  it('gives extra stashes on the same base their own inserted lane', () => {
    const graph = twoLaneLayout()
    const result = placeStashes({
      layout: graph,
      commits: commitsFrom(graph),
      stashes: [{ baseSha: 'head' }, { baseSha: 'head' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([0, 1])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 2])
    expect(result.layout.nodes[1].color).toBe(laneColor(2))
  })

  it('shares the lane of an older branch without a WIP row', () => {
    const graph = twoLaneLayout()
    const result = placeStashes({
      layout: graph,
      commits: commitsFrom(graph),
      stashes: [{ baseSha: 'origin' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([1])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 1])
  })

  it('does not share when the stash base is not the branch tip', () => {
    const graph = layout({
      nodes: [
        { sha: 'head', row: 0, lane: 0, color: '' },
        { sha: 'base', row: 1, lane: 0, color: '' },
        { sha: 'origin', row: 2, lane: 1, color: '' },
      ],
      bands: [[], [], []],
      maxLanes: 2,
    })
    const result = placeStashes({
      layout: graph,
      commits: commitsFrom(graph, { head: ['base'] }),
      stashes: [{ baseSha: 'base' }],
      indexBySha: new Map([
        ['head', 0],
        ['base', 1],
        ['origin', 2],
      ]),
      headIndex: 0,
    })
    // `head` is a child of `base` on the same lane, so the stash sits mid-line.
    expect(result.lanes).toEqual([1])
  })

  it('shares a tip lane even when another branch reuses the column above', () => {
    const graph = layout({
      nodes: [
        { sha: 'other', row: 0, lane: 0, color: '' },
        { sha: 'tip', row: 1, lane: 0, color: '' },
      ],
      bands: [[], []],
      maxLanes: 1,
    })
    const result = placeStashes({
      layout: graph,
      commits: commitsFrom(graph),
      stashes: [{ baseSha: 'tip' }],
      indexBySha: new Map([
        ['other', 0],
        ['tip', 1],
      ]),
      headIndex: 0,
    })
    expect(result.lanes).toEqual([0])
  })

  it('gives floating stashes their own inserted lanes', () => {
    const graph = twoLaneLayout()
    const result = placeStashes({
      layout: graph,
      commits: commitsFrom(graph),
      stashes: [{ baseSha: null }, { baseSha: 'missing' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([1, 2])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 3])
  })

  it('keeps stashes on different branches in their own branch lanes', () => {
    const graph = twoLaneLayout()
    const result = placeStashes({
      layout: graph,
      commits: commitsFrom(graph),
      stashes: [{ baseSha: 'head' }, { baseSha: 'origin' }],
      indexBySha,
      headIndex: 0,
    })
    expect(result.lanes).toEqual([0, 1])
    expect(result.layout.nodes.map((node) => node.lane)).toEqual([0, 1])
  })
})
