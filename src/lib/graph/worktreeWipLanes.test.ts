import { describe, expect, it } from 'vitest'
import { resolveWorktreeWipLanes } from './worktreeWipLanes'
import type { GraphLayout } from './computeGraphLayout'

function layout(partial: Partial<GraphLayout>): GraphLayout {
  return {
    nodes: partial.nodes ?? [],
    bands: partial.bands ?? [],
    maxLanes: partial.maxLanes ?? 1,
  }
}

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
