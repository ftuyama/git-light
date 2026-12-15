import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { ConflictResult, DiffResult } from '@shared/git/models'

const backend = vi.hoisted(() => ({
  getDiff: vi.fn(),
  getBlame: vi.fn(),
  getConflict: vi.fn(),
  getFileHistory: vi.fn(),
}))

vi.mock('@/lib/git', () => ({ gitService: backend }))

import { useRepoDiffStore } from './repoDiff'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function diff(path: string, additions: number): DiffResult {
  return {
    path,
    binary: false,
    tooLarge: false,
    language: 'typescript',
    hunks: [],
    additions,
    deletions: 0,
  }
}

function conflict(path: string, ours: string): ConflictResult {
  return {
    path,
    binary: false,
    hasMarkers: true,
    blocks: [
      {
        index: 0,
        oursLabel: 'HEAD',
        theirsLabel: 'other',
        ours,
        theirs: 'theirs',
        startLine: 1,
        endLine: 3,
      },
    ],
    versions: { base: null, ours: null, theirs: null },
    oursCommit: null,
    theirsCommit: null,
    worktree: null,
  }
}

function openFile(path: string): ReturnType<typeof useRepoDiffStore> {
  const store = useRepoDiffStore()
  store.selectedFilePath = path
  store.selectedFileStaged = false
  return store
}

beforeEach(() => {
  setActivePinia(createPinia())
  backend.getDiff.mockReset()
  backend.getBlame.mockReset()
  backend.getConflict.mockReset()
  backend.getFileHistory.mockResolvedValue({ path: 'a.ts', entries: [] })
})

describe('repoDiff reloads without blanking the current file', () => {
  it('keeps the rendered diff visible while refreshing the same path', async () => {
    const store = openFile('a.ts')
    const first = deferred<DiffResult>()
    backend.getDiff.mockReturnValueOnce(first.promise)

    const initial = store.loadDiff('a.ts')
    expect(store.diffLoading).toBe(true)
    first.resolve(diff('a.ts', 1))
    await initial
    expect(store.diff?.additions).toBe(1)

    const second = deferred<DiffResult>()
    backend.getDiff.mockReturnValueOnce(second.promise)
    const refresh = store.loadDiff('a.ts')
    expect(store.diffLoading).toBe(false)
    expect(store.diff?.additions).toBe(1)

    second.resolve(diff('a.ts', 2))
    await refresh
    expect(store.diffLoading).toBe(false)
    expect(store.diff?.additions).toBe(2)
  })

  it('keeps the previous diff when a refresh fails', async () => {
    const store = openFile('a.ts')
    backend.getDiff.mockResolvedValueOnce(diff('a.ts', 1))
    await store.loadDiff('a.ts')

    backend.getDiff.mockRejectedValueOnce(new Error('git failed'))
    await store.loadDiff('a.ts')
    expect(store.diff?.additions).toBe(1)
    expect(store.diffLoading).toBe(false)
  })

  it('shows the loading state when switching to a new file', async () => {
    const store = openFile('a.ts')
    backend.getDiff.mockResolvedValueOnce(diff('a.ts', 1))
    await store.loadDiff('a.ts')

    const next = deferred<DiffResult>()
    backend.getDiff.mockReturnValueOnce(next.promise)
    const switching = store.loadDiff('b.ts')
    expect(store.diffLoading).toBe(true)
    next.resolve(diff('b.ts', 3))
    await switching
    expect(store.diff?.path).toBe('b.ts')
  })

  it('keeps the rendered conflict visible while refreshing it', async () => {
    const store = openFile('a.ts')
    const first = deferred<ConflictResult>()
    backend.getConflict.mockReturnValueOnce(first.promise)

    const initial = store.loadConflict('a.ts')
    expect(store.conflictLoading).toBe(true)
    first.resolve(conflict('a.ts', 'old'))
    await initial

    const second = deferred<ConflictResult>()
    backend.getConflict.mockReturnValueOnce(second.promise)
    const refresh = store.loadConflict('a.ts')
    expect(store.conflictLoading).toBe(false)
    expect(store.conflict?.blocks[0]?.ours).toBe('old')

    second.resolve(conflict('a.ts', 'new'))
    await refresh
    expect(store.conflict?.blocks[0]?.ours).toBe('new')
  })
})
