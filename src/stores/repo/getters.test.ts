import { describe, expect, it } from 'vitest'
import { branchColor, laneColor } from '@/lib/utils'
import type { GraphLayout } from '@/lib/graph/computeGraphLayout'
import type { Branch, Commit } from '@/types/git'
import { repositoryGetters } from './getters'
import type { RepositoryState } from './types'

function commit(sha: string, parent: string | null): Commit {
  const author = { name: 'Ada', email: 'ada@example.com', avatarUrl: '', initials: 'A', color: '#000' }
  return {
    sha,
    shortSha: sha,
    parents: parent ? [parent] : [],
    subject: sha,
    author,
    committer: author,
    date: new Date(0),
    refs: [],
    isMerge: false,
  }
}

function branch(id: string, name: string, tipSha: string): Branch {
  return {
    id,
    name,
    kind: 'local',
    group: '',
    tipSha,
    ahead: 0,
    behind: 0,
    isCurrent: false,
    isFavorite: false,
    lastActivity: new Date(0),
  }
}

function layoutOf(entries: [sha: string, lane: number][]): GraphLayout {
  return {
    nodes: entries.map(([sha, lane], row) => ({ sha, row, lane, color: laneColor(lane) })),
    bands: entries.map(() => []),
    maxLanes: Math.max(...entries.map(([, lane]) => lane + 1)),
  }
}

describe('branchColors', () => {
  it('uses the lane color the graph actually draws for the branch tip', () => {
    const commits = [commit('c0', 'c1'), commit('c1', null)]
    const fullLayout = layoutOf([
      ['c0', 0],
      ['c1', 0],
    ])
    // A stash lane was inserted, shifting c0 to lane 1 in the drawn graph.
    const displayLayout = layoutOf([
      ['c0', 1],
      ['c1', 1],
    ])
    const state = {
      commits,
      branches: [
        branch('local:feature', 'feature', 'c0'),
        branch('local:main', 'main', 'c1'),
      ],
      stashes: [],
      layout: fullLayout,
    } as unknown as RepositoryState

    const colors = repositoryGetters.branchColors.call(
      {
        graphView: { commits, layout: fullLayout, headIndex: 0 },
        graphDisplayLayout: { layout: displayLayout, lanes: [] },
      },
      state,
    )

    expect(colors.get('local:feature')).toBe(laneColor(1))
    expect(colors.get('local:main')).toBe(laneColor(1))
  })

  it('falls back to the unfiltered lane, then to the name color', () => {
    const commits = [commit('c0', null)]
    const fullLayout = layoutOf([['c0', 3]])
    const state = {
      commits,
      branches: [
        branch('local:filteredOut', 'filtered-out', 'c0'),
        branch('local:notLoaded', 'not-loaded', 'gone'),
      ],
      stashes: [],
      layout: fullLayout,
    } as unknown as RepositoryState

    const colors = repositoryGetters.branchColors.call(
      {
        // The filtered view does not contain the branch tip.
        graphView: { commits: [], layout: layoutOf([]), headIndex: -1 },
        graphDisplayLayout: { layout: layoutOf([]), lanes: [] },
      },
      state,
    )

    expect(colors.get('local:filteredOut')).toBe(laneColor(3))
    expect(colors.get('local:notLoaded')).toBe(branchColor('not-loaded'))
  })
})
