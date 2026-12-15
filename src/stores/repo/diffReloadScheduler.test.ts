import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import type { WorkingTreeFile } from '@/types/git'

vi.mock('@/lib/git', () => ({ gitService: {} }))

import { useRepoDiffStore } from '@/stores/repoDiff'
import { resetDiffReloadScheduler, scheduleDiffReload } from './diffReloadScheduler'

function file(overrides: Partial<WorkingTreeFile> = {}): WorkingTreeFile {
  return {
    id: 'worktree:a.ts',
    path: 'a.ts',
    fileName: 'a.ts',
    directory: '',
    status: 'modified',
    staged: false,
    additions: 1,
    deletions: 1,
    ...overrides,
  }
}

function openDiff(): ReturnType<typeof useRepoDiffStore> {
  const store = useRepoDiffStore()
  store.selectedFilePath = 'a.ts'
  store.selectedFileStaged = false
  return store
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.useFakeTimers()
  resetDiffReloadScheduler()
})

afterEach(() => {
  resetDiffReloadScheduler()
  vi.useRealTimers()
})

describe('scheduleDiffReload', () => {
  it('ignores refreshes that do not include the working-tree status', async () => {
    const store = openDiff()
    const reload = vi.spyOn(store, 'reloadCurrentFile').mockResolvedValue()

    scheduleDiffReload([file()], ['commits', 'branches'])
    scheduleDiffReload([file()], ['tags'])
    scheduleDiffReload([file()], ['stashes'])
    scheduleDiffReload([file()], ['worktrees'])
    await vi.advanceTimersByTimeAsync(250)

    expect(reload).not.toHaveBeenCalled()
  })

  it('reloads once per unchanged status refresh and again when the file changes', async () => {
    const store = openDiff()
    const reload = vi.spyOn(store, 'reloadCurrentFile').mockResolvedValue()

    scheduleDiffReload([file()], ['status'])
    await vi.advanceTimersByTimeAsync(250)
    expect(reload).toHaveBeenCalledTimes(1)

    scheduleDiffReload([file()], ['status'])
    await vi.advanceTimersByTimeAsync(250)
    expect(reload).toHaveBeenCalledTimes(1)

    scheduleDiffReload([file({ additions: 2 })], ['status'])
    await vi.advanceTimersByTimeAsync(250)
    expect(reload).toHaveBeenCalledTimes(2)
  })

  it('reloads on a full refresh even when the row is unchanged', async () => {
    const store = openDiff()
    const reload = vi.spyOn(store, 'reloadCurrentFile').mockResolvedValue()

    scheduleDiffReload([file()], ['status'])
    await vi.advanceTimersByTimeAsync(250)
    scheduleDiffReload([file()])
    await vi.advanceTimersByTimeAsync(250)

    expect(reload).toHaveBeenCalledTimes(2)
  })
})
