import { describe, expect, it } from 'vitest'
import { buildCommitIndex } from './commitIndex'
import { computeGraphLayout, splitForeignHeadLane, type GraphLayout } from './computeGraphLayout'
import { remapHeadLaneToLeft } from './remapHeadLaneLeft'
import { buildGraphRows } from './stashGraphRows'
import { placeStashes } from './stashLanes'
import type { Commit, Ref } from '@/types/git'

/**
 * End-to-end swimlane simulation.
 *
 * Mirrors the renderer pipeline: `computeGraphLayout` -> `remapHeadLaneToLeft`
 * -> `splitForeignHeadLane` -> `placeStashes`, plus the WIP/lane-shared inputs
 * the store getter feeds it. Returns the lane of every commit/stash and an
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
  const raw = remapHeadLaneToLeft(computeGraphLayout(commits, headIndex), headIndex)
  const layout = splitForeignHeadLane(commits, raw, headIndex)
  const indexBySha = buildCommitIndex(commits)

  const wipCommits = new Set<number>()
  if (input.pending && headIndex >= 0) wipCommits.add(headIndex)
  for (const sha of input.dirtyWorktreeTips ?? []) {
    const index = indexBySha.get(sha)
    if (index != null) wipCommits.add(index)
  }

  const laneBranchLabels = new Map<number, Set<string>>()
  commits.forEach((commit, index) => {
    const lane = layout.nodes[index]?.lane
    if (lane == null) return
    const labels = laneBranchLabels.get(lane) ?? new Set<string>()
    for (const ref of commit.refs) {
      if (ref.type === 'localBranch' || ref.type === 'remoteBranch') labels.add(ref.label)
    }
    laneBranchLabels.set(lane, labels)
  })

  const stashes = input.stashes ?? []
  const plan = placeStashes({
    layout,
    stashes: stashes.map((stash) => ({ baseSha: stash.base })),
    indexBySha,
    headIndex,
    wipCommits,
    laneBranchLabels,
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
  it('shares the branch lane with one stash when the branch has no WIP', () => {
    const sim = simulate({ ...linearHead(), stashes: [{ base: 'base' }] })

    expect(sim.stashLanes).toEqual([0])
    expect(sim.commitLane('base')).toBe(0)
    expect(sim.render()).toContain('S  stash@{0}')
  })

  it('pushes a second stash on the same base into its own lane', () => {
    const sim = simulate({
      ...linearHead(),
      stashes: [{ base: 'base' }, { base: 'base' }],
    })

    expect(sim.stashLanes).toEqual([0, 1])
    expect(new Set(sim.stashLanes).size).toBe(2)
  })

  it('never shares the lane that owns the WIP row', () => {
    const sim = simulate({
      ...linearHead(),
      stashes: [{ base: 'base' }, { base: 'base' }],
      pending: true,
    })

    // WIP lane 0, stashes lane 1 and 2.
    expect(sim.stashLanes).toEqual([1, 2])
    expect(sim.render()).toContain('W . .  WIP')
  })

  it('moves commits ahead of HEAD out of the current branch lane', () => {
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
    expect(sim.commitLane('fix-tip')).not.toBe(0)
    // HEAD has no WIP, so the stash may join its branch lane.
    expect(sim.stashLanes).toEqual([0])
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

  it('keeps a stash off a lane shared by another branch ref', () => {
    // Regression: stash on ENG-67840 must not sit on the shared line that also
    // carries fix/notifier. It gets its own lane instead of ending up in the
    // middle of that branch line.
    const sim = simulate({ ...sharedBranchLine(), stashes: [{ base: 'eng-tip' }] })

    expect(sim.commitLane('eng-tip')).toBe(sim.commitLane('fix-tip'))
    expect(sim.stashLanes[0]).not.toBe(sim.commitLane('eng-tip'))
    expect(sim.render()).toContain('S  stash@{0}')
  })

  it('shares a lane that unambiguously belongs to one branch', () => {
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

  it('gives each stash a distinct lane and colour', () => {
    const sim = simulate({
      ...linearHead(),
      stashes: [{ base: 'base' }, { base: 'base' }, { base: 'base' }],
      pending: true,
    })

    expect(new Set(sim.stashLanes).size).toBe(3)
    const colours = sim.stashLanes.map((lane) => lane % 8)
    expect(new Set(colours).size).toBe(3)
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
})
