import { describe, expect, it } from 'vitest'
import { computeGraphLayout, extendGraphLayout, type GraphLayout } from './computeGraphLayout'
import {
  resolvePendingWipLane,
  resolveWorktreeWipLanes,
  resolveWorktreeWipRanks,
  worktreeWipEntryPoint,
} from './worktreeWipLanes'
import { laneColor } from '@/lib/utils'
import { makeCommit } from './testFixtures'

function layout(partial: Partial<GraphLayout>): GraphLayout {
  return {
    nodes: partial.nodes ?? [],
    bands: partial.bands ?? [],
    maxLanes: partial.maxLanes ?? 1,
  }
}

describe('computeGraphLayout', () => {
  it('keeps a linear history in a single lane', () => {
    const commits = [
      makeCommit('c', ['b']),
      makeCommit('b', ['a']),
      makeCommit('a', []),
    ]
    const layout = computeGraphLayout(commits)
    expect(layout.maxLanes).toBe(1)
    expect(layout.nodes.map((node) => node.lane)).toEqual([0, 0, 0])
  })

  it('assigns a second lane for a branch and merge', () => {
    // m merges feature(f) into main; f branched from a.
    const commits = [
      makeCommit('m', ['d', 'f']),
      makeCommit('d', ['a']),
      makeCommit('f', ['a']),
      makeCommit('a', []),
    ]
    const layout = computeGraphLayout(commits)
    expect(layout.maxLanes).toBeGreaterThanOrEqual(2)
    // The merge commit claims lane 0, its merge parent reserves another lane.
    expect(layout.nodes[0].lane).toBe(0)
    expect(layout.nodes.find((node) => node.sha === 'f')!.lane).toBeGreaterThan(0)
  })

  it('produces a fan-out edge from a merge commit to its second parent', () => {
    const commits = [
      makeCommit('m', ['d', 'f']),
      makeCommit('d', ['a']),
      makeCommit('f', ['a']),
      makeCommit('a', []),
    ]
    const layout = computeGraphLayout(commits)
    const mergeBand = layout.bands[0]
    const diagonal = mergeBand.find((edge) => edge.fromLane !== edge.toLane)
    expect(diagonal).toBeDefined()
  })

  it('tags only merge fan-outs with a merge edge kind', () => {
    const commits = [
      makeCommit('m', ['d', 'f']),
      makeCommit('d', ['a']),
      makeCommit('f', ['a']),
      makeCommit('a', []),
    ]
    const layout = computeGraphLayout(commits)
    const mergeBand = layout.bands[0]
    const mergeFork = mergeBand.find((edge) => edge.fromLane !== edge.toLane)
    expect(mergeFork?.kind).toBe('merge')
    // The fan-out edge itself reaches the branch lane; no duplicate straight.
    expect(mergeBand.filter((edge) => edge.toLane === 1)).toHaveLength(1)
  })

  it('frees a lane after a branch converges on the main line', () => {
    const commits = [
      makeCommit('m', ['d', 'f']),
      makeCommit('d', ['a']),
      makeCommit('f', ['a']),
      makeCommit('a', []),
    ]
    const layout = computeGraphLayout(commits)
    expect(layout.nodes.find((node) => node.sha === 'a')!.lane).toBe(0)
  })

  it('colors the branch convergence with the branch lane, not the main lane', () => {
    // main: m2 <- m1; test branched off m1 with t2 <- t1.
    const commits = [
      makeCommit('m2', ['m1']),
      makeCommit('t2', ['t1']),
      makeCommit('t1', ['m1']),
      makeCommit('m1', []),
    ]
    const layout = computeGraphLayout(commits)
    expect(layout.nodes.map((node) => node.lane)).toEqual([0, 1, 1, 0])

    const branchLane = layout.nodes[1].lane
    const converge = layout.bands[2].find((edge) => edge.kind === 'converge')
    expect(converge).toBeDefined()
    expect(converge!.fromLane).toBe(branchLane)
    expect(converge!.toLane).toBe(0)
    expect(converge!.color).toBe(laneColor(branchLane))
    expect(converge!.color).not.toBe(laneColor(0))
  })

  it('keeps a converging branch in its lane until its fork row', () => {
    // main branched off base one commit ago; the other branch still has four
    // commits between its tip and base.
    const commits = [
      makeCommit('other2', ['other1']),
      makeCommit('main2', ['base']),
      makeCommit('other1', ['base']),
      makeCommit('base', []),
      makeCommit('root', []),
    ]
    const layout = computeGraphLayout(commits)
    expect(layout.nodes.map((node) => node.lane)).toEqual([0, 1, 0, 0, 0])

    // Row 1 (main2) must not drop into lane 0 right below itself.
    expect(layout.bands[1].some((edge) => edge.fromLane === 1 && edge.toLane === 0)).toBe(false)

    // The branch descends in its own lane through the other branch's commits.
    expect(
      layout.bands[1].some(
        (edge) => edge.fromLane === 1 && edge.toLane === 1 && edge.kind === 'straight',
      ),
    ).toBe(true)
    expect(layout.bands[1].some((edge) => edge.fromLane === 0 && edge.toLane === 0)).toBe(true)

    // It joins the shared base lane only in the band right above the fork row.
    const convergeBands = layout.bands.flatMap((band, index) =>
      band.filter((edge) => edge.kind === 'converge').map(() => index),
    )
    expect(convergeBands).toEqual([2])
  })

  it('keeps the merged branch color on a merge fan-out', () => {
    const commits = [
      makeCommit('m', ['d', 'f']),
      makeCommit('d', ['a']),
      makeCommit('f', ['a']),
      makeCommit('a', []),
    ]
    const layout = computeGraphLayout(commits)
    const mergeFork = layout.bands[0].find((edge) => edge.kind === 'merge')!
    expect(mergeFork.color).toBe(laneColor(mergeFork.toLane))
    // The merge edge already descends into the branch lane: a second straight
    // edge in the same band would leave a stray cap beside the corner radius.
    expect(
      layout.bands[0].some(
        (edge) =>
          edge.kind === 'straight' &&
          edge.fromLane === mergeFork.toLane &&
          edge.toLane === mergeFork.toLane,
      ),
    ).toBe(false)
  })

  it('handles an octopus merge with three parents', () => {
    const commits = [
      makeCommit('m', ['a', 'b', 'c']),
      makeCommit('a', ['z']),
      makeCommit('b', ['z']),
      makeCommit('c', ['z']),
      makeCommit('z', []),
    ]
    const layout = computeGraphLayout(commits)
    expect(layout.maxLanes).toBeGreaterThanOrEqual(3)
  })

  it('ignores parents outside the commit set', () => {
    const commits = [makeCommit('c', ['missing'])]
    const layout = computeGraphLayout(commits)
    expect(layout.nodes).toHaveLength(1)
    expect(layout.bands[0]).toHaveLength(0)
  })

  it('extendGraphLayout matches full layout across pages', () => {
    const firstPage = [
      makeCommit('other-tip', ['other-1']),
      makeCommit('head-tip', ['base']),
    ]
    const secondPage = [
      makeCommit('other-1', ['base']),
      makeCommit('base', ['root']),
      makeCommit('root', []),
    ]
    const partial = computeGraphLayout(firstPage)
    const extended = extendGraphLayout(firstPage, secondPage, partial)
    const full = computeGraphLayout([...firstPage, ...secondPage])
    expect(extended.nodes.map((n) => n.lane)).toEqual(full.nodes.map((n) => n.lane))
    expect(extended.nodes.map((n) => `${n.sha}@${n.lane}`)).toEqual([
      'other-tip@0',
      'head-tip@1',
      'other-1@0',
      'base@0',
      'root@0',
    ])
  })

  it('extendGraphLayout matches full layout when appending older commits', () => {
    const firstPage = [
      makeCommit('m', ['d', 'f']),
      makeCommit('d', ['a']),
    ]
    const secondPage = [makeCommit('f', ['a']), makeCommit('a', [])]
    const partial = computeGraphLayout(firstPage)
    const extended = extendGraphLayout(firstPage, secondPage, partial)
    const full = computeGraphLayout([...firstPage, ...secondPage])
    expect(extended.nodes.map((n) => n.lane)).toEqual(full.nodes.map((n) => n.lane))
    expect(extended.maxLanes).toBe(full.maxLanes)
    expect(extended.bands.length).toBe(full.bands.length)
  })
})

