import { describe, expect, it } from 'vitest'
import { buildCommitIndex } from './commitIndex'
import { computeGraphLayout, type GraphLayout } from './computeGraphLayout'
import { buildGraphRows } from './stashGraphRows'
import { placeStashes } from './stashLanes'
import type { Commit, Ref } from '@/types/git'

/**
 * End-to-end swimlane simulation.
 *
 * Mirrors the renderer pipeline: `computeGraphLayout` -> `placeStashes`, plus
 * the WIP/lane-shared inputs the store getter feeds it. Returns the lane of every commit/stash and an
 * ASCII diagram, so graph rules can be asserted (and regressions debugged)
 * without a browser.
 */
interface SimCommit {
  sha: string
  parents: string[]
  refs?: Ref[]
}

interface SimInput {
  commits: SimCommit[]
  head: string
  stashes?: { base: string | null }[]
  /** Current worktree has uncommitted changes. */
  pending?: boolean
  /** Branch tips that already show a WIP row (dirty linked worktrees). */
  dirtyWorktreeTips?: string[]
}

function makeCommit(spec: SimCommit): Commit {
  return {
    sha: spec.sha,
    shortSha: spec.sha.slice(0, 7),
    parents: spec.parents,
    subject: spec.sha,
    author: {
      name: 'Test',
      email: 't@e.st',
      avatarUrl: '',
      initials: 'TT',
      color: '#fff',
    },
    committer: {
      name: 'Test',
      email: 't@e.st',
      avatarUrl: '',
      initials: 'TT',
      color: '#fff',
    },
    date: new Date(0),
    refs: spec.refs ?? [],
    isMerge: spec.parents.length > 1,
  }
}

function localBranch(label: string, isHead = false): Ref {
  return { type: 'localBranch', name: `refs/heads/${label}`, label, isHead }
}

function remoteBranch(label: string): Ref {
  return { type: 'remoteBranch', name: `refs/remotes/origin/${label}`, label }
}

function simulate(input: SimInput) {
  const commits = input.commits.map(makeCommit)
  const headIndex = commits.findIndex((commit) => commit.sha === input.head)
  const layout = computeGraphLayout(commits)
  const indexBySha = buildCommitIndex(commits)

  const wipCommits = new Set<number>()
  if (input.pending && headIndex >= 0) wipCommits.add(headIndex)
  for (const sha of input.dirtyWorktreeTips ?? []) {
    const index = indexBySha.get(sha)
    if (index != null) wipCommits.add(index)
  }

  const stashes = input.stashes ?? []
  const plan = placeStashes({
    layout,
    commits,
    stashes: stashes.map((stash) => ({ baseSha: stash.base })),
    indexBySha,
    headIndex,
    wipCommits,
  })

  return {
    input,
    layout,
    stashLanes: plan.lanes,
    headIndex,
    commitLane: (sha: string): number | undefined => {
      const index = indexBySha.get(sha)
      return index == null ? undefined : plan.layout.nodes[index]?.lane
    },
    render: (): string => render(input, plan.layout, plan.lanes, headIndex),
  }
}

function render(
  input: SimInput,
  layout: GraphLayout,
  stashLanes: number[],
  headIndex: number,
): string {
  const width = Math.max(layout.maxLanes, ...stashLanes.map((lane) => lane + 1), 1)
  const rows = buildGraphRows(
    input.commits,
    input.pending ?? false,
    (input.stashes ?? []).map((stash) => ({ baseSha: stash.base })),
  )
  const lines = [['lane:', ...Array.from({ length: width }, (_, i) => String(i))].join(' ')]
  for (const row of rows) {
    const cells = Array.from({ length: width }, () => '.')
    let label = ''
    if (row.kind === 'pending') {
      cells[layout.nodes[headIndex]?.lane ?? 0] = 'W'
      label = 'WIP'
    } else if (row.kind === 'stash') {
      cells[stashLanes[row.stashIndex] ?? 0] = 'S'
      label = `stash@{${row.stashIndex}}`
    } else if (row.kind === 'commit') {
      cells[layout.nodes[row.commitIndex]?.lane ?? 0] = 'C'
      label = input.commits[row.commitIndex].sha
    }
    lines.push(`${cells.join(' ')}  ${label}`)
  }
  return lines.join('\n')
}

