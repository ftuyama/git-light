import { describe, expect, it } from 'vitest'
import type { Branch, Commit } from '@/types/git'
import { buildGraphView, type GraphViewFilters, type GraphView } from './graphView'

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

/** `[sha, parent, author, extraParents]` tuples, in the order the graph receives them. */
type HistoryEntry = [sha: string, parent: string | null, author: string, extraParents?: string[]]

function history(...entries: HistoryEntry[]): Commit[] {
  return entries.map(([sha, parent, author, extraParents]) => commit(sha, parent, author, extraParents))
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
  }
}

const NO_FILTERS: GraphViewFilters = {
  onlyMyWork: false,
  myAuthorKey: null,
  hiddenAuthorKeys: [],
  hiddenBranchIds: [],
  hiddenTagNames: [],
  hiddenRemoteNames: [],
  soloRefs: [],
}

const ONLY_MINE: GraphViewFilters = {
  onlyMyWork: true,
  myAuthorKey: 'me@example.com',
  hiddenAuthorKeys: [],
  hiddenBranchIds: [],
  hiddenTagNames: [],
  hiddenRemoteNames: [],
  soloRefs: [],
}

function graphOf(
  commits: Commit[],
  branches: Branch[],
  headSha: string,
  filters: GraphViewFilters = ONLY_MINE,
): GraphView {
  return buildGraphView(commits, branches, [], headSha, filters)
}

function shas(view: GraphView): string[] {
  return view.commits.map((entry) => entry.sha)
}

function parentsOf(view: GraphView, sha: string): string[] | undefined {
  return view.commits.find((entry) => entry.sha === sha)?.parents
}

