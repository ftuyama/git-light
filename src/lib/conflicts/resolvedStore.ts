import type { Repository, WorkingTreeFile } from '@/types/git'
import { normalizeRepoPath } from '@/lib/git/repoPath'

const STORAGE_KEY = 'git-light:resolved-conflicts'

interface ResolvedEntry {
  operation: string
  paths: string[]
}

type ResolvedStore = Record<string, ResolvedEntry>

function storageKey(path: string): string {
  return normalizeRepoPath(path).toLowerCase()
}

/** Identifies the current conflict-producing operation so stale entries cannot leak in. */
export function conflictOperationKey(
  repository: Pick<Repository, 'state' | 'currentBranch'> | null | undefined,
): string | null {
  const state = repository?.state
  if (!state) return null
  const kind = state.merging
    ? 'merge'
    : state.rebasing
      ? 'rebase'
      : state.cherryPicking
        ? 'cherry-pick'
        : state.reverting
          ? 'revert'
          : null
  if (!kind) return null
  return `${kind}|${state.operationSource ?? ''}|${repository?.currentBranch ?? ''}`
}

function readStore(): ResolvedStore {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? (parsed as ResolvedStore) : {}
  } catch {
    return {}
  }
}

function writeStore(store: ResolvedStore): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
  } catch {
    /* ignore */
  }
}

function storedPaths(entry: ResolvedEntry | undefined): string[] {
  if (!entry || !Array.isArray(entry.paths)) return []
  return entry.paths.filter((path): path is string => typeof path === 'string')
}

export function loadResolvedConflictFiles(
  repository: Pick<Repository, 'path' | 'state' | 'currentBranch'> | null | undefined,
  workingTree: WorkingTreeFile[],
): string[] {
  const path = repository?.path
  if (!path) return []
  const store = readStore()
  const key = storageKey(path)
  const entry = store[key]
  if (!entry) return []
  const operation = conflictOperationKey(repository)
  if (!operation || entry.operation !== operation) {
    delete store[key]
    writeStore(store)
    return []
  }
  const conflicted = new Set(
    workingTree.filter((file) => file.status === 'conflicted').map((file) => file.path),
  )
  return storedPaths(entry).filter((filePath) => !conflicted.has(filePath))
}

export function persistResolvedConflictFiles(
  repository: Pick<Repository, 'path' | 'state' | 'currentBranch'> | null | undefined,
  paths: string[],
): void {
  const path = repository?.path
  if (!path) return
  const store = readStore()
  const key = storageKey(path)
  const operation = conflictOperationKey(repository)
  if (!operation || paths.length === 0) {
    if (key in store) {
      delete store[key]
      writeStore(store)
    }
    return
  }
  store[key] = { operation, paths: [...paths] }
  writeStore(store)
}
