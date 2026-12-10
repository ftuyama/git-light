import { describe, expect, it } from 'vitest'
import { normalizeCompareRange } from './compareRange'
import { buildTimeMarkers } from './timeMarkers'
import { headCommitIndex } from './pendingGraphRow'
import type { Commit } from '@/types/git'

function commit(sha: string, index: number): Commit {
  return {
    sha,
    shortSha: sha.slice(0, 7),
    parents: [],
    subject: `commit ${index}`,
    author: {
      name: 'A',
      email: 'a@example.com',
      avatarUrl: '',
      initials: 'A',
      color: '#fff',
    },
    committer: {
      name: 'A',
      email: 'a@example.com',
      avatarUrl: '',
      initials: 'A',
      color: '#fff',
    },
    date: new Date(),
    refs: [],
    isMerge: false,
  }
}

describe('normalizeCompareRange', () => {
  const commits = [commit('newest', 0), commit('middle', 1), commit('oldest', 2)]

  it('orders older commit as fromSha when graph is newest-first', () => {
    const range = normalizeCompareRange('newest', 'oldest', commits)
    expect(range.fromSha).toBe('oldest')
    expect(range.toSha).toBe('newest')
  })

  it('orders correctly regardless of click order', () => {
    const range = normalizeCompareRange('oldest', 'newest', commits)
    expect(range.fromSha).toBe('oldest')
    expect(range.toSha).toBe('newest')
  })
})

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const NOW = new Date('2026-06-15T12:00:00.000Z')

function commitAges(agesMs: number[]): { date: Date }[] {
  return agesMs.map((age) => ({ date: new Date(NOW.getTime() - age) }))
}

describe('buildTimeMarkers', () => {
  it('places a divider above the first commit older than each threshold', () => {
    const commits = commitAges([10 * 60 * 1000, 3 * HOUR, 20 * HOUR, 10 * DAY])

    expect(buildTimeMarkers(commits, NOW)).toEqual([
      { key: 'graph.timeMarkers.hour1', labelKey: 'graph.timeMarkers.hour1', commitIndex: 1 },
      { key: 'graph.timeMarkers.hours6', labelKey: 'graph.timeMarkers.hours6', commitIndex: 2 },
      { key: 'graph.timeMarkers.day1', labelKey: 'graph.timeMarkers.day1', commitIndex: 3 },
    ])
  })

  it('drops dividers that land on the top of the list', () => {
    const commits = commitAges([2 * HOUR, 3 * HOUR])

    expect(buildTimeMarkers(commits, NOW)).toEqual([])
  })

  it('keeps only the tightest divider when several thresholds share a commit', () => {
    const commits = commitAges([10 * 60 * 1000, 40 * DAY])

    const markers = buildTimeMarkers(commits, NOW)
    expect(markers).toHaveLength(1)
    expect(markers[0].labelKey).toBe('graph.timeMarkers.hour1')
    expect(markers[0].commitIndex).toBe(1)
  })

  it('accepts a timestamp for now', () => {
    const commits = commitAges([2 * DAY])

    expect(buildTimeMarkers(commits, NOW.getTime())).toEqual([])
  })
})

describe('headCommitIndex', () => {
  const headCommits = [
    { sha: 'c', refs: [{ isHead: true }] },
    { sha: 'b', refs: [] },
    { sha: 'a', refs: [] },
  ]

  it('finds HEAD by sha, falling back to the isHead ref', () => {
    expect(headCommitIndex(headCommits, 'c')).toBe(0)
    expect(headCommitIndex(headCommits)).toBe(0)
    expect(headCommitIndex(headCommits, 'missing')).toBe(0)
  })
})