describe('buildGraphView', () => {
  it('hides commits from hidden authors', () => {
    const view = graphOf(
      history(
        ['f1', 'c2', 'Other'],
        ['u1', null, 'Other'],
        ['c2', 'c1', 'Other'],
        ['c1', null, 'Me'],
      ),
      [branch('main', 'c2', true), branch('feature', 'f1'), branch('unrelated', 'u1')],
      'c2',
      { ...NO_FILTERS, hiddenAuthorKeys: ['other@example.com'] },
    )

    expect(shas(view)).toEqual(['c1'])
    expect(view.layout.nodes).toHaveLength(1)
    expect(view.headIndex).toBe(-1)
  })

  it('keeps my commits and the local branch tips around them', () => {
    const view = graphOf(
      history(
        ['f1', 'c2', 'Me'],
        ['c2', 'c1', 'Other'],
        ['c1', null, 'Me'],
        ['u1', null, 'Other'],
      ),
      [branch('main', 'c2', true), branch('feature', 'f1'), branch('unrelated', 'u1')],
      'c2',
    )

    expect(shas(view)).toEqual(['f1', 'c2', 'c1', 'u1'])
  })

  it('connects my commits across hidden authors by rewriting parents', () => {
    const view = graphOf(
      history(
        ['f3', 'f2', 'Other'],
        ['f2', 'f1', 'Other'],
        ['f1', 'c1', 'Me'],
        ['c1', null, 'Other'],
        ['u1', null, 'Other'],
      ),
      [branch('main', 'c1', true), branch('feature', 'f3'), branch('unrelated', 'u1')],
      'c1',
    )

    expect(shas(view)).toEqual(['f3', 'f1', 'c1', 'u1'])
    expect(parentsOf(view, 'f3')).toEqual(['f1'])
  })

  it('keeps the main/qa first-parent line running below the fork', () => {
    const view = graphOf(
      history(
        ['m2', 'm1', 'Me'],
        ['mainTip', 'mainBase', 'Other'],
        ['qaTip', 'base', 'Other', ['qaExtra']],
        ['m1', 'base', 'Me'],
        ['mainBase', 'base', 'Other'],
        ['qaExtra', 'base', 'Other'],
        ['base', null, 'Other'],
      ),
      [
        branch('main', 'mainTip', true),
        branch('qa', 'qaTip', false, 'remote'),
        branch('feature', 'm2'),
      ],
      'mainTip',
    )

    expect(shas(view)).toEqual(['m2', 'mainTip', 'qaTip', 'm1', 'mainBase', 'base'])
    // Main keeps its own line below the fork instead of ending there.
    expect(parentsOf(view, 'mainTip')).toEqual(['mainBase'])
    expect(parentsOf(view, 'mainBase')).toEqual(['base'])
    // My branch joins main at the fork, not at the tip.
    expect(parentsOf(view, 'm1')).toEqual(['base'])
    expect(parentsOf(view, 'qaTip')).toEqual(['base'])
  })

  it('keeps my own merge side branch but hides other authors merges', () => {
    const view = graphOf(
      history(
        ['otherMerge', 'mainBase', 'Other', ['otherBranchTip']],
        ['myMerge', 'mainBase', 'Me', ['featureTip']],
        ['otherBranchTip', 'base', 'Other'],
        ['featureTip', 'base', 'Me'],
        ['mainBase', 'base', 'Other'],
        ['base', null, 'Other'],
      ),
      [branch('main', 'otherMerge', true)],
      'otherMerge',
    )

    expect(shas(view)).not.toContain('otherBranchTip')
    expect(parentsOf(view, 'otherMerge')).toEqual(['mainBase'])
    expect(parentsOf(view, 'myMerge')).toContain('featureTip')
  })

  it('drops remote branches that only share an old mainline commit of mine', () => {
    const view = graphOf(
      history(
        ['c2', 'c1', 'Other'],
        ['g1', 'c1', 'Other'],
        ['c1', null, 'Me'],
      ),
      [branch('main', 'c2', true), branch('origin/stale', 'g1', false, 'remote')],
      'c2',
    )

    expect(shas(view)).not.toContain('g1')
  })

  it('never hides the current branch even without a commit of mine', () => {
    const view = graphOf(history(['solo', null, 'Other']), [branch('main', 'solo', true)], 'solo')

    expect(shas(view)).toEqual(['solo'])
  })

  it('hides commits exclusive to a hidden branch', () => {
    const view = graphOf(
      history(
        ['g1', 'c1', 'Other'],
        ['c2', 'c1', 'Other'],
        ['c1', null, 'Other'],
      ),
      [branch('main', 'c2', true), branch('feature', 'g1')],
      'c2',
      { ...NO_FILTERS, hiddenBranchIds: ['feature'] },
    )

    expect(shas(view)).toEqual(['c2', 'c1'])
  })

  it('keeps shared commits but strips the hidden branch ref', () => {
    const tip = commit('f1', null, 'Other')
    tip.refs = [{ type: 'localBranch', name: 'refs/heads/feature', label: 'feature' }]

    const view = graphOf(
      [commit('m1', 'f1', 'Other'), tip],
      [branch('main', 'm1', true), branch('feature', 'f1')],
      'm1',
      { ...NO_FILTERS, hiddenBranchIds: ['feature'] },
    )

    expect(shas(view)).toEqual(['m1', 'f1'])
    expect(view.commits.find((entry) => entry.sha === 'f1')?.refs).toEqual([])
  })

  it('hides every branch of a hidden remote', () => {
    const remoteTip = commit('r1', 'c1', 'Other')
    remoteTip.refs = [
      { type: 'remoteBranch', name: 'refs/remotes/origin/feature', label: 'origin/feature' },
    ]
    const remoteBranch = {
      ...branch('feature', 'r1', false, 'remote'),
      id: 'remote:origin/feature',
      remote: 'origin',
    }
    const view = graphOf(
      [commit('c2', 'c1', 'Other'), remoteTip, commit('c1', null, 'Other')],
      [branch('main', 'c2', true), remoteBranch],
      'c2',
      { ...NO_FILTERS, hiddenRemoteNames: ['origin'] },
    )

    expect(shas(view)).toEqual(['c2', 'c1'])
    expect(view.commits.find((entry) => entry.sha === 'c1')?.refs).toEqual([])
  })

  it('hides a tag label without hiding its commit', () => {
    const tagged = commit('c1', null, 'Other')
    tagged.refs = [{ type: 'tag', name: 'refs/tags/v1', label: 'v1' }]
    const view = graphOf(
      [commit('c2', 'c1', 'Other'), tagged],
      [branch('main', 'c2', true)],
      'c2',
      { ...NO_FILTERS, hiddenTagNames: ['v1'] },
    )

    expect(shas(view)).toEqual(['c2', 'c1'])
    expect(view.commits.find((entry) => entry.sha === 'c1')?.refs).toEqual([])
  })

  it('solo keeps the selected branch history and its ref only', () => {
    const view = graphOf(
      history(
        ['m2', 'c1', 'Other'],
        ['m1', 'c1', 'Other'],
        ['f2', 'f1', 'Other'],
        ['f1', 'c1', 'Other'],
        ['c1', null, 'Other'],
      ),
      [branch('main', 'm2', true), branch('feature', 'f2')],
      '',
      { ...NO_FILTERS, soloRefs: ['branch:feature'] },
    )

    expect(shas(view)).toEqual(['f2', 'f1', 'c1'])
  })
})
