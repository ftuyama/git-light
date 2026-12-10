import { describe, expect, it, vi } from 'vitest'
import type { Branch, Worktree } from '@/types/git'
import { gitActions } from './gitActions'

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

function branch(overrides: Partial<Branch> = {}): Branch {
  return {
    id: 'remote:origin/feature',
    name: 'feature',
    kind: 'remote',
    group: '',
    remote: 'origin',
    tipSha: 'abc1234',
    ahead: 0,
    behind: 0,
    isCurrent: false,
    isFavorite: false,
    lastActivity: new Date(0),
    ...overrides,
  }
}

function store(worktrees: Worktree[], repository: { path: string; currentBranch: string }) {
  return {
    worktrees,
    repository,
    switchRepository: vi.fn().mockResolvedValue(true),
    runAction: vi.fn().mockResolvedValue(true),
    checkoutAtHost: vi.fn(gitActions.checkoutAtHost),
  }
}

describe('gitActions.checkoutBranch', () => {
  it('opens the worktree that already holds the branch', () => {
    const fake = store([worktree()], { path: '/repo', currentBranch: 'main' })

    gitActions.checkoutBranch.call(fake as never, 'feature')

    expect(fake.switchRepository).toHaveBeenCalledWith('/repo/worktrees/feature')
    expect(fake.runAction).not.toHaveBeenCalled()
  })

  it('checks the branch out when no worktree holds it', () => {
    const fake = store([], { path: '/repo', currentBranch: 'main' })

    gitActions.checkoutBranch.call(fake as never, 'feature')

    expect(fake.switchRepository).not.toHaveBeenCalled()
    expect(fake.runAction).toHaveBeenCalledWith({ kind: 'checkout', target: 'feature' })
  })

  it('checks the branch out in the current worktree when nothing holds it', () => {
    const fake = store(
      [
        worktree({ id: 'wt:0', path: '/repo', branch: 'main' }),
        worktree({ id: 'wt:1', path: '/repo/worktrees/feature', branch: 'feature' }),
      ],
      { path: '/repo/worktrees/feature', currentBranch: 'feature' },
    )

    gitActions.checkoutBranch.call(fake as never, 'develop')

    expect(fake.switchRepository).not.toHaveBeenCalled()
    expect(fake.runAction).toHaveBeenCalledWith({ kind: 'checkout', target: 'develop' })
  })

  it('does nothing when the branch is already checked out here', () => {
    const fake = store([], { path: '/repo', currentBranch: 'main' })

    gitActions.checkoutBranch.call(fake as never, 'main')

    expect(fake.switchRepository).not.toHaveBeenCalled()
    expect(fake.runAction).not.toHaveBeenCalled()
  })
})

describe('gitActions.checkoutRemoteBranch', () => {
  it('keeps the whole local name of a nested branch', () => {
    const fake = store([], { path: '/repo', currentBranch: 'main' })

    gitActions.checkoutRemoteBranch.call(
      fake as never,
      branch({ name: 'ENG-67840/fabric-colorway', remote: 'origin' }),
    )

    expect(fake.runAction).toHaveBeenCalledWith({
      kind: 'checkout',
      target: 'ENG-67840/fabric-colorway',
      meta: { remote: 'origin' },
    })
  })
})