describe('resolvePendingWipLane', () => {
  it('keeps HEAD lane when HEAD is the first commit', () => {
    expect(
      resolvePendingWipLane({
        layout: layout({
          nodes: [{ sha: 'head', row: 0, lane: 0, color: '' }],
          bands: [[]],
        }),
        headIndex: 0,
      }),
    ).toBe(0)
  })

  it('moves the pending node aside when a commit above HEAD shares its lane', () => {
    // Another branch continues HEAD's line above it; the dashed WIP edge
    // must not run through that commit.
    const pendingLane = resolvePendingWipLane({
      layout: layout({
        nodes: [
          { sha: 'fix-tip', row: 0, lane: 0, color: '' },
          { sha: 'head', row: 1, lane: 0, color: '' },
        ],
        bands: [[{ fromLane: 0, toLane: 0, kind: 'straight', color: '' }], []],
      }),
      headIndex: 1,
    })
    expect(pendingLane).toBe(1)
  })

  it('keeps HEAD lane when the rows above it use other lanes', () => {
    expect(
      resolvePendingWipLane({
        layout: layout({
          nodes: [
            { sha: 'other', row: 0, lane: 1, color: '' },
            { sha: 'head', row: 1, lane: 0, color: '' },
          ],
          bands: [[{ fromLane: 1, toLane: 1, kind: 'straight', color: '' }], []],
        }),
        headIndex: 1,
      }),
    ).toBe(0)
  })

  it('skips lanes reserved by stash boxes or worktree WIP nodes', () => {
    expect(
      resolvePendingWipLane({
        layout: layout({
          nodes: [
            { sha: 'fix-tip', row: 0, lane: 0, color: '' },
            { sha: 'head', row: 1, lane: 0, color: '' },
          ],
          bands: [[{ fromLane: 0, toLane: 0, kind: 'straight', color: '' }], []],
        }),
        headIndex: 1,
        reservedLanes: [1],
      }),
    ).toBe(2)
  })

  it('keeps HEAD lane when reserved lanes do not touch it', () => {
    expect(
      resolvePendingWipLane({
        layout: layout({
          nodes: [
            { sha: 'other', row: 0, lane: 1, color: '' },
            { sha: 'head', row: 1, lane: 0, color: '' },
          ],
          bands: [[{ fromLane: 1, toLane: 1, kind: 'straight', color: '' }], []],
        }),
        headIndex: 1,
        reservedLanes: [2],
      }),
    ).toBe(0)
  })
})

