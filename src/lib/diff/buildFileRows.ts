import type { DiffHunk, DiffResult } from '@shared/git/models'
import type { UnifiedLine } from './buildUnifiedLines'
import type { SplitLineRow, SplitSide } from './buildSplitRows'

/**
 * Whole-file diff rows for the inline/split views. The hunk diff already
 * carries every changed line (old and new) plus the line numbers, so the full
 * new-side text is enough to rebuild the file: lines outside hunks are
 * context, and deleted lines are re-inserted at their anchor.
 */

interface HunkMeta {
  type: 'add' | 'context'
  hunkIndex: number
  lineIndex: number
}

interface DeletedLine {
  content: string
  oldLine: number | null
  hunkIndex: number
  lineIndex: number
}

interface FileHunks {
  newMeta: Map<number, HunkMeta>
  delsByAnchor: Map<number, DeletedLine[]>
}

function collectHunks(hunks: DiffHunk[]): FileHunks {
  const newMeta = new Map<number, HunkMeta>()
  const delsByAnchor = new Map<number, DeletedLine[]>()

  hunks.forEach((hunk, hunkIndex) => {
    let pending: DeletedLine[] = []
    const flush = (anchor: number): void => {
      if (pending.length === 0) return
      const list = delsByAnchor.get(anchor) ?? []
      list.push(...pending)
      delsByAnchor.set(anchor, list)
      pending = []
    }

    hunk.lines.forEach((line, lineIndex) => {
      if (line.type === 'del') {
        pending.push({
          content: line.content,
          oldLine: line.oldLine,
          hunkIndex,
          lineIndex,
        })
        return
      }
      if (line.type !== 'add' && line.type !== 'context') return
      if (line.newLine == null) return
      flush(line.newLine)
      newMeta.set(line.newLine, { type: line.type, hunkIndex, lineIndex })
    })

    flush(Math.max(1, hunk.newStart + hunk.newLines))
  })

  return { newMeta, delsByAnchor }
}

/** Splits the LF-normalized file text, dropping the trailing newline element. */
export function splitFileContent(content: string): string[] {
  const lines = content.split('\n')
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/**
 * New-side line count the hunks expect. When the text we received does not
 * reach it (bad encoding, a stale read) the caller falls back to the hunk view
 * instead of painting misaligned rows.
 */
function expectedNewLines(hunks: DiffHunk[]): number {
  let max = 0
  for (const hunk of hunks) {
    max = Math.max(max, hunk.newStart + hunk.newLines - 1)
  }
  return Math.max(0, max)
}

function fileLines(diff: DiffResult): string[] | null {
  if (diff.content == null) return null
  const lines = splitFileContent(diff.content)
  if (lines.length < expectedNewLines(diff.hunks)) return null
  return lines
}

function trailingDels(delsByAnchor: Map<number, DeletedLine[]>, from: number): DeletedLine[] {
  const anchors = [...delsByAnchor.keys()].filter((anchor) => anchor > from).sort((a, b) => a - b)
  return anchors.flatMap((anchor) => delsByAnchor.get(anchor)!)
}

/** Full file, one column: context lines plus inline add/del rows. */
export function buildFullUnifiedLines(diff: DiffResult): UnifiedLine[] | null {
  const lines = fileLines(diff)
  if (lines == null) return null
  const { newMeta, delsByAnchor } = collectHunks(diff.hunks)

  const rows: UnifiedLine[] = []
  let oldLine = 1

  const pushDel = (del: DeletedLine): void => {
    rows.push({
      key: `file-del-${del.hunkIndex}-${del.lineIndex}`,
      type: 'del',
      content: del.content,
      oldLine: del.oldLine,
      newLine: null,
      hunkIndex: del.hunkIndex,
      lineIndex: del.lineIndex,
    })
  }

  for (let n = 1; n <= lines.length; n++) {
    for (const del of delsByAnchor.get(n) ?? []) {
      pushDel(del)
      oldLine++
    }
    const meta = newMeta.get(n)
    const type = meta?.type === 'add' ? 'add' : 'context'
    rows.push({
      key: `file-line-${n}`,
      type,
      content: lines[n - 1],
      oldLine: type === 'context' ? oldLine : null,
      newLine: n,
      hunkIndex: meta?.hunkIndex ?? -1,
      lineIndex: meta?.lineIndex,
    })
    if (type === 'context') oldLine++
  }

  for (const del of trailingDels(delsByAnchor, lines.length)) pushDel(del)
  return rows
}

const emptySide = (): SplitSide => ({ lineNum: null, type: 'empty', content: '' })

/** Full file, two columns: deleted lines pair with their added counterparts. */
export function buildFullSplitRows(diff: DiffResult): SplitLineRow[] | null {
  const lines = fileLines(diff)
  if (lines == null) return null
  const { newMeta, delsByAnchor } = collectHunks(diff.hunks)

  const rows: SplitLineRow[] = []
  let oldLine = 1
  let n = 1

  while (n <= lines.length) {
    const dels = delsByAnchor.get(n) ?? []
    delsByAnchor.delete(n)
    const meta = newMeta.get(n)

    const adds: { newLine: number; meta: HunkMeta }[] = []
    let end = n
    while (end <= lines.length && newMeta.get(end)?.type === 'add') {
      adds.push({ newLine: end, meta: newMeta.get(end)! })
      end++
    }

    if (dels.length > 0 || adds.length > 0) {
      const count = Math.max(dels.length, adds.length)
      for (let i = 0; i < count; i++) {
        const del = dels[i]
        const add = adds[i]
        rows.push({
          kind: 'line',
          key: `file-${n}-${i}`,
          left: del
            ? { lineNum: del.oldLine, type: 'del', content: del.content }
            : emptySide(),
          right: add
            ? { lineNum: add.newLine, type: 'add', content: lines[add.newLine - 1] }
            : emptySide(),
          hunkIndex: del?.hunkIndex ?? add?.meta.hunkIndex ?? -1,
          leftLineIndex: del?.lineIndex,
          rightLineIndex: add?.meta.lineIndex,
        })
      }
      oldLine += dels.length
      if (adds.length > 0) {
        n = end
        continue
      }
    }

    // No adds: the current new line is context, shown after any deleted lines.
    rows.push({
      kind: 'line',
      key: `file-${n}`,
      left: { lineNum: oldLine, type: 'context', content: lines[n - 1] },
      right: { lineNum: n, type: 'context', content: lines[n - 1] },
      hunkIndex: meta?.hunkIndex ?? -1,
      leftLineIndex: meta?.lineIndex,
      rightLineIndex: meta?.lineIndex,
    })
    oldLine++
    n++
  }

  for (const del of trailingDels(delsByAnchor, lines.length)) {
    rows.push({
      kind: 'line',
      key: `file-del-${del.hunkIndex}-${del.lineIndex}`,
      left: { lineNum: del.oldLine, type: 'del', content: del.content },
      right: emptySide(),
      hunkIndex: del.hunkIndex,
      leftLineIndex: del.lineIndex,
    })
  }

  return rows
}
