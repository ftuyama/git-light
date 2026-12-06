import { describe, expect, it } from 'vitest'
import type { Branch, Commit } from '@/types/git'
import { buildGraphView } from './graphView'

function commit(sha: string, parent: string | null, name: string, extraParents: string[] = []): Commit {
  const author = {
    name,
    email: `${name.toLowerCase()}@example.com`,
    avatarUrl: '',
    initials: name.slice(0, 1),
    color: '#000',
  }
  return {
    sha,
    shortSha: sha,
    parents: [...(parent ? [parent] : []), ...extraParents],
    subject: sha,
    author,
    committer: author,
    date: new Date(0),
    refs: [],
    isMerge: parent != null && extraParents.length > 0,
  }
}

function branch(
  name: string,
  tipSha: string,
  isCurrent = false,
  kind: 'local' | 'remote' = 'local',
): Branch {
  return {
    id: name,
    name,
    kind,
    group: '',
    tipSha,
    ahead: 0,
    behind: 0,
    isCurrent,
    isFavorite: false,
    lastActivity: new Date(0),
    laneColorIndex: 0,
  }
}

function onlyMine() {
  return {
    onlyMyWork: true,
    myAuthorKey: 'me@example.com',
    hiddenAuthorKeys: [],
    hiddenBranchIds: [],
  }
}

