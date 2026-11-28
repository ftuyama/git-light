import { describe, expect, it } from 'vitest'
import type { WorkingTreeFile } from '@/types/git'
import { fileSelectionKey, selectionRangeKeys } from './fileSelection'

function file(path: string, staged = false): WorkingTreeFile {
  return {
    id: `${staged ? 's' : 'w'}:${path}`,
    path,
    fileName: path,
    directory: '',
    status: 'modified',
    staged,
    additions: 0,
    deletions: 0,
  }
}

describe('fileSelectionKey', () => {
  it('separates the staged and unstaged sides of the same path', () => {
    expect(fileSelectionKey(file('a.ts'))).not.toBe(fileSelectionKey(file('a.ts', true)))
  })
})

describe('selectionRangeKeys', () => {
  const files = [file('a.ts'), file('b.ts'), file('c.ts'), file('d.ts')]

  it('selects every row between the anchor and the target', () => {
    expect(selectionRangeKeys(files, fileSelectionKey(files[1]), fileSelectionKey(files[3]))).toEqual(
      files.slice(1, 4).map(fileSelectionKey),
    )
  })

  it('works when the target is above the anchor', () => {
    expect(selectionRangeKeys(files, fileSelectionKey(files[2]), fileSelectionKey(files[0]))).toEqual(
      files.slice(0, 3).map(fileSelectionKey),
    )
  })

  it('returns null when either row is not in the visible list', () => {
    const hidden = fileSelectionKey(file('hidden.ts'))
    expect(selectionRangeKeys(files, hidden, fileSelectionKey(files[0]))).toBeNull()
  })
})
