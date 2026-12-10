import { describe, expect, it } from 'vitest'
import type { Worktree } from '@/types/git'
import { findWorktreeForBranch, isLinkedWorktree, repositoryTabPath } from './worktree'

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

describe('findWorktreeForBranch', () => {
  it('finds the worktree holding the branch', () => {
    expect(findWorktreeForBranch([worktree()], 'feature', '/repo')?.path).toBe(
      '/repo/worktrees/feature',
    )
  })

  it('ignores the open checkout even when the paths are spelled differently', () => {
    expect(
      findWorktreeForBranch(
        [worktree({ path: '/repo/' })],
        'feature',
        '/repo',
      ),
    ).toBeUndefined()
  })

  it('ignores worktrees on another branch', () => {
    expect(findWorktreeForBranch([worktree()], 'other', '/repo')).toBeUndefined()
  })
})

describe('repositoryTabPath', () => {
  const linked = worktree()
  const main = worktree({ id: 'worktree-0', path: '/repo', branch: 'main', isMain: true })

  it('identifies the repository by its main worktree when opened at the main checkout', () => {
    expect(repositoryTabPath('/repo', [main, linked])).toBe('/repo')
    expect(isLinkedWorktree('/repo', [main, linked])).toBe(false)
  })

  it('still finds the main worktree when opened at a linked worktree', () => {
    // The backend flags the *open* checkout as `isMain`, so the linked worktree
    // is flagged here; `git worktree list` still lists the main one first.
    const openAtWorktree = [worktree({ ...main, isMain: false }), worktree({ ...linked, isMain: true })]
    expect(repositoryTabPath(linked.path, openAtWorktree)).toBe('/repo')
    expect(isLinkedWorktree(linked.path, openAtWorktree)).toBe(true)
  })

  it('falls back to the open path without worktree data', () => {
    expect(repositoryTabPath('/repo', [])).toBe('/repo')
    expect(isLinkedWorktree('/repo', [])).toBe(false)
  })
})

