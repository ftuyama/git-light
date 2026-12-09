import { describe, expect, it, vi } from 'vitest'
import type { Worktree } from '@/types/git'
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

function store(worktrees: Worktree[]) {
  return {
    worktrees,
    repository: { path: '/repo' },
    switchRepository: vi.fn().mockResolvedValue(true),
    runAction: vi.fn().mockResolvedValue(true),
  }
}

describe('gitActions.checkoutBranch', () => {
  it('opens the worktree that already holds the branch', () => {
    const fake = store([worktree()])

    gitActions.checkoutBranch.call(fake as never, 'feature')

    expect(fake.switchRepository).toHaveBeenCalledWith('/repo/worktrees/feature')
    expect(fake.runAction).not.toHaveBeenCalled()
  })

  it('checks the branch out when no worktree holds it', () => {
    const fake = store([])

    gitActions.checkoutBranch.call(fake as never, 'feature')

    expect(fake.switchRepository).not.toHaveBeenCalled()
    expect(fake.runAction).toHaveBeenCalledWith({ kind: 'checkout', target: 'feature' })
  })
})
