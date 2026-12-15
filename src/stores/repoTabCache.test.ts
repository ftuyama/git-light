import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadPersistedTabSnapshot, schedulePersistTabSnapshot } from './repoTabCache'

function installBrowserGlobals(): Map<string, string> {
  const entries = new Map<string, string>()
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => {
      entries.set(key, String(value))
    },
    removeItem: (key: string) => {
      entries.delete(key)
    },
    clear: () => entries.clear(),
  }
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  Object.defineProperty(globalThis, 'window', { value: {}, configurable: true })
  return entries
}

const store = {
  repository: {
    name: 'demo',
    path: '/repo',
    gitVersion: '2.0',
    currentBranch: 'main',
    ahead: 0,
    behind: 0,
    remoteUrl: '',
  },
  commits: [],
  commitPage: { hasMore: false, oldestSha: null },
  branches: [],
  tags: [],
  stashes: [],
  worktrees: [],
  workingTree: [],
  resolvedConflictPaths: [],
  layout: { nodes: [], bands: [], maxLanes: 0 },
  commitAuthor: null,
  commitMessage: '',
  commitDescription: '',
  amend: false,
  preAmendDraft: null,
} as unknown as Parameters<typeof schedulePersistTabSnapshot>[0]

afterEach(() => {
  vi.useRealTimers()
  delete (globalThis as { localStorage?: unknown }).localStorage
  delete (globalThis as { window?: unknown }).window
})

describe('persisted startup snapshot', () => {
  it('round-trips the last snapshot after the debounce', () => {
    const entries = installBrowserGlobals()
    vi.useFakeTimers()

    schedulePersistTabSnapshot(store)
    expect(entries.size).toBe(0)
    vi.advanceTimersByTime(800)

    const loaded = loadPersistedTabSnapshot()
    expect(loaded?.path).toBe('/repo')
    expect(loaded?.repository.name).toBe('demo')
  })

  it('ignores corrupt or incompatible snapshots', () => {
    const entries = installBrowserGlobals()
    vi.useFakeTimers()
    schedulePersistTabSnapshot(store)
    vi.advanceTimersByTime(800)

    const [[key, raw]] = [...entries.entries()]
    entries.set(key!, '{not json')
    expect(loadPersistedTabSnapshot()).toBeNull()

    const parsed = JSON.parse(raw!) as { version: number }
    entries.set(key!, JSON.stringify({ ...parsed, version: parsed.version + 1 }))
    expect(loadPersistedTabSnapshot()).toBeNull()

    entries.set(key!, JSON.stringify({ ...parsed, snapshot: { path: '/repo' } }))
    expect(loadPersistedTabSnapshot()).toBeNull()
  })
})
