import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GitAction, Repository, WorkingTreeFile } from '@/types/git'
import {
  conflictOperationKey,
  loadResolvedConflictFiles,
  persistResolvedConflictFiles,
} from '@/lib/conflicts/resolvedStore'
import { conflictResolutionPaths, isOperationAdvanceAction } from './actionHelpers'
import { gitActions } from './gitActions'

function file(path: string, status: WorkingTreeFile['status'] = 'modified'): WorkingTreeFile {
  return {
    id: `${status}:${path}`,
    path,
    fileName: path.split('/').pop() ?? path,
    directory: '',
    status,
    staged: status !== 'conflicted',
    additions: 0,
    deletions: 0,
  }
}

function store(
  workingTree: WorkingTreeFile[],
  resolvedConflictPaths: string[],
  inProgressOperation = true,
) {
  const state = { inProgressOperation, workingTree, resolvedConflictPaths }
  return Object.assign(state, {
    syncResolvedConflictPaths(action: GitAction) {
      gitActions.syncResolvedConflictPaths.call(state as never, action)
    },
  })
}

describe('resolved conflict file tracking', () => {
  it('collects the paths of conflict-resolving actions', () => {
    expect(conflictResolutionPaths({ kind: 'save-conflict-resolution', target: 'a.ts' })).toEqual([
      'a.ts',
    ])
    expect(
      conflictResolutionPaths({
        kind: 'mark-conflicts-resolved',
        meta: { paths: ['a.ts', 'b.ts'] },
      }),
    ).toEqual(['a.ts', 'b.ts'])
    expect(conflictResolutionPaths({ kind: 'stage', target: 'a.ts' })).toEqual([])
  })

  it('recognises operations that advance or close the conflict state', () => {
    expect(isOperationAdvanceAction('merge-continue')).toBe(true)
    expect(isOperationAdvanceAction('rebase-abort')).toBe(true)
    expect(isOperationAdvanceAction('rebase-skip')).toBe(true)
    expect(isOperationAdvanceAction('save-conflict-resolution')).toBe(false)
  })

  it('records a resolved file and only drops it when it becomes conflicted again', () => {
    const state = store([file('a.ts')], [])
    state.syncResolvedConflictPaths({
      kind: 'save-conflict-resolution',
      target: 'a.ts',
    })
    expect(state.resolvedConflictPaths).toEqual(['a.ts'])

    state.syncResolvedConflictPaths({ kind: 'stage', target: 'other.ts' })
    expect(state.resolvedConflictPaths).toEqual(['a.ts'])

    state.workingTree = [file('a.ts', 'conflicted')]
    state.syncResolvedConflictPaths({ kind: 'mark-conflict-resolved', target: 'a.ts' })
    expect(state.resolvedConflictPaths).toEqual([])
  })

  it('skips files that stayed conflicted after mark-all', () => {
    const state = store([file('a.ts'), file('b.ts', 'conflicted')], [])
    state.syncResolvedConflictPaths({
      kind: 'mark-conflicts-resolved',
      meta: { paths: ['a.ts', 'b.ts'] },
    })
    expect(state.resolvedConflictPaths).toEqual(['a.ts'])
  })

  it('clears the list when the operation finishes or advances', () => {
    const finished = store([], ['a.ts'], false)
    finished.syncResolvedConflictPaths({ kind: 'merge-continue' } as GitAction)
    expect(finished.resolvedConflictPaths).toEqual([])

    const advanced = store([file('b.ts', 'conflicted')], ['a.ts'])
    advanced.syncResolvedConflictPaths({ kind: 'rebase-continue' })
    expect(advanced.resolvedConflictPaths).toEqual([])
  })
})

function repo(path = '/repo'): Repository {
  return {
    name: 'repo',
    path,
    gitVersion: '2',
    currentBranch: 'main',
    ahead: 0,
    behind: 0,
    remoteUrl: '',
    state: {
      detachedHead: false,
      merging: true,
      rebasing: false,
      cherryPicking: false,
      reverting: false,
      bisecting: false,
      operationLabel: 'MERGING',
      operationSource: 'feature',
    },
  }
}

function fakeStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  }
}

describe('resolved conflict persistence', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', fakeStorage())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('restores resolved files after reopening the app during the same operation', () => {
    const repository = repo()
    persistResolvedConflictFiles(repository, ['src/a.ts'])
    expect(loadResolvedConflictFiles(repository, [file('src/a.ts')])).toEqual(['src/a.ts'])
    expect(loadResolvedConflictFiles(repository, [file('src/a.ts', 'conflicted')])).toEqual([])
  })

  it('ignores and clears entries from another operation', () => {
    const repository = repo()
    persistResolvedConflictFiles(repository, ['src/a.ts'])
    const other: Repository = {
      ...repository,
      state: { ...repository.state!, operationSource: 'other' },
    }
    expect(conflictOperationKey(other)).not.toBe(conflictOperationKey(repository))
    expect(loadResolvedConflictFiles(other, [file('src/a.ts')])).toEqual([])
    expect(loadResolvedConflictFiles(repository, [file('src/a.ts')])).toEqual([])
  })

  it('clears stored entries once the operation is gone', () => {
    const repository = repo()
    persistResolvedConflictFiles(repository, ['src/a.ts'])
    const idle: Repository = {
      ...repository,
      state: {
        ...repository.state!,
        merging: false,
        operationLabel: null,
        operationSource: null,
      },
    }
    expect(loadResolvedConflictFiles(idle, [file('src/a.ts')])).toEqual([])
  })
})
