import { describe, expect, it } from 'vitest'
import type { Branch, Worktree } from '@/types/git'
import {
  findWorktreeForBranch,
  isLinkedWorktree,
  repositoryTabPath,
  worktreeTipSha,
} from './worktree'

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

function localBranch(name: string, tipSha: string): Branch {
  return {
    id: `local:${name}`,
    kind: 'local',
    name,
    group: '',
    tipSha,
    isCurrent: false,
    isFavorite: false,
    ahead: 0,
    behind: 0,
    lastActivity: new Date(0),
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

describe('worktreeTipSha', () => {
  it('uses the worktree HEAD SHA for a detached worktree', () => {
    expect(
      worktreeTipSha(
        worktree({ branch: 'detached HEAD', headSha: 'detached-sha' }),
        [localBranch('feature', 'branch-sha')],
      ),
    ).toBe('detached-sha')
  })

  it('prefers the worktree HEAD SHA over a branch tip', () => {
    expect(
      worktreeTipSha(worktree({ headSha: 'head-sha' }), [localBranch('feature', 'branch-sha')]),
    ).toBe('head-sha')
  })

  it('falls back to the local branch tip for older cached snapshots', () => {
    expect(worktreeTipSha(worktree(), [localBranch('feature', 'branch-sha')])).toBe(
      'branch-sha',
    )
  })

  it('has no commit for detached or bare worktrees without a head SHA', () => {
    expect(worktreeTipSha(worktree({ branch: 'detached HEAD' }), [])).toBeNull()
    expect(worktreeTipSha(worktree({ branch: 'bare' }), [])).toBeNull()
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

