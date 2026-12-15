import { defineStore } from 'pinia'
import { toRaw } from 'vue'
import type { CommitPageInfo } from '@shared/git/models'
import { normalizeRepoPath } from '@/lib/git/repoPath'
import { currentPreferencesKey } from '@/lib/profiles'
import type {
  Author,
  Branch,
  Commit,
  Repository,
  Stash,
  Tag,
  WorkingTreeFile,
  Worktree,
} from '@/types/git'
import type { GraphLayout } from '@/lib/graph/computeGraphLayout'
import type { RepositoryState } from './repo/types'

export interface CachedTabState {
  path: string
  repository: Repository
  commits: Commit[]
  commitPage: CommitPageInfo
  branches: Branch[]
  tags: Tag[]
  stashes: Stash[]
  worktrees: Worktree[]
  workingTree: WorkingTreeFile[]
  resolvedConflictPaths: string[]
  layout: GraphLayout
  commitAuthor: Author | null
  commitMessage: string
  commitDescription: string
  amend: boolean
  preAmendDraft: { message: string; description: string } | null
  /** Epoch ms of the last successful save; used to skip aggressive revalidation. */
  savedAt: number
}

/** Upper bound for in-memory tab snapshots; oldest entries are evicted first. */
export const MAX_CACHED_TABS = 10

type CacheableStore = Pick<
  RepositoryState,
  | 'repository'
  | 'commits'
  | 'commitPage'
  | 'branches'
  | 'tags'
  | 'stashes'
  | 'worktrees'
  | 'workingTree'
  | 'resolvedConflictPaths'
  | 'layout'
  | 'commitAuthor'
  | 'commitMessage'
  | 'commitDescription'
  | 'amend'
  | 'preAmendDraft'
>

/**
 * Shallow snapshot of the active repo. All store updates replace top-level
 * arrays wholesale (`this.commits = data.commits`) instead of mutating them
 * in place, so sharing nested commit/branch objects with the cache is safe
 * and avoids a full `structuredClone` of thousands of rows on every tab
 * switch. Only Vue reactivity proxies are unwrapped via `toRaw`.
 */
function captureTabState(store: CacheableStore): CachedTabState | null {
  if (!store.repository) return null
  const layout = toRaw(store.layout)
  const laneState = layout.laneState ? { lanes: [...layout.laneState.lanes] } : undefined
  return {
    path: toRaw(store.repository).path,
    repository: { ...toRaw(store.repository) },
    commits: [...toRaw(store.commits)],
    commitPage: { ...toRaw(store.commitPage) },
    branches: [...toRaw(store.branches)],
    tags: [...toRaw(store.tags)],
    stashes: [...toRaw(store.stashes)],
    worktrees: [...toRaw(store.worktrees)],
    workingTree: [...toRaw(store.workingTree)],
    resolvedConflictPaths: [...toRaw(store.resolvedConflictPaths ?? [])],
    layout: {
      nodes: [...toRaw(layout.nodes)],
      bands: [...toRaw(layout.bands)],
      maxLanes: layout.maxLanes,
      ...(laneState ? { laneState } : {}),
    },
    commitAuthor: store.commitAuthor ? { ...toRaw(store.commitAuthor) } : null,
    commitMessage: store.commitMessage,
    commitDescription: store.commitDescription,
    amend: store.amend,
    preAmendDraft: store.preAmendDraft ? { ...store.preAmendDraft } : null,
    savedAt: Date.now(),
  }
}

export function applyCachedTabState(store: CacheableStore, cached: CachedTabState): void {
  // Batch into a single Pinia notification instead of ~13 sequential
  // reactive updates that each re-trigger graph/sidebar/file-list computeds.
  const patch = {
    repository: cached.repository,
    commits: cached.commits,
    commitPage: { ...cached.commitPage },
    branches: cached.branches,
    tags: cached.tags,
    stashes: cached.stashes,
    worktrees: cached.worktrees,
    workingTree: cached.workingTree,
    resolvedConflictPaths: cached.resolvedConflictPaths ?? [],
    layout: cached.layout,
    commitAuthor: cached.commitAuthor,
    commitMessage: cached.commitMessage,
    commitDescription: cached.commitDescription,
    amend: cached.amend,
    preAmendDraft: cached.preAmendDraft ? { ...cached.preAmendDraft } : null,
  }
  const maybePatchable = store as CacheableStore & {
    $patch?: (patch: Partial<CacheableStore>) => void
  }
  if (typeof maybePatchable.$patch === 'function') {
    maybePatchable.$patch(patch)
    return
  }
  Object.assign(store, patch)
}

const PERSISTED_SNAPSHOT_VERSION = 1
const PERSISTED_SNAPSHOT_PREFIX = 'git-light:startup-snapshot:'
// Large repositories should not turn every launch into a multi-megabyte parse.
const MAX_PERSISTED_SNAPSHOT_BYTES = 2_000_000
let persistTimer: ReturnType<typeof setTimeout> | undefined