describe('resolveWorktreeWipRanks', () => {
  it('numbers worktrees sharing an anchor commit in row order', () => {
    const ranks = resolveWorktreeWipRanks([
      { worktreeId: 'wt-1', commitIndex: 2 },
      { worktreeId: 'wt-2', commitIndex: 0 },
      { worktreeId: 'wt-3', commitIndex: 2 },
    ])
    expect(ranks.get('wt-1')).toEqual({ index: 0, count: 2 })
    expect(ranks.get('wt-3')).toEqual({ index: 1, count: 2 })
    expect(ranks.get('wt-2')).toEqual({ index: 0, count: 1 })
  })
})

describe('worktreeWipEntryPoint', () => {
  it('enters the ring horizontally when alone', () => {
    expect(
      worktreeWipEntryPoint({ tipX: 10, tipY: 40, inset: 10, fromX: 30 }),
    ).toEqual({ x: 20, y: 40 })
  })

  it('spreads worktrees sharing a tip across distinct ring points', () => {
    const first = worktreeWipEntryPoint({
      tipX: 10,
      tipY: 40,
      inset: 10,
      fromX: 30,
      rank: { index: 0, count: 2 },
    })
    const second = worktreeWipEntryPoint({
      tipX: 10,
      tipY: 40,
      inset: 10,
      fromX: 50,
      rank: { index: 1, count: 2 },
    })
    expect({ x: first.x, y: first.y }).not.toEqual({ x: second.x, y: second.y })
    expect(first.y).not.toBe(second.y)
    // Both points still lie on the ring radius from the tip center.
    const radius = (point: { x: number; y: number }): number =>
      Math.hypot(point.x - 10, point.y - 40)
    expect(radius(first)).toBeCloseTo(10)
    expect(radius(second)).toBeCloseTo(10)
  })

  it('approaches from the left when the WIP lane is left of the tip', () => {
    const entry = worktreeWipEntryPoint({
      tipX: 30,
      tipY: 40,
      inset: 10,
      fromX: 10,
    })
    expect(entry).toEqual({ x: 20, y: 40 })
  })
})

describe('resolveWorktreeWipLanes', () => {
  it('uses the lane right of the branch tip when it is free', () => {
    const lanes = resolveWorktreeWipLanes({
      layout: layout({
        nodes: [
          { sha: 'tip', row: 0, lane: 0, color: '' },
          { sha: 'base', row: 1, lane: 0, color: '' },
        ],
        bands: [[{ fromLane: 0, toLane: 0, kind: 'straight', color: '' }]],
      }),
      anchors: [{ worktreeId: 'wt-1', commitIndex: 0 }],
    })
    expect(lanes.get('wt-1')).toBe(1)
  })

  it('skips a lane occupied by the band above the tip commit', () => {
    const lanes = resolveWorktreeWipLanes({
      layout: layout({
        nodes: [
          { sha: 'other', row: 0, lane: 1, color: '' },
          { sha: 'tip', row: 1, lane: 0, color: '' },
        ],
        bands: [
          [
            { fromLane: 0, toLane: 0, kind: 'straight', color: '' },
            { fromLane: 1, toLane: 0, kind: 'converge', color: '' },
          ],
        ],
      }),
      anchors: [{ worktreeId: 'wt-1', commitIndex: 1 }],
    })
    expect(lanes.get('wt-1')).toBe(2)
  })

  it('gives each worktree its own lane, even on the same tip', () => {
    const lanes = resolveWorktreeWipLanes({
      layout: layout({
        nodes: [{ sha: 'tip', row: 0, lane: 0, color: '' }],
        bands: [[]],
      }),
      anchors: [
        { worktreeId: 'wt-1', commitIndex: 0 },
        { worktreeId: 'wt-2', commitIndex: 0 },
      ],
    })
    expect(lanes.get('wt-1')).toBe(1)
    expect(lanes.get('wt-2')).toBe(2)
  })

  it('skips lanes reserved by another graph extra', () => {
    const lanes = resolveWorktreeWipLanes({
      layout: layout({
        nodes: [{ sha: 'tip', row: 0, lane: 0, color: '' }],
        bands: [[]],
      }),
      anchors: [{ worktreeId: 'wt-1', commitIndex: 0 }],
      reservedLanes: [1],
    })
    expect(lanes.get('wt-1')).toBe(2)
  })
})