describe('buildGraphView', () => {
  it('hides commits from hidden authors', () => {
    const commits = [
      commit('f1', 'c2', 'Other'),
      commit('u1', null, 'Other'),
      commit('c2', 'c1', 'Other'),
      commit('c1', null, 'Me'),
    ]
    const branches = [branch('main', 'c2', true), branch('feature', 'f1'), branch('unrelated', 'u1')]

    const view = buildGraphView(commits, branches, 'c2', {
      onlyMyWork: false,
      myAuthorKey: null,
      hiddenAuthorKeys: ['other@example.com'],
      hiddenBranchIds: [],
    })

    expect(view.commits.map((entry) => entry.sha)).toEqual(['c1'])
    expect(view.layout.nodes).toHaveLength(1)
    expect(view.headIndex).toBe(-1)
  })

  it('keeps my commits and the local branch tips around them', () => {
    const history = [
      commit('f1', 'c2', 'Me'),
      commit('c2', 'c1', 'Other'),
      commit('c1', null, 'Me'),
      commit('u1', null, 'Other'),
    ]

    const view = buildGraphView(
      history,
      [branch('main', 'c2', true), branch('feature', 'f1'), branch('unrelated', 'u1')],
      'c2',
      onlyMine(),
    )

    expect(view.commits.map((entry) => entry.sha)).toEqual(['f1', 'c2', 'c1', 'u1'])
  })

  it('connects my commits across hidden authors by rewriting parents', () => {
    const history = [
      commit('f3', 'f2', 'Other'),
      commit('f2', 'f1', 'Other'),
      commit('f1', 'c1', 'Me'),
      commit('c1', null, 'Other'),
      commit('u1', null, 'Other'),
    ]

    const view = buildGraphView(
      history,
      [branch('main', 'c1', true), branch('feature', 'f3'), branch('unrelated', 'u1')],
      'c1',
      onlyMine(),
    )

    expect(view.commits.map((entry) => entry.sha)).toEqual(['f3', 'f1', 'c1', 'u1'])
    expect(view.commits.find((entry) => entry.sha === 'f3')?.parents).toEqual(['f1'])
  })

  it('keeps the main/qa first-parent line running below the fork', () => {
    const history = [
      commit('m2', 'm1', 'Me'),
      commit('mainTip', 'mainBase', 'Other'),
      commit('qaTip', 'base', 'Other', ['qaExtra']),
      commit('m1', 'base', 'Me'),
      commit('mainBase', 'base', 'Other'),
      commit('qaExtra', 'base', 'Other'),
      commit('base', null, 'Other'),
    ]

    const view = buildGraphView(
      history,
      [
        branch('main', 'mainTip', true),
        branch('qa', 'qaTip', false, 'remote'),
        branch('feature', 'm2'),
      ],
      'mainTip',
      onlyMine(),
    )

    expect(view.commits.map((entry) => entry.sha)).toEqual([
      'm2',
      'mainTip',
      'qaTip',
      'm1',
      'mainBase',
      'base',
    ])
    // Main keeps its own line below the fork instead of ending there.
    expect(view.commits.find((entry) => entry.sha === 'mainTip')?.parents).toEqual(['mainBase'])
    expect(view.commits.find((entry) => entry.sha === 'mainBase')?.parents).toEqual(['base'])
    // My branch joins main at the fork, not at the tip.
    expect(view.commits.find((entry) => entry.sha === 'm1')?.parents).toEqual(['base'])
    expect(view.commits.find((entry) => entry.sha === 'qaTip')?.parents).toEqual(['base'])
  })

  it('keeps my own merge side branch but hides other authors merges', () => {
    const history = [
      commit('otherMerge', 'mainBase', 'Other', ['otherBranchTip']),
      commit('myMerge', 'mainBase', 'Me', ['featureTip']),
      commit('otherBranchTip', 'base', 'Other'),
      commit('featureTip', 'base', 'Me'),
      commit('mainBase', 'base', 'Other'),
      commit('base', null, 'Other'),
    ]

    const view = buildGraphView(
      history,
      [branch('main', 'otherMerge', true)],
      'otherMerge',
      onlyMine(),
    )

    expect(view.commits.map((entry) => entry.sha)).not.toContain('otherBranchTip')
    expect(view.commits.find((entry) => entry.sha === 'otherMerge')?.parents).toEqual(['mainBase'])
    expect(view.commits.find((entry) => entry.sha === 'myMerge')?.parents).toContain('featureTip')
  })

  it('drops remote branches that only share an old mainline commit of mine', () => {
    const history = [
      commit('c2', 'c1', 'Other'),
      commit('g1', 'c1', 'Other'),
      commit('c1', null, 'Me'),
    ]

    const view = buildGraphView(
      history,
      [branch('main', 'c2', true), branch('origin/stale', 'g1', false, 'remote')],
      'c2',
      onlyMine(),
    )

    expect(view.commits.map((entry) => entry.sha)).not.toContain('g1')
  })

  it('never hides the current branch even without a commit of mine', () => {
    const history = [commit('solo', null, 'Other')]

    const view = buildGraphView(history, [branch('main', 'solo', true)], 'solo', onlyMine())

    expect(view.commits.map((entry) => entry.sha)).toEqual(['solo'])
  })

  it('hides commits exclusive to a hidden branch', () => {
    const history = [
      commit('g1', 'c1', 'Other'),
      commit('c2', 'c1', 'Other'),
      commit('c1', null, 'Other'),
    ]

    const view = buildGraphView(
      history,
      [branch('main', 'c2', true), branch('feature', 'g1')],
      'c2',
      {
        onlyMyWork: false,
        myAuthorKey: null,
        hiddenAuthorKeys: [],
        hiddenBranchIds: ['feature'],
      },
    )

    expect(view.commits.map((entry) => entry.sha)).toEqual(['c2', 'c1'])
  })

  it('keeps shared commits but strips the hidden branch ref', () => {
    const tip = commit('f1', null, 'Other')
    tip.refs = [{ type: 'localBranch', name: 'refs/heads/feature', label: 'feature' }]
    const history = [commit('m1', 'f1', 'Other'), tip]

    const view = buildGraphView(
      history,
      [branch('main', 'm1', true), branch('feature', 'f1')],
      'm1',
      {
        onlyMyWork: false,
        myAuthorKey: null,
        hiddenAuthorKeys: [],
        hiddenBranchIds: ['feature'],
      },
    )

    expect(view.commits.map((entry) => entry.sha)).toEqual(['m1', 'f1'])
    expect(view.commits.find((entry) => entry.sha === 'f1')?.refs).toEqual([])
  })
})
