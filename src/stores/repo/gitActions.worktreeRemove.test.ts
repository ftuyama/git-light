import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { GitAction } from '@/types/git'

const backend = vi.hoisted(() => ({
  executed: [] as GitAction[],
  dirty: true,
}))

const prompt = vi.hoisted(() => ({
  confirmResult: true,
  options: null as Record<string, unknown> | null,
}))

vi.mock('@/lib/git', () => ({
  gitService: {
    get commitPage() {
      return { oldestSha: null, hasMore: false, total: null }
    },
    execute: async (action: GitAction) => {
      backend.executed.push(action)
      if (action.kind === 'worktree-remove' && backend.dirty && action.meta?.force !== true) {
        return {
          ok: false,
          message: "fatal: '/repo/wt' contains modified or untracked files, use --force to delete it",
          errorCode: 'DirtyWorktree',
        }
      }
      return { ok: true, message: 'ok' }
    },
  },
}))

vi.mock('@/stores/prompt', () => ({
  usePromptStore: () => ({
    confirm: async (options: Record<string, unknown>) => {
      prompt.options = options
      return prompt.confirmResult
    },
  }),
}))

import { useRepositoryStore } from '@/stores/repository'
import { useToastStore } from '@/stores/toast'

describe('gitActions worktree removal with changes', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    backend.executed = []
    backend.dirty = true
    prompt.confirmResult = true
    prompt.options = null
  })

  function openRepo(): ReturnType<typeof useRepositoryStore> {
    const repo = useRepositoryStore()
    repo.repository = {
      name: 'repo',
      path: '/repo',
      gitVersion: '2',
      currentBranch: 'main',
      ahead: 0,
      behind: 0,
      remoteUrl: '',
      headSha: 'abc1234',
    }
    return repo
  }

  it('asks for confirmation and retries with force when the worktree has changes', async () => {
    const repo = openRepo()

    const ok = await repo.runAction(
      { kind: 'worktree-remove', target: '/repo/wt' },
      { skipConfirm: true },
    )

    expect(ok).toBe(true)
    expect(prompt.options?.title).toBe('Worktree Has Changes')
    expect(prompt.options?.message).toContain('modified or untracked files')
    expect(backend.executed.map((a) => [a.kind, a.meta?.force])).toEqual([
      ['worktree-remove', undefined],
      ['worktree-remove', true],
    ])
  })

  it('does not force-remove when the user cancels and shows no error toast', async () => {
    const repo = openRepo()
    prompt.confirmResult = false

    const ok = await repo.runAction(
      { kind: 'worktree-remove', target: '/repo/wt' },
      { skipConfirm: true },
    )

    expect(ok).toBe(false)
    expect(backend.executed).toHaveLength(1)
    expect(useToastStore().toasts).toEqual([])
  })
})
