import { describe, expect, it } from 'vitest'
import { translate } from '@/locales'
import type { Branch, Worktree } from '@/types/git'
import { branchChipMenuItems } from './branchChipMenuItems'

function branch(overrides: Partial<Branch> = {}): Branch {
  return {
    id: 'branch-1',
    name: 'feature',
    kind: 'local',
    group: '',
    tipSha: 'abc1234',
    ahead: 0,
    behind: 0,
    isCurrent: false,
    isFavorite: false,
    lastActivity: new Date(),
    ...overrides,
  }
}

function worktree(overrides: Partial<Worktree> = {}): Worktree {
  return {
    id: 'worktree-1',
    path: '/repo/worktrees/feature',
    branch: 'feature',
    isMain: false,
    isLocked: false,
    changes: 0,
    ...overrides,
  }
}

function menuLabels(target: Branch, worktrees: Worktree[] = []): string[] {
  const repo = {
    branches: [target],
    worktrees,
    currentBranch: undefined,
    repository: { path: '/repo', remoteUrl: '' },
  } as unknown as Parameters<typeof branchChipMenuItems>[0]
  return branchChipMenuItems(repo, target)
    .map((item) => item.label)
    .filter((label): label is string => Boolean(label))
}

describe('branchChipMenuItems worktree deletion options', () => {
  it('offers worktree removal instead of deleting a branch checked out in a worktree', () => {
    const labels = menuLabels(branch(), [worktree()])

    expect(labels).toContain(translate('branches.worktrees.remove'))
    expect(labels).toContain(translate('branches.worktrees.removeAndDeleteBranch'))
    expect(labels).not.toContain(translate('graph.branchMenu.delete'))
  })

  it('keeps plain branch deletion when no worktree holds the branch', () => {
    const labels = menuLabels(branch())

    expect(labels).toContain(translate('graph.branchMenu.delete'))
    expect(labels).not.toContain(translate('branches.worktrees.removeAndDeleteBranch'))
  })

  it('ignores the main worktree and remote branches', () => {
    expect(
      menuLabels(branch(), [worktree({ path: '/repo', isMain: true })]),
    ).toContain(translate('graph.branchMenu.delete'))

    const remote = branch({ id: 'remote-1', name: 'main', kind: 'remote', remote: 'origin' })
    expect(
      menuLabels(remote, [worktree({ path: '/repo/worktrees/main', branch: 'main' })]),
    ).toContain(translate('graph.branchMenu.deleteRemote'))
  })
})

describe('branchChipMenuItems branch integration labels', () => {
  it('names the clicked and current branches in merge and rebase actions', () => {
    const target = branch({ id: 'main', name: 'main' })
    const repo = {
      branches: [target],
      worktrees: [],
      currentBranch: branch({ id: 'feature', name: 'feature', isCurrent: true }),
      repository: { path: '/repo', remoteUrl: '' },
      runAction: () => {},
    } as unknown as Parameters<typeof branchChipMenuItems>[0]
    const labels = branchChipMenuItems(repo, target, { advanced: true })
      .map((item) => item.label)
      .filter((label): label is string => Boolean(label))

    expect(labels).toContain(
      translate('graph.commitMenu.mergeBranchIntoCurrent', {
        branch: 'main',
        current: 'feature',
      }),
    )
    expect(labels).toContain(
      translate('graph.commitMenu.rebaseCurrentOntoBranch', {
        current: 'feature',
        branch: 'main',
      }),
    )
    expect(labels).toContain(
      translate('graph.branchMenu.interactiveRebaseCurrentOntoBranch', {
        current: 'feature',
        branch: 'main',
      }),
    )
  })
})

function pushedAction(target: Branch): unknown {
  const calls: unknown[] = []
  const repo = {
    branches: [target],
    worktrees: [],
    currentBranch: undefined,
    repository: {
      path: '/repo',
      remoteUrl: '',
      remotes: [{ name: 'origin', fetchUrl: '', pushUrl: '' }],
    },
    runAction: (action: unknown) => {
      calls.push(action)
    },
    runPullMode: () => {},
  } as unknown as Parameters<typeof branchChipMenuItems>[0]
  const items = branchChipMenuItems(repo, target, { sync: true })
  const push = items.find((item) => item.label === translate('shell.toolbar.push'))
  expect(push).toBeTruthy()
  push!.onSelect?.()
  return calls[0]
}

describe('branchChipMenuItems push target', () => {
  it('pushes to the same-named branch when the upstream names another branch', () => {
    const target = branch({ name: 'feature', upstream: 'origin/main' })

    expect(pushedAction(target)).toMatchObject({
      kind: 'push',
      target: 'feature',
      meta: { remote: 'origin', remoteBranch: 'feature' },
    })
  })

  it('keeps the upstream remote when the upstream branch name matches', () => {
    const target = branch({ name: 'feature', upstream: 'upstream/feature' })

    expect(pushedAction(target)).toMatchObject({
      kind: 'push',
      target: 'feature',
      meta: { remote: 'upstream', remoteBranch: 'feature' },
    })
  })
})
