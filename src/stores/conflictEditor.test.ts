import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { ConflictResult } from '@shared/git/models'
import { useConflictEditorStore } from './conflictEditor'

const mocks = vi.hoisted(() => ({
  selectFile: vi.fn(),
  saveConflictResolution: vi.fn(),
  workingTree: [] as Array<{ path: string; status: string }>,
}))

vi.mock('@/stores/repoDiff', () => ({
  useRepoDiffStore: () => ({ selectFile: mocks.selectFile }),
}))

vi.mock('@/stores/repository', () => ({
  useRepositoryStore: () => ({
    workingTree: mocks.workingTree,
    saveConflictResolution: mocks.saveConflictResolution,
  }),
}))

function conflict(path: string, oursLine = 'const a = 1', theirsLine = 'const a = 2'): ConflictResult {
  return {
    path,
    binary: false,
    hasMarkers: true,
    blocks: [
      {
        index: 0,
        oursLabel: 'HEAD',
        theirsLabel: 'side',
        ours: oursLine,
        theirs: theirsLine,
        startLine: 2,
        endLine: 6,
      },
    ],
    versions: {
      base: null,
      ours: `top\n${oursLine}\nbottom`,
      theirs: `top\n${theirsLine}\nbottom`,
    },
    oursCommit: 'aaaaaaa',
    theirsCommit: 'bbbbbbb',
    worktree: `top\n<<<<<<< HEAD\n${oursLine}\n=======\n${theirsLine}\n>>>>>>> side\nbottom`,
  }
}

describe('conflict editor store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mocks.selectFile.mockReset()
    mocks.saveConflictResolution.mockReset()
    mocks.workingTree = []
  })

  it('keeps a draft when switching files and restores it on return', () => {
    const store = useConflictEditorStore()
    store.syncConflict(conflict('a.ts'))
    store.toggleSide('theirs')
    expect(store.current?.draft.lines).toEqual(['top', 'const a = 2', 'bottom'])

    store.syncConflict(conflict('b.ts'))
    expect(store.current?.path).toBe('b.ts')
    expect(store.current?.draft.dirty).toBe(false)

    store.syncConflict(conflict('a.ts'))
    expect(store.current?.path).toBe('a.ts')
    expect(store.current?.draft.dirty).toBe(true)
    expect(store.current?.draft.lines).toEqual(['top', 'const a = 2', 'bottom'])
  })

  it('saves the current output even while conflicts are unresolved', async () => {
    const store = useConflictEditorStore()
    store.syncConflict(conflict('a.ts'))
    mocks.saveConflictResolution.mockResolvedValue(true)
    await expect(store.save()).resolves.toBe(true)
    expect(mocks.saveConflictResolution).toHaveBeenCalledWith('a.ts', 'top\n\nbottom')
  })

  it('replaces unresolved blocks with conflict marker chunks', () => {
    const store = useConflictEditorStore()
    store.syncConflict(conflict('a.ts'))
    store.createConflictChunks()
    expect(store.unresolved).toBe(0)
    expect(store.current?.draft.lines).toEqual([
      'top',
      '<<<<<<< HEAD',
      'const a = 1',
      '=======',
      'const a = 2',
      '>>>>>>> side',
      'bottom',
    ])
  })

  it('saves the assembled output and advances to the next conflicted file', async () => {
    const store = useConflictEditorStore()
    store.syncConflict(conflict('a.ts'))
    store.toggleSide('theirs')
    mocks.workingTree = [
      { path: 'b.ts', status: 'conflicted' },
      { path: 'a.ts', status: 'modified' },
    ]
    mocks.saveConflictResolution.mockResolvedValue(true)

    await expect(store.save()).resolves.toBe(true)
    expect(mocks.saveConflictResolution).toHaveBeenCalledWith('a.ts', 'top\nconst a = 2\nbottom')
    expect(mocks.selectFile).toHaveBeenCalledWith('b.ts')
    expect(store.current).toBeNull()
  })

  it('closes the workspace after saving the last conflicted file', async () => {
    const store = useConflictEditorStore()
    store.syncConflict(conflict('a.ts'))
    store.toggleSide('ours')
    mocks.workingTree = [{ path: 'a.ts', status: 'modified' }]
    mocks.saveConflictResolution.mockResolvedValue(true)

    await expect(store.save()).resolves.toBe(true)
    expect(mocks.selectFile).toHaveBeenCalledWith(null)
    expect(store.current).toBeNull()
  })

  it('keeps the draft when saving fails', async () => {
    const store = useConflictEditorStore()
    store.syncConflict(conflict('a.ts'))
    store.toggleSide('ours')
    mocks.saveConflictResolution.mockResolvedValue(false)

    await expect(store.save()).resolves.toBe(false)
    expect(store.current?.path).toBe('a.ts')
    expect(store.current?.draft.lines).toEqual(['top', 'const a = 1', 'bottom'])
    expect(mocks.selectFile).not.toHaveBeenCalled()
  })

  it('does not overwrite a dirty draft when the conflict changes on disk', () => {
    const store = useConflictEditorStore()
    store.syncConflict(conflict('a.ts'))
    store.toggleSide('ours')
    store.syncConflict(conflict('a.ts', 'const a = 5', 'const a = 6'))
    expect(store.current?.externalChange).toBe(true)
    expect(store.current?.draft.lines).toEqual(['top', 'const a = 1', 'bottom'])
    store.reloadExternal()
    expect(store.current?.externalChange).toBe(false)
    expect(store.current?.draft.dirty).toBe(false)
    expect(store.current?.draft.blocks[0].source).toEqual({ ours: [2], theirs: [2] })
  })
})
