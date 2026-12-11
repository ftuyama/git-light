import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Repository, RepositoryData } from '@/types/git'

type Choice = 'yes' | 'no' | 'cancel'

const backend = vi.hoisted(() => ({
  executed: [] as string[],
  pushResult: { ok: false, message: 'rejected', errorCode: 'RemoteRejected' },
  snapshot: null as RepositoryData | null,
}))

const prompt = vi.hoisted(() => ({
  choice: 'cancel' as Choice,
  options: null as Record<string, unknown> | null,
}))

vi.mock('@/lib/git', () => ({
  gitService: {
    get commitPage() {
      return { oldestSha: null, hasMore: false, total: null }
    },
    execute: async (action: { kind: string }) => {
      backend.executed.push(action.kind)
      return action.kind === 'push' ? backend.pushResult : { ok: true, message: 'ok' }
    },
    refreshSnapshot: async () => backend.snapshot,
  },
}))

vi.mock('@/stores/prompt', () => ({
  usePromptStore: () => ({
    confirm: async () => true,
    confirmChoice: async (options: Record<string, unknown>) => {
      prompt.options = options
      return prompt.choice
    },
  }),
}))

import { useRepositoryStore } from '@/stores/repository'
import { useToastStore } from '@/stores/toast'

const author = {
  name: 'Ada',
  email: 'ada@example.com',
  avatarUrl: '',
  initials: 'A',
  color: '#000',
}

function repository(currentBranch: string): Repository {
  return {
    name: 'repo',
    path: '/repo',
    gitVersion: '2',
    currentBranch,
    ahead: 0,
    behind: 0,
    remoteUrl: '',
    headSha: 'abc1234',
  }
}

function snapshot(currentBranch: string): RepositoryData {
  return {
    repository: repository(currentBranch),
    commits: [],
    branches: [],
    tags: [],
    stashes: [],
    worktrees: [],
    workingTree: [],
    authors: [],
    commitAuthor: author,
  }
}

describe('gitActions push rejection', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    backend.executed = []
    prompt.choice = 'cancel'
    prompt.options = null
  })

  function openRepo(): ReturnType<typeof useRepositoryStore> {
    const repo = useRepositoryStore()
    repo.repository = repository('feature')
    repo.branches = [
      {
        id: 'local:feature',
        name: 'feature',
        kind: 'local',
        group: '',
        tipSha: 'abc1234',
        ahead: 1,
        behind: 1,
        isCurrent: true,
        isFavorite: false,
        lastActivity: new Date(0),
      },
    ]
    backend.snapshot = snapshot('feature')
    return repo
  }

  it('offers pull, force push and cancel when the push is rejected', async () => {
    const repo = openRepo()

    await repo.runAction({ kind: 'push' })

    expect(prompt.options?.title).toBe('Push Rejected')
    expect(prompt.options?.message).toContain('feature')
    expect(prompt.options?.noLabel).toBe('Force Push')
    // The destructive choice is the one styled red in the prompt bar.
    expect(prompt.options?.alternateDanger).toBe(true)
  })

  it('pulls fast-forward only when the user picks pull', async () => {
    const repo = openRepo()
    prompt.choice = 'yes'

    await repo.runAction({ kind: 'push' })

    expect(backend.executed).toEqual(['push', 'pull'])
  })

  it('force-pushes when the user picks it', async () => {
    const repo = openRepo()
    prompt.choice = 'no'

    await repo.runAction({ kind: 'push' })

    expect(backend.executed).toEqual(['push', 'force-push'])
  })

  it('does nothing when the user cancels', async () => {
    const repo = openRepo()

    await repo.runAction({ kind: 'push' })

    expect(backend.executed).toEqual(['push'])
  })

  it('does not offer recovery for a push of another branch', async () => {
    const repo = openRepo()

    await repo.runAction({ kind: 'push', target: 'other' })

    expect(prompt.options).toBeNull()
    expect(backend.executed).toEqual(['push'])
  })

  it('keeps the raw git error out of the toast for the recovery case', async () => {
    const repo = openRepo()

    await repo.runAction({ kind: 'push' })

    expect(useToastStore().toasts).toEqual([])
  })

  it('still toasts a rejected push it cannot recover', async () => {
    const repo = openRepo()

    await repo.runAction({ kind: 'push', target: 'other' })

    expect(useToastStore().toasts).toHaveLength(1)
  })
})