function hasLocalStorage(): boolean {
  return typeof localStorage !== 'undefined' && typeof window !== 'undefined'
}

function persistedSnapshotKey(): string {
  return `${PERSISTED_SNAPSHOT_PREFIX}${currentPreferencesKey()}`
}

function isCachedTabState(value: unknown): value is CachedTabState {
  if (!value || typeof value !== 'object') return false
  const cached = value as Partial<CachedTabState>
  return (
    typeof cached.path === 'string' &&
    !!cached.repository &&
    typeof cached.repository.path === 'string' &&
    typeof cached.savedAt === 'number' &&
    Array.isArray(cached.commits) &&
    Array.isArray(cached.branches) &&
    Array.isArray(cached.tags) &&
    Array.isArray(cached.stashes) &&
    Array.isArray(cached.worktrees) &&
    Array.isArray(cached.workingTree) &&
    !!cached.layout &&
    Array.isArray(cached.layout.nodes) &&
    Array.isArray(cached.layout.bands) &&
    typeof cached.layout.maxLanes === 'number'
  )
}

/**
 * Reads the last active tab snapshot persisted by the previous session so a
 * warm launch can paint the repository before touching git. Returns null on
 * first launch, after an upgrade that changed the shape, or on corrupt data;
 * callers then fall back to the regular restore path.
 */
export function loadPersistedTabSnapshot(): CachedTabState | null {
  if (!hasLocalStorage()) return null
  try {
    const raw = localStorage.getItem(persistedSnapshotKey())
    if (!raw) return null
    const parsed = JSON.parse(raw) as { version?: number; snapshot?: unknown }
    if (parsed?.version !== PERSISTED_SNAPSHOT_VERSION) return null
    return isCachedTabState(parsed.snapshot) ? parsed.snapshot : null
  } catch {
    return null
  }
}

/**
 * Saves the live tab snapshot for the next launch, debounced so the
 * serialization never competes with the paint that triggered it. Quota or
 * private-mode failures are ignored: the next launch simply waits for git.
 */
export function schedulePersistTabSnapshot(store: CacheableStore): void {
  if (!hasLocalStorage()) return
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = undefined
    const save = (): void => {
      const snapshot = captureTabState(store)
      if (!snapshot) return
      const raw = JSON.stringify({ version: PERSISTED_SNAPSHOT_VERSION, snapshot })
      if (raw.length > MAX_PERSISTED_SNAPSHOT_BYTES) return
      try {
        localStorage.setItem(persistedSnapshotKey(), raw)
      } catch {
        /* storage unavailable or full */
      }
    }
    // Serialize in idle time so the save never competes with a fresh paint.
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(save, { timeout: 1500 })
    } else {
      save()
    }
  }, 800)
}

export const useRepoTabCacheStore = defineStore('repoTabCache', {
  state: () => ({
    byPath: {} as Record<string, CachedTabState>,
  }),

  actions: {
    /**
     * Resolve a lookup path against the stored keys, tolerating the spelling
     * differences the backend canonicalizes away (trailing slash, macOS
     * `/private` prefix, case). Without this a tab saved under its canonical
     * path would be invisible when looked up by the raw picked path.
     */
    resolveKey(path: string): string | undefined {
      if (path in this.byPath) return path
      const target = normalizeRepoPath(path).toLowerCase()
      return Object.keys(this.byPath).find(
        (key) => normalizeRepoPath(key).toLowerCase() === target,
      )
    },

    has(path: string): boolean {
      return this.resolveKey(path) !== undefined
    },

    get(path: string): CachedTabState | undefined {
      const key = this.resolveKey(path) ?? path
      const entry = this.byPath[key]
      if (entry) {
        // Refresh LRU order + timestamp so frequently visited tabs survive.
        delete this.byPath[key]
        this.byPath[key] = entry
      }
      return entry
    },

    /** Insert a prebuilt snapshot (e.g. background preload) with eviction. */
    set(entry: CachedTabState): void {
      delete this.byPath[entry.path]
      this.byPath[entry.path] = entry
      this.evictIfNeeded(entry.path)
    },

    save(store: CacheableStore): void {
      const snapshot = captureTabState(store)
      if (!snapshot) return
      this.set(snapshot)
    },

    /** Evict oldest entries beyond the cap; never evicts `exceptPath`. */
    evictIfNeeded(exceptPath?: string): void {
      const keys = Object.keys(this.byPath)
      if (keys.length <= MAX_CACHED_TABS) return
      for (const key of keys) {
        if (Object.keys(this.byPath).length <= MAX_CACHED_TABS) break
        if (key === exceptPath) continue
        delete this.byPath[key]
      }
    },

    remove(path: string): void {
      delete this.byPath[path]
    },

    clear(): void {
      this.byPath = {}
    },
  },
})
