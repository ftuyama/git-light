import { describe, expect, it } from 'vitest'
import type { ConflictResult } from '@shared/git/models'
import {
  applyEditorChange,
  buildConflictDraft,
  buildConflictLayout,
  clearBlock,
  insertConflictChunks,
  isLineSelected,
  isSideFullySelected,
  lineStartOffsets,
  sideSelectionState,
  textOfLines,
  toggleBlockLine,
  toggleBlockSide,
  toggleFileSide,
  unresolvedCount,
  useOnlyBlockSide,
  useBothBlockSides,
} from './model'

function result(overrides: Partial<ConflictResult> = {}): ConflictResult {
  const ours = ['import x', 'const a = 1', 'function f() {', '  return 1', '}', 'tail']
  const theirs = ['import x', 'const a = 2', 'function f() {', '  return 2', '}', 'tail']
  return {
    path: 'a.ts',
    binary: false,
    hasMarkers: true,
    blocks: [
      {
        index: 0,
        oursLabel: 'HEAD',
        theirsLabel: 'feature',
        ours: 'const a = 1',
        theirs: 'const a = 2',
        startLine: 2,
        endLine: 6,
      },
    ],
    versions: {
      base: null,
      ours: ours.join('\n'),
      theirs: theirs.join('\n'),
    },
    oursCommit: 'aaaaaaa',
    theirsCommit: 'bbbbbbb',
    worktree: [
      'import x',
      '<<<<<<< HEAD',
      'const a = 1',
      '=======',
      'const a = 2',
      '>>>>>>> feature',
      'function f() {',
      '  return 1',
      '}',
      'tail',
    ].join('\n'),
    ...overrides,
  }
}

describe('conflict layout', () => {
  it('aligns the full versions with conflict rows opposite each other', () => {
    const layout = buildConflictLayout(result())
    expect(layout.regions).toEqual([{ ours: [2], theirs: [2] }])
    expect(layout.rows.map((row) => [row.left?.lineNumber, row.right?.lineNumber])).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
      [4, 4],
      [5, 5],
      [6, 6],
    ])
    expect(layout.rows[1].conflictIndex).toBe(0)
    expect(layout.rows[0].conflictIndex).toBeNull()
  })

  it('keeps one-sided changes in context and handles repeated conflict text', () => {
    const blocks = [1, 5].map((line, index) => ({
      index,
      oursLabel: 'HEAD',
      theirsLabel: 'feature',
      ours: `return ${line}`,
      theirs: `return ${line + 10}`,
      startLine: line === 1 ? 2 : 11,
      endLine: line === 1 ? 6 : 15,
    }))
    const r = result({
      blocks,
      versions: {
        base: null,
        ours: ['a', 'return 1', 'b', 'c', 'd', 'e', 'return 5', 'z'].join('\n'),
        theirs: ['a', 'return 11', 'b', 'c', 'extra', 'd', 'e', 'return 15', 'z'].join('\n'),
      },
      worktree: [
        'a',
        '<<<<<<< HEAD',
        'return 1',
        '=======',
        'return 11',
        '>>>>>>> feature',
        'b',
        'c',
        'd',
        'e',
        '<<<<<<< HEAD',
        'return 5',
        '=======',
        'return 15',
        '>>>>>>> feature',
        'z',
      ].join('\n'),
    })
    const layout = buildConflictLayout(r)
    expect(layout.regions).toEqual([
      { ours: [2], theirs: [2] },
      { ours: [7], theirs: [8] },
    ])
    const conflictRows = layout.rows.filter((row) => row.conflictIndex !== null)
    expect(conflictRows.map((row) => row.conflictIndex)).toEqual([0, 1])
  })

  it('aligns a side added change with a gap on the other side', () => {
    const r = result({
      blocks: [],
      worktree: 'a\nb\nc',
      versions: { base: null, ours: 'a\nb\nc', theirs: 'a\nextra\nb\nc' },
    })
    const layout = buildConflictLayout(r)
    expect(layout.rows.map((row) => [row.left?.text ?? null, row.right?.text ?? null])).toEqual([
      ['a', 'a'],
      [null, 'extra'],
      ['b', 'b'],
      ['c', 'c'],
    ])
  })
})

