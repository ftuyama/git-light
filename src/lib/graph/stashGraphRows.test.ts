import { describe, expect, it } from 'vitest'
import {
  buildGraphRows,
  commitVirtualIndexByCommit,
  stashVirtualIndexByStash,
} from './stashGraphRows'

const commits = [{ sha: 'c' }, { sha: 'b' }, { sha: 'a' }]

describe('buildGraphRows', () => {
  it('matches legacy pending-only ordering', () => {
    expect(buildGraphRows(commits, true, [])).toEqual([
      { kind: 'pending' },
      { kind: 'commit', commitIndex: 0 },
      { kind: 'commit', commitIndex: 1 },
      { kind: 'commit', commitIndex: 2 },
    ])
    expect(buildGraphRows(commits, false, [])).toEqual([
      { kind: 'commit', commitIndex: 0 },
      { kind: 'commit', commitIndex: 1 },
      { kind: 'commit', commitIndex: 2 },
    ])
  })

  it('inserts a stash immediately above its base commit', () => {
    const rows = buildGraphRows(commits, true, [{ baseSha: 'a' }])
    expect(rows).toEqual([
      { kind: 'pending' },
      { kind: 'commit', commitIndex: 0 },
      { kind: 'commit', commitIndex: 1 },
      { kind: 'stash', stashIndex: 0 },
      { kind: 'commit', commitIndex: 2 },
    ])
    const byCommit = commitVirtualIndexByCommit(rows)
    expect(byCommit.get(2)).toBe(4)
    expect(stashVirtualIndexByStash(rows).get(0)).toBe(3)
  })

  it('anchors the pending row directly above HEAD when HEAD is not the newest commit', () => {
    const rows = buildGraphRows(commits, true, [{ baseSha: 'a' }], [], 2)
    expect(rows).toEqual([
      { kind: 'commit', commitIndex: 0 },
      { kind: 'commit', commitIndex: 1 },
      { kind: 'pending' },
      { kind: 'stash', stashIndex: 0 },
      { kind: 'commit', commitIndex: 2 },
    ])
  })

  it('falls back to the top when the base commit is not loaded', () => {
    expect(buildGraphRows(commits, true, [{ baseSha: 'missing' }])).toEqual([
      { kind: 'pending' },
      { kind: 'stash', stashIndex: 0 },
      { kind: 'commit', commitIndex: 0 },
      { kind: 'commit', commitIndex: 1 },
      { kind: 'commit', commitIndex: 2 },
    ])
    expect(buildGraphRows(commits, false, [{ baseSha: null }])[0]).toEqual({
      kind: 'stash',
      stashIndex: 0,
    })
  })

  it('keeps stash index order for stashes sharing a base', () => {
    const rows = buildGraphRows(commits, false, [
      { baseSha: 'b' },
      { baseSha: 'b' },
    ])
    expect(rows).toEqual([
      { kind: 'commit', commitIndex: 0 },
      { kind: 'stash', stashIndex: 0 },
      { kind: 'stash', stashIndex: 1 },
      { kind: 'commit', commitIndex: 1 },
      { kind: 'commit', commitIndex: 2 },
    ])
  })

  it('anchors a dirty worktree WIP row directly above its tip commit', () => {
    const rows = buildGraphRows(commits, true, [{ baseSha: 'b' }], [
      { worktreeId: 'wt:feature', commitIndex: 1 },
    ])
    expect(rows).toEqual([
      { kind: 'pending' },
      { kind: 'commit', commitIndex: 0 },
      { kind: 'stash', stashIndex: 0 },
      { kind: 'worktree', worktreeId: 'wt:feature', commitIndex: 1 },
      { kind: 'commit', commitIndex: 1 },
      { kind: 'commit', commitIndex: 2 },
    ])
  })

  it('drops worktree rows whose tip is outside the loaded commits', () => {
    expect(
      buildGraphRows(commits, false, [], [
        { worktreeId: 'wt:gone', commitIndex: -1 },
        { worktreeId: 'wt:far', commitIndex: 99 },
      ]),
    ).toEqual([
      { kind: 'commit', commitIndex: 0 },
      { kind: 'commit', commitIndex: 1 },
      { kind: 'commit', commitIndex: 2 },
    ])
  })
})
