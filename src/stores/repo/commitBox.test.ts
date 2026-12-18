import { beforeEach, describe, expect, it, vi } from 'vitest'
import { commitBoxActions } from './commitBox'
import type { WorkingTreeFile } from '@/types/git'

const mocks = vi.hoisted(() => ({
  diffStore: {
    selectFile: vi.fn(),
    selectedFilePath: null as string | null,
    selectedFileStaged: null as boolean | null,
  },
  runAction: vi.fn(),
}))

vi.mock('@/stores/repoDiff', () => ({
  useRepoDiffStore: () => mocks.diffStore,
}))

vi.mock('@/stores/ui', () => ({
  useUiStore: () => ({ signOffCommit: false, signCommit: false }),
}))

function commitStore(ok: boolean) {
  mocks.runAction.mockResolvedValue(ok)
  return {
    canCommit: true,
    amend: false,
    commitMessage: 'Subject',
    commitDescription: 'Body',
    preAmendDraft: null,
    runAction: mocks.runAction,
  }
}

function file(path: string, staged = false): WorkingTreeFile {
  const parts = path.split('/')
  return {
    id: `${path}:${staged}`,
    path,
    fileName: parts.at(-1)!,
    directory: parts.slice(0, -1).join('/'),
    status: 'modified',
    staged,
    additions: 1,
    deletions: 0,
  }
}

function stagingStore(workingTree: WorkingTreeFile[], path: string) {
  const store = {
    workingTree,
    get unstagedFiles() {
      return this.workingTree.filter((f) => !f.staged && f.status !== 'conflicted')
    },
    runAction: mocks.runAction,
  }
  mocks.runAction.mockImplementation(async () => {
    // Mirror the backend refresh: staging moves the row to the staged pane.
    store.workingTree = store.workingTree.map((f) =>
      f.path === path && !f.staged ? { ...f, id: `${f.path}:true`, staged: true } : f,
    )
    return true
  })
  return store
}

beforeEach(() => {
  mocks.diffStore.selectFile.mockReset()
  mocks.diffStore.selectedFilePath = null
  mocks.diffStore.selectedFileStaged = null
  mocks.runAction.mockReset()
})

describe('commitBox.toggleStaged', () => {
  it('advances to the next pending unstaged file after staging the open file', async () => {
    const store = stagingStore([file('a.ts'), file('b.ts'), file('c.ts')], 'b.ts')
    mocks.diffStore.selectedFilePath = 'b.ts'
    mocks.diffStore.selectedFileStaged = false

    await commitBoxActions.toggleStaged.call(store as never, 'b.ts:false')

    expect(mocks.diffStore.selectFile).toHaveBeenCalledWith('c.ts', { staged: false })
  })

  it('falls back to the previous file when staging the last pending file', async () => {
    const store = stagingStore([file('a.ts'), file('b.ts')], 'b.ts')
    mocks.diffStore.selectedFilePath = 'b.ts'
    mocks.diffStore.selectedFileStaged = false

    await commitBoxActions.toggleStaged.call(store as never, 'b.ts:false')

    expect(mocks.diffStore.selectFile).toHaveBeenCalledWith('a.ts', { staged: false })
  })

  it('follows the file to its staged side when no unstaged files remain', async () => {
    const store = stagingStore([file('a.ts')], 'a.ts')
    mocks.diffStore.selectedFilePath = 'a.ts'
    mocks.diffStore.selectedFileStaged = false

    await commitBoxActions.toggleStaged.call(store as never, 'a.ts:false')

    expect(mocks.diffStore.selectFile).toHaveBeenCalledWith('a.ts', { staged: true })
  })

  it('keeps the open diff when staging a different file', async () => {
    const store = stagingStore([file('a.ts'), file('b.ts')], 'a.ts')
    mocks.diffStore.selectedFilePath = 'b.ts'
    mocks.diffStore.selectedFileStaged = false

    await commitBoxActions.toggleStaged.call(store as never, 'a.ts:false')

    expect(mocks.diffStore.selectFile).not.toHaveBeenCalled()
  })
})

describe('commitBox.commit', () => {
  beforeEach(() => {
    mocks.diffStore.selectFile.mockReset()
    mocks.runAction.mockReset()
  })

  it('closes the open file diff after a successful commit', async () => {
    await commitBoxActions.commit.call(commitStore(true) as never)

    expect(mocks.diffStore.selectFile).toHaveBeenCalledWith(null)
  })

  it('keeps the open file diff when the commit fails', async () => {
    await commitBoxActions.commit.call(commitStore(false) as never)

    expect(mocks.diffStore.selectFile).not.toHaveBeenCalled()
  })
})