describe('conflict draft', () => {
  const layout = buildConflictLayout(result())
  const ctx = { source: { ours: ['import x', 'const a = 1', 'function f() {', '  return 1', '}', 'tail'], theirs: ['import x', 'const a = 2', 'function f() {', '  return 2', '}', 'tail'] } }

  it('starts unresolved with auto-merged context and no markers', () => {
    const draft = buildConflictDraft(result(), layout)
    expect(textOfLines(draft.lines)).toBe('import x\n\nfunction f() {\n  return 1\n}\ntail')
    expect(unresolvedCount(draft)).toBe(1)
    expect(draft.blocks[0].source).toEqual({ ours: [2], theirs: [2] })
  })

  it('builds selected output in tick order and supports both sides', () => {
    let draft = buildConflictDraft(result(), layout)
    draft = toggleBlockSide(draft, 0, 'theirs', ctx)
    expect(textOfLines(draft.lines)).toBe('import x\nconst a = 2\nfunction f() {\n  return 1\n}\ntail')
    expect(isSideFullySelected(draft, 0, 'theirs')).toBe(true)
    expect(unresolvedCount(draft)).toBe(0)

    draft = toggleBlockSide(draft, 0, 'ours', ctx)
    expect(textOfLines(draft.lines).split('\n').slice(1, 3)).toEqual([
      'const a = 2',
      'const a = 1',
    ])
    draft = toggleBlockSide(draft, 0, 'theirs', ctx)
    expect(textOfLines(draft.lines).split('\n').slice(1, 2)).toEqual(['const a = 1'])
    expect(unresolvedCount(draft)).toBe(0)
  })

  it('toggles individual lines and clears to unresolved', () => {
    let draft = buildConflictDraft(result(), layout)
    draft = toggleBlockLine(draft, 0, 'theirs', 2, ctx)
    expect(isLineSelected(draft, 0, 'theirs', 2)).toBe(true)
    draft = toggleBlockLine(draft, 0, 'ours', 2, ctx)
    expect(textOfLines(draft.lines).split('\n').slice(1, 3)).toEqual([
      'const a = 2',
      'const a = 1',
    ])
    draft = toggleBlockLine(draft, 0, 'theirs', 2, ctx)
    expect(textOfLines(draft.lines).split('\n').slice(1, 2)).toEqual(['const a = 1'])
    draft = toggleBlockLine(draft, 0, 'ours', 2, ctx)
    expect(unresolvedCount(draft)).toBe(1)
    expect(draft.blocks[0].resolution).toBe('unresolved')
  })

  it('offers one-side, both-side and empty-side helpers', () => {
    let draft = buildConflictDraft(result(), layout)
    draft = useBothBlockSides(draft, 0, ctx)
    expect(textOfLines(draft.lines).split('\n').slice(1, 3)).toEqual([
      'const a = 1',
      'const a = 2',
    ])
    draft = useOnlyBlockSide(draft, 0, 'ours', ctx)
    expect(textOfLines(draft.lines).split('\n').slice(1, 2)).toEqual(['const a = 1'])
    draft = clearBlock(draft, 0, ctx)
    expect(unresolvedCount(draft)).toBe(1)
  })

  it('moves later block ranges when an earlier block changes length', () => {
    const r = result({
      blocks: [
        { index: 0, oursLabel: 'HEAD', theirsLabel: 'x', ours: 'a', theirs: 'b', startLine: 2, endLine: 6 },
        { index: 1, oursLabel: 'HEAD', theirsLabel: 'x', ours: 'c', theirs: 'd', startLine: 8, endLine: 12 },
      ],
      versions: { base: null, ours: 'top\na\nkeep\nc\nend', theirs: 'top\nb\nkeep\nd\nend' },
      worktree: 'top\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x\nkeep\n<<<<<<< HEAD\nc\n=======\nd\n>>>>>>> x\nend',
    })
    const l = buildConflictLayout(r)
    const c = {
      source: { ours: ['top', 'a', 'keep', 'c', 'end'], theirs: ['top', 'b', 'keep', 'd', 'end'] },
    }
    let draft = buildConflictDraft(r, l)
    draft = toggleBlockSide(draft, 0, 'ours', c)
    expect(draft.blocks[1].startLine).toBe(3)
    draft = toggleBlockSide(draft, 1, 'theirs', c)
    expect(textOfLines(draft.lines)).toBe('top\na\nkeep\nd\nend')
  })

  it('keeps adjacent unresolved blocks in order when resolving the second one first', () => {
    const r = result({
      blocks: [
        { index: 0, oursLabel: 'HEAD', theirsLabel: 'x', ours: 'a', theirs: 'b', startLine: 1, endLine: 5 },
        { index: 1, oursLabel: 'HEAD', theirsLabel: 'x', ours: 'c', theirs: 'd', startLine: 6, endLine: 10 },
      ],
      versions: { base: null, ours: 'a\nc', theirs: 'b\nd' },
      worktree: '<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x\n<<<<<<< HEAD\nc\n=======\nd\n>>>>>>> x',
    })
    const l = buildConflictLayout(r)
    const c = { source: { ours: ['a', 'c'], theirs: ['b', 'd'] } }
    let draft = buildConflictDraft(r, l)
    expect(draft.blocks.map((b) => [b.startLine, b.endLine])).toEqual([
      [0, 1],
      [1, 2],
    ])
    draft = toggleBlockSide(draft, 1, 'theirs', c)
    expect(draft.blocks[0].startLine).toBe(0)
    expect(draft.blocks[0].endLine).toBe(1)
    expect(draft.blocks[1].startLine).toBe(1)
    expect(draft.blocks[1].endLine).toBe(2)
    draft = toggleBlockSide(draft, 0, 'ours', c)
    expect(textOfLines(draft.lines)).toBe('a\nd')
  })

  it('turns a block custom when the output text is edited and clears ticks', () => {
    let draft = buildConflictDraft(result(), layout)
    draft = toggleBlockSide(draft, 0, 'theirs', ctx)
    expect(draft.blocks[0].startLine).toBe(1)
    expect(draft.blocks[0].endLine).toBe(2)
    const offsets = lineStartOffsets(draft.lines)
    const insertAt = offsets[1] + 'const a = 2'.length
    draft = applyEditorChange(draft, { from: insertAt, to: insertAt, insert: ' + 1' })
    expect(draft.blocks[0].resolution).toBe('custom')
    expect(draft.blocks[0].runs).toEqual([])
    expect(draft.lines[1]).toBe('const a = 2 + 1')
  })

  it('fills an empty unresolved slot when typing at its position', () => {
    let draft = buildConflictDraft(result(), layout)
    const offsets = lineStartOffsets(draft.lines)
    const at = offsets[1]
    draft = applyEditorChange(draft, { from: at, to: at, insert: 'const merged = 3\n' })
    expect(draft.blocks[0].resolution).toBe('custom')
    expect(textOfLines(draft.lines)).toBe(
      'import x\nconst merged = 3\n\nfunction f() {\n  return 1\n}\ntail',
    )
    draft = toggleBlockSide(draft, 0, 'ours', ctx)
    expect(textOfLines(draft.lines)).toBe('import x\nconst a = 1\nfunction f() {\n  return 1\n}\ntail')
  })

  it('keeps unresolved slots mapped when context above is edited', () => {
    let draft = buildConflictDraft(result(), layout)
    draft = applyEditorChange(draft, { from: 0, to: 0, insert: '// header\n' })
    expect(draft.blocks[0].resolution).toBe('unresolved')
    expect(draft.blocks[0].startLine).toBe(2)
    expect(unresolvedCount(draft)).toBe(1)
  })

  it('toggles a whole side across every conflict in the file', () => {
    const r = result({
      blocks: [
        { index: 0, oursLabel: 'HEAD', theirsLabel: 'x', ours: 'a', theirs: 'b', startLine: 2, endLine: 6 },
        { index: 1, oursLabel: 'HEAD', theirsLabel: 'x', ours: 'c', theirs: 'd', startLine: 8, endLine: 12 },
      ],
      versions: { base: null, ours: 'top\na\nkeep\nc\nend', theirs: 'top\nb\nkeep\nd\nend' },
      worktree: 'top\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x\nkeep\n<<<<<<< HEAD\nc\n=======\nd\n>>>>>>> x\nend',
    })
    const l = buildConflictLayout(r)
    const c = {
      source: { ours: ['top', 'a', 'keep', 'c', 'end'], theirs: ['top', 'b', 'keep', 'd', 'end'] },
    }
    let draft = buildConflictDraft(r, l)
    expect(sideSelectionState(draft, 'ours')).toBe('none')

    draft = toggleBlockSide(draft, 0, 'ours', c)
    expect(sideSelectionState(draft, 'ours')).toBe('partial')

    draft = toggleFileSide(draft, 'ours', c)
    expect(sideSelectionState(draft, 'ours')).toBe('all')
    expect(draft.blocks.every((b) => b.resolution === 'selected')).toBe(true)
    expect(textOfLines(draft.lines)).toBe('top\na\nkeep\nc\nend')

    draft = toggleFileSide(draft, 'ours', c)
    expect(sideSelectionState(draft, 'ours')).toBe('none')
    expect(unresolvedCount(draft)).toBe(2)
  })

  it('inserts conflict marker chunks for unresolved blocks only', () => {
    const r = result({
      blocks: [
        { index: 0, oursLabel: 'HEAD', theirsLabel: 'x', ours: 'a', theirs: 'b', startLine: 2, endLine: 6 },
        { index: 1, oursLabel: 'HEAD', theirsLabel: 'x', ours: 'c', theirs: 'd', startLine: 8, endLine: 12 },
      ],
      versions: { base: null, ours: 'top\na\nkeep\nc\nend', theirs: 'top\nb\nkeep\nd\nend' },
      worktree: 'top\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x\nkeep\n<<<<<<< HEAD\nc\n=======\nd\n>>>>>>> x\nend',
    })
    const l = buildConflictLayout(r)
    const c = {
      source: { ours: ['top', 'a', 'keep', 'c', 'end'], theirs: ['top', 'b', 'keep', 'd', 'end'] },
    }
    let draft = buildConflictDraft(r, l)
    draft = toggleBlockSide(draft, 1, 'ours', c)
    draft = insertConflictChunks(draft, r.blocks, c)
    expect(draft.blocks.map((b) => b.resolution)).toEqual(['custom', 'selected'])
    expect(unresolvedCount(draft)).toBe(0)
    expect(textOfLines(draft.lines)).toBe(
      'top\n<<<<<<< HEAD\na\n=======\nb\n>>>>>>> x\nkeep\nc\nend',
    )
  })
})
