import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { Commit, Repository, RepositoryData } from '@/types/git'

const backend = vi.hoisted(() => ({
  snapshot: null as RepositoryData | null,
}))

vi.mock('@/lib/git', () => ({
  gitService: {
    get commitPage() {
      return { oldestSha: null, hasMore: false, total: null }
    },
    execute: async () => ({ ok: true, message: 'Switched to branch feature' }),
    refreshSnapshot: async () => backend.snapshot,
  },
}))

import { useRepositoryStore } from '@/stores/repository'
import { useSelectionStore } from '@/stores/selection'

const author = {
  name: 'Ada',
  email: 'ada@example.com',
  avatarUrl: '',
  initials: 'A',
  color: '#000',
}

function commit(sha: string, isHead: boolean): Commit {
  return {
    sha,
    shortSha: sha,
    parents: [],
    subject: sha,
    author,
    committer: author,
    date: new Date(0),
    refs: isHead ? [{ type: 'head', name: 'HEAD', label: 'HEAD', isHead: true }] : [],
    isMerge: false,
  }
}

function repository(headSha: string): Repository {
  return {
    name: 'repo',
    path: '/repo',
    gitVersion: '2',
    currentBranch: 'main',
    ahead: 0,
    behind: 0,
    remoteUrl: '',
    headSha,
  }
}

function snapshot(commits: Commit[], headSha: string): RepositoryData {
  return {
    repository: repository(headSha),
    commits,
    branches: [],
    tags: [],
    stashes: [],
    worktrees: [],
    workingTree: [],
    authors: [],
    commitAuthor: author,
  }
}

describe('gitActions checkout reveal', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('reveals the checked-out head, not the newest commit overall', async () => {
    const repo = useRepositoryStore()
    const selection = useSelectionStore()
    const newest = commit('other-branch-tip', false)
    const featureTip = commit('feature-tip', true)

    repo.repository = repository('other-branch-tip')
    repo.commits = [newest, featureTip]
    selection.select(newest.sha)
    backend.snapshot = snapshot([newest, featureTip], featureTip.sha)

    await repo.runAction({ kind: 'checkout', target: 'feature' })

    expect(selection.selectedSha).toBe('feature-tip')
    expect(selection.revealRequest).toEqual({
      sha: 'feature-tip',
      token: 1,
      mode: 'center',
    })
  })
})
