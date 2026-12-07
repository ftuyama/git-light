import { describe, expect, it } from 'vitest'
import type { DiffHunk, DiffResult } from '@shared/git/models'
import { buildFullSplitRows, buildFullUnifiedLines, splitFileContent } from './buildFileRows'

function diff(overrides: Partial<DiffResult> = {}): DiffResult {
  return {
    path: 'src/a.ts',
    binary: false,
    tooLarge: false,
    language: 'typescript',
    hunks: [],
    additions: 0,
    deletions: 0,
    ...overrides,
  }
}

const replaceHunk: DiffHunk = {
  header: '@@ -2,3 +2,3 @@',
  oldStart: 2,
  oldLines: 3,
  newStart: 2,
  newLines: 3,
  lines: [
    { type: 'context', content: 'b', oldLine: 2, newLine: 2 },
    { type: 'del', content: 'old c', oldLine: 3, newLine: null },
    { type: 'add', content: 'new c', oldLine: null, newLine: 3 },
    { type: 'context', content: 'd', oldLine: 4, newLine: 4 },
  ],
}

describe('splitFileContent', () => {
  it('drops the trailing newline element', () => {
    expect(splitFileContent('a\nb\n')).toEqual(['a', 'b'])
    expect(splitFileContent('a\nb')).toEqual(['a', 'b'])
    expect(splitFileContent('')).toEqual([])
    expect(splitFileContent('\n')).toEqual([''])
  })
})

describe('buildFullUnifiedLines', () => {
  it('renders the whole file with changes inline', () => {
    const rows = buildFullUnifiedLines(diff({ content: 'a\nb\nc\nd\ne\n', hunks: [replaceHunk] }))!
    expect(rows).not.toBeNull()
    expect(rows.map((row) => [row.type, row.content])).toEqual([
      ['context', 'a'],
      ['context', 'b'],
      ['del', 'old c'],
      ['add', 'c'],
      ['context', 'd'],
      ['context', 'e'],
    ])
    expect(rows.map((row) => row.newLine)).toEqual([1, 2, null, 3, 4, 5])
    expect(rows.map((row) => row.oldLine)).toEqual([1, 2, 3, null, 4, 5])
  })

  it('keeps the staging indices for changed lines', () => {
    const rows = buildFullUnifiedLines(diff({ content: 'a\nb\nc\nd\ne\n', hunks: [replaceHunk] }))!
    const del = rows.find((row) => row.type === 'del')!
    const add = rows.find((row) => row.type === 'add')!
    expect(del.hunkIndex).toBe(0)
    expect(del.lineIndex).toBe(1)
    expect(add.hunkIndex).toBe(0)
    expect(add.lineIndex).toBe(2)
  })

  it('handles a file that is only additions', () => {
    const hunk: DiffHunk = {
      header: '@@ -0,0 +1,2 @@',
      oldStart: 0,
      oldLines: 0,
      newStart: 1,
      newLines: 2,
      lines: [
        { type: 'add', content: 'x', oldLine: null, newLine: 1 },
        { type: 'add', content: 'y', oldLine: null, newLine: 2 },
      ],
    }
    const rows = buildFullUnifiedLines(diff({ content: 'x\ny', hunks: [hunk] }))!
    expect(rows.map((row) => row.type)).toEqual(['add', 'add'])
    expect(rows.map((row) => row.oldLine)).toEqual([null, null])
  })

  it('appends deleted lines at the end of the file', () => {
    const hunk: DiffHunk = {
      header: '@@ -1,2 +1,1 @@',
      oldStart: 1,
      oldLines: 2,
      newStart: 1,
      newLines: 1,
      lines: [
        { type: 'context', content: 'a', oldLine: 1, newLine: 1 },
        { type: 'del', content: 'gone', oldLine: 2, newLine: null },
      ],
    }
    const rows = buildFullUnifiedLines(diff({ content: 'a\n', hunks: [hunk] }))!
    expect(rows.map((row) => [row.type, row.content])).toEqual([
      ['context', 'a'],
      ['del', 'gone'],
    ])
  })

  it('falls back when the text does not cover the hunks', () => {
    expect(buildFullUnifiedLines(diff({ content: undefined, hunks: [replaceHunk] }))).toBeNull()
    expect(buildFullUnifiedLines(diff({ content: 'a\n', hunks: [replaceHunk] }))).toBeNull()
  })

  it('renders every line of a fully deleted file', () => {
    const hunk: DiffHunk = {
      header: '@@ -1,2 +0,0 @@',
      oldStart: 1,
      oldLines: 2,
      newStart: 0,
      newLines: 0,
      lines: [
        { type: 'del', content: 'a', oldLine: 1, newLine: null },
        { type: 'del', content: 'b', oldLine: 2, newLine: null },
      ],
    }
    const rows = buildFullUnifiedLines(diff({ content: '', hunks: [hunk] }))!
    expect(rows.map((row) => [row.type, row.content])).toEqual([
      ['del', 'a'],
      ['del', 'b'],
    ])
  })
})

describe('buildFullSplitRows', () => {
  it('pairs deleted and added lines side by side', () => {
    const rows = buildFullSplitRows(diff({ content: 'a\nb\nc\nd\ne\n', hunks: [replaceHunk] }))!
    expect(rows).not.toBeNull()
    expect(rows.map((row) => [row.left.type, row.right.type])).toEqual([
      ['context', 'context'],
      ['context', 'context'],
      ['del', 'add'],
      ['context', 'context'],
      ['context', 'context'],
    ])
    const changed = rows[2]
    expect(changed.left.content).toBe('old c')
    expect(changed.right.content).toBe('c')
    expect(changed.left.lineNum).toBe(3)
    expect(changed.right.lineNum).toBe(3)
    expect(changed.leftLineIndex).toBe(1)
    expect(changed.rightLineIndex).toBe(2)
  })

  it('shows an add block with empty left cells', () => {
    const hunk: DiffHunk = {
      header: '@@ -0,0 +1,2 @@',
      oldStart: 0,
      oldLines: 0,
      newStart: 1,
      newLines: 2,
      lines: [
        { type: 'add', content: 'x', oldLine: null, newLine: 1 },
        { type: 'add', content: 'y', oldLine: null, newLine: 2 },
      ],
    }
    const rows = buildFullSplitRows(diff({ content: 'x\ny', hunks: [hunk] }))!
    expect(rows.map((row) => [row.left.type, row.right.type])).toEqual([
      ['empty', 'add'],
      ['empty', 'add'],
    ])
  })

  it('shows a trailing deletion with an empty right cell', () => {
    const hunk: DiffHunk = {
      header: '@@ -1,2 +1,1 @@',
      oldStart: 1,
      oldLines: 2,
      newStart: 1,
      newLines: 1,
      lines: [
        { type: 'context', content: 'a', oldLine: 1, newLine: 1 },
        { type: 'del', content: 'gone', oldLine: 2, newLine: null },
      ],
    }
    const rows = buildFullSplitRows(diff({ content: 'a\n', hunks: [hunk] }))!
    expect(rows.map((row) => [row.left.type, row.right.type])).toEqual([
      ['context', 'context'],
      ['del', 'empty'],
    ])
  })
})