/** Basic repo: HEAD on top, one ancestor. */
function linearHead(): SimInput {
  return {
    commits: [
      { sha: 'head', parents: ['base'], refs: [localBranch('main', true)] },
      { sha: 'base', parents: [] },
    ],
    head: 'head',
  }
}

/**
 * Shared history + a branch that merged it, plus the current branch on a
 * separate line. Mirrors the reports where `fix/notifier` sat on the same lane
 * as the stash's branch.
 */
function sharedBranchLine(): SimInput {
  return {
    commits: [
      { sha: 'current', parents: ['root'], refs: [localBranch('ENG-67841/dev', true)] },
      { sha: 'qa-tip', parents: ['root'], refs: [remoteBranch('qa')] },
      { sha: 'fix-tip', parents: ['eng-tip'], refs: [localBranch('fix/notifier')] },
      { sha: 'eng-tip', parents: ['root'], refs: [localBranch('ENG-67840/fabric')] },
      { sha: 'root', parents: [] },
    ],
    head: 'current',
  }
}

describe('swimlane simulation', () => {
  it('shares the branch lane for one stash and inserts lanes for extras', () => {
    const shared = simulate({ ...linearHead(), stashes: [{ base: 'head' }] })
    expect(shared.stashLanes).toEqual([0])
    expect(shared.commitLane('head')).toBe(0)
    expect(shared.render()).toContain('S  stash@{0}')

    const extras = simulate({
      ...linearHead(),
      stashes: [{ base: 'head' }, { base: 'head' }, { base: 'head' }],
    })
    expect(extras.stashLanes).toEqual([0, 1, 2])
    // Distinct lanes mean distinct colours.
    expect(new Set(extras.stashLanes.map((lane) => lane % 8)).size).toBe(3)
  })

  it('never shares the lane that owns the WIP row', () => {
    const sim = simulate({
      ...linearHead(),
      stashes: [{ base: 'head' }, { base: 'head' }],
      pending: true,
    })

    // WIP lane 0, stashes lane 1 and 2.
    expect(sim.stashLanes).toEqual([1, 2])
    expect(sim.render()).toContain('W . .  WIP')
  })

  it('keeps a branch ahead of HEAD on the same line', () => {
    const sim = simulate({
      commits: [
        { sha: 'fix-tip', parents: ['head'], refs: [localBranch('fix/notifier')] },
        { sha: 'head', parents: ['base'], refs: [localBranch('main', true)] },
        { sha: 'base', parents: [] },
      ],
      head: 'head',
      stashes: [{ base: 'head' }],
    })

    expect(sim.commitLane('head')).toBe(0)
    // `fix-tip` continues the same line instead of forking off it.
    expect(sim.commitLane('fix-tip')).toBe(0)
    expect(sim.layout.maxLanes).toBe(1)
    // HEAD has no WIP, but `fix-tip` continues its lane, so the stash gets
    // its own lane instead of sitting in the middle of the line.
    expect(sim.stashLanes).toEqual([1])
  })

  it('keeps a same-named remote branch ahead of HEAD in the current lane', () => {
    // Regression for the `main` + `origin/main` graph: after a fetch, the
    // remote tip sits above the checked-out branch on the same line.
    const sim = simulate({
      commits: [
        { sha: 'origin-tip', parents: ['main-1'], refs: [remoteBranch('main')] },
        { sha: 'main-1', parents: ['main-0'] },
        { sha: 'main-0', parents: [], refs: [localBranch('main', true)] },
      ],
      head: 'main-0',
    })

    expect(sim.commitLane('origin-tip')).toBe(0)
    expect(sim.commitLane('main-0')).toBe(0)
    expect(sim.layout.maxLanes).toBe(1)
  })

  it('keeps a same-named remote ahead of HEAD on one lane with a WIP row', () => {
    // Lanes never depend on HEAD: the uncommitted row lands in the line, it
    // does not split the remote branch off.
    const sim = simulate({
      commits: [
        { sha: 'origin-tip', parents: ['main-1'], refs: [remoteBranch('main')] },
        { sha: 'main-1', parents: ['main-0'] },
        { sha: 'main-0', parents: [], refs: [localBranch('main', true)] },
      ],
      head: 'main-0',
      pending: true,
    })

    expect(sim.commitLane('origin-tip')).toBe(0)
    expect(sim.commitLane('main-0')).toBe(0)
    expect(sim.layout.maxLanes).toBe(1)
  })

  it('does not fork a remote-tracking branch that is just behind the current branch', () => {
    // Regression for the git-light `main` graph: origin/main points at an
    // ancestor of main and must stay on main's lane.
    const sim = simulate({
      commits: [
        { sha: 'main-2', parents: ['main-1'], refs: [localBranch('main', true)] },
        { sha: 'main-1', parents: ['main-0'], refs: [remoteBranch('main')] },
        { sha: 'main-0', parents: [] },
      ],
      head: 'main-2',
    })

    expect(sim.commitLane('main-1')).toBe(0)
    expect(sim.layout.maxLanes).toBe(1)
    expect(sim.render().split('\n')[0]).toBe('lane: 0')
  })

  it('keeps a stash off a lane when its base is not the branch tip', () => {
    // Regression: a stash on ENG-67840, which has `fix/notifier` built on top
    // of it, must not sit in the middle of that shared line.
    const sim = simulate({ ...sharedBranchLine(), stashes: [{ base: 'eng-tip' }] })

    expect(sim.commitLane('eng-tip')).toBe(sim.commitLane('fix-tip'))
    expect(sim.stashLanes[0]).not.toBe(sim.commitLane('eng-tip'))
    expect(sim.render()).toContain('S  stash@{0}')
  })

  it('shares the tip lane of another branch when nothing is newer on it', () => {
    const sim = simulate({
      commits: [
        { sha: 'current', parents: ['root'], refs: [localBranch('main', true)] },
        { sha: 'qa-tip', parents: ['root'], refs: [remoteBranch('qa')] },
        { sha: 'feat-tip', parents: ['root'], refs: [localBranch('feat/worktree-tabs-graph')] },
        { sha: 'root', parents: [] },
      ],
      head: 'current',
      stashes: [{ base: 'feat-tip' }],
    })

    expect(sim.stashLanes).toEqual([sim.commitLane('feat-tip')])
  })

  it('renders a readable lane diagram', () => {
    const sim = simulate({
      ...linearHead(),
      stashes: [{ base: 'base' }, { base: 'base' }],
      pending: true,
    })

    expect(sim.render()).toBe(
      [
        'lane: 0 1 2',
        'W . .  WIP',
        'C . .  head',
        '. S .  stash@{0}',
        '. . S  stash@{1}',
        'C . .  base',
      ].join('\n'),
    )
  })

  it('draws the same lanes and colors whichever branch is checked out', () => {
    // Checking out a branch only moves HEAD: the graph must not renumber (and
    // so recolor) lanes, the way GitKraken keeps them stable.
    const commits = [
      { sha: 'feat-tip', parents: ['base'], refs: [localBranch('feature')] },
      { sha: 'main-tip', parents: ['base'], refs: [localBranch('main')] },
      { sha: 'qa-tip', parents: ['base'], refs: [remoteBranch('qa')] },
      { sha: 'base', parents: ['root'] },
      { sha: 'root', parents: [] },
    ]

    const onFeature = simulate({ commits, head: 'feat-tip' })
    const onMain = simulate({ commits, head: 'main-tip' })
    const onQa = simulate({ commits, head: 'qa-tip' })

    const snapshot = (sim: ReturnType<typeof simulate>): string[] =>
      sim.layout.nodes.map((node) => `${node.sha}@${node.lane}:${node.color}`)

    expect(onMain.layout.nodes.map((node) => node.color)).toEqual(
      onFeature.layout.nodes.map((node) => node.color),
    )
    expect(snapshot(onMain)).toEqual(snapshot(onFeature))
    expect(snapshot(onQa)).toEqual(snapshot(onFeature))
  })
})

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
    bands: [[], []],
    maxLanes: 2,
  })
}

describe('placeStashes', () => {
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
      // `head` is a child of `base` on the same lane.
      commits: commitsFrom(graph, { head: ['base'] }),
      stashes: [{ baseSha: 'base' }],
      indexBySha: new Map([
        ['head', 0],
        ['base', 1],
        ['origin', 2],
      ]),
      headIndex: 0,
    })
    expect(result.lanes).toEqual([1])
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
})
