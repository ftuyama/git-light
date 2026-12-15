import type { ConflictResult } from '@shared/git/models'

export type ConflictSide = 'ours' | 'theirs'

export interface ConflictCell {
  side: ConflictSide
  lineNumber: number
  text: string
  conflictIndex: number | null
}

export interface ConflictRow {
  key: string
  left: ConflictCell | null
  right: ConflictCell | null
  conflictIndex: number | null
}

export interface ConflictRegion {
  ours: number[]
  theirs: number[]
}

export interface ConflictLayout {
  rows: ConflictRow[]
  regions: ConflictRegion[]
  oursLineCount: number
  theirsLineCount: number
}

export interface SelectionRun {
  side: ConflictSide
  lines: number[]
}

export type BlockResolution = 'unresolved' | 'selected' | 'custom'

export interface DraftBlock {
  index: number
  resolution: BlockResolution
  runs: SelectionRun[]
  /** Half-open line range in `ConflictDraft.lines`. */
  startLine: number
  endLine: number
  source: ConflictRegion
}

export interface ConflictDraft {
  lines: string[]
  blocks: DraftBlock[]
  dirty: boolean
}

export interface EditorChange {
  from: number
  to: number
  insert: string
}

function normalize(text: string): string {
  return text.replace(/\r\n/g, '\n')
}

/** Lines as displayed in a source pane; a trailing newline isn't an extra row. */
export function sourceLines(text: string | null): string[] {
  if (!text) return []
  const lines = normalize(text).split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

export function worktreeLines(text: string): string[] {
  return normalize(text).split('\n')
}

/** LCS alignment of two line ranges; large unrelated ranges fall back to row pairing. */
function alignLines(
  left: { lines: string[]; start: number; side: ConflictSide },
  right: { lines: string[]; start: number; side: ConflictSide },
): ConflictRow[] {
  const a = left.lines
  const b = right.lines
  const rows: ConflictRow[] = []
  let prefix = 0
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) {
    rows.push(contextRow(left, right, prefix, prefix, prefix))
    prefix++
  }
  let suffix = 0
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++
  }
  const aMid = a.slice(prefix, a.length - suffix)
  const bMid = b.slice(prefix, b.length - suffix)
  const midRows = alignMiddle(left, right, aMid, bMid, prefix)
  rows.push(...midRows)
  for (let i = 0; i < suffix; i++) {
    const ai = a.length - suffix + i
    const bi = b.length - suffix + i
    rows.push(contextRow(left, right, ai, bi, prefix + aMid.length + i))
  }
  return rows
}

function contextRow(
  left: { lines: string[]; start: number },
  right: { lines: string[]; start: number },
  ai: number,
  bi: number,
  _ordinal: number,
): ConflictRow {
  return {
    key: `ctx-${left.start + ai}-${right.start + bi}`,
    left: {
      side: 'ours',
      lineNumber: left.start + ai + 1,
      text: left.lines[ai],
      conflictIndex: null,
    },
    right: {
      side: 'theirs',
      lineNumber: right.start + bi + 1,
      text: right.lines[bi],
      conflictIndex: null,
    },
    conflictIndex: null,
  }
}

function alignMiddle(
  left: { lines: string[]; start: number },
  right: { lines: string[]; start: number },
  a: string[],
  b: string[],
  offset: number,
): ConflictRow[] {
  const rows: ConflictRow[] = []
  const n = a.length
  const m = b.length
  if (n === 0 && m === 0) return rows
  if (n === 0) {
    for (let j = 0; j < m; j++) rows.push(singleRow(left, right, null, offset + j))
    return rows
  }
  if (m === 0) {
    for (let i = 0; i < n; i++) rows.push(singleRow(left, right, offset + i, null))
    return rows
  }

  // A complete LCS table is fast for the usual small context gaps. Huge,
  // unrelated gaps are rare; pairing them row by row keeps memory bounded.
  if (n * m > 4_000_000) {
    const count = Math.max(n, m)
    for (let k = 0; k < count; k++) {
      rows.push(
        singleRow(
          left,
          right,
          k < n ? offset + k : null,
          k < m ? offset + k : null,
        ),
      )
    }
    return rows
  }

  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] =
        a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }

  const matches: Array<[number, number]> = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      matches.push([i, j])
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i++
    } else {
      j++
    }
  }

  let ai = 0
  let bi = 0
  for (const [mi, mj] of matches) {
    pushChangedRows(rows, left, right, a, b, ai, mi, bi, mj, offset)
    rows.push({
      key: `ctx-${left.start + mi}-${right.start + mj}`,
      left: {
        side: 'ours',
        lineNumber: left.start + mi + 1,
        text: a[mi],
        conflictIndex: null,
      },
      right: {
        side: 'theirs',
        lineNumber: right.start + mj + 1,
        text: b[mj],
        conflictIndex: null,
      },
      conflictIndex: null,
    })
    ai = mi + 1
    bi = mj + 1
  }
  pushChangedRows(rows, left, right, a, b, ai, n, bi, m, offset)
  return rows
}

function pushChangedRows(
  rows: ConflictRow[],
  left: { lines: string[]; start: number },
  right: { lines: string[]; start: number },
  _a: string[],
  _b: string[],
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
  offset: number,
): void {
  const count = Math.max(aEnd - aStart, bEnd - bStart)
  for (let k = 0; k < count; k++) {
    const ai = aStart + k < aEnd ? offset + aStart + k : null
    const bi = bStart + k < bEnd ? offset + bStart + k : null
    rows.push(
      singleRow(
        left,
        right,
        ai,
        bi,
        true,
      ),
    )
  }
}

function singleRow(
  left: { lines: string[]; start: number },
  right: { lines: string[]; start: number },
  ai: number | null,
  bi: number | null,
  _changed = false,
): ConflictRow {
  return {
    key: `gap-${ai ?? 'x'}-${bi ?? 'y'}-${left.start}-${right.start}`,
    left:
      ai === null
        ? null
        : {
            side: 'ours',
            lineNumber: left.start + ai + 1,
            text: left.lines[ai],
            conflictIndex: null,
          },
    right:
      bi === null
        ? null
        : {
            side: 'theirs',
            lineNumber: right.start + bi + 1,
            text: right.lines[bi],
            conflictIndex: null,
          },
    conflictIndex: null,
  }
}

interface LocatedRange {
  start: number
  end: number
}

function lineMatchesAt(lines: string[], at: number, needle: string[]): boolean {
  if (at < 0 || at + needle.length > lines.length) return false
  for (let k = 0; k < needle.length; k++) {
    if (lines[at + k] !== needle[k]) return false
  }
  return true
}

function contextScore(
  lines: string[],
  start: number,
  length: number,
  before: string[],
  after: string[],
): number {
  let score = 0
  for (let k = 0; k < before.length; k++) {
    const index = start - before.length + k
    if (index >= 0 && lines[index] === before[k]) score++
  }
  for (let k = 0; k < after.length; k++) {
    const index = start + length + k
    if (index < lines.length && lines[index] === after[k]) score++
  }
  return score
}

type LineIndex = Map<string, number[]>

function buildLineIndex(lines: string[]): LineIndex {
  const index: LineIndex = new Map()
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const positions = index.get(line)
    if (positions) positions.push(i)
    else index.set(line, [i])
  }
  return index
}

function firstPositionAtOrAfter(positions: number[], cursor: number): number {
  let low = 0
  let high = positions.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (positions[mid] < cursor) low = mid + 1
    else high = mid
  }
  return low
}

function locateBlockRange(
  lines: string[],
  index: LineIndex,
  blockLines: string[],
  cursor: number,
  before: string[],
  after: string[],
): LocatedRange | null {
  let best: LocatedRange | null = null
  let bestScore = -1
  const consider = (at: number): void => {
    if (!lineMatchesAt(lines, at, blockLines)) return
    const score = contextScore(lines, at, blockLines.length, before, after)
    if (score > bestScore) {
      best = { start: at, end: at + blockLines.length }
      bestScore = score
    }
  }
  if (blockLines.length === 0) {
    for (let at = cursor; at <= lines.length; at++) consider(at)
    return best
  }
  const positions = index.get(blockLines[0])
  if (!positions) return null
  for (let i = firstPositionAtOrAfter(positions, cursor); i < positions.length; i++) {
    consider(positions[i])
  }
  return best
}

function splitBlockText(text: string): string[] {
  if (!text) return []
  const lines = normalize(text).split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

function conflictRows(
  left: { lines: string[] },
  right: { lines: string[] },
  rangeA: LocatedRange | null,
  rangeB: LocatedRange | null,
  blockIndex: number,
): ConflictRow[] {
  const a = rangeA ? left.lines.slice(rangeA.start, rangeA.end) : []
  const b = rangeB ? right.lines.slice(rangeB.start, rangeB.end) : []
  const count = Math.max(a.length, b.length)
  const rows: ConflictRow[] = []
  for (let k = 0; k < count; k++) {
    rows.push({
      key: `conflict-${blockIndex}-${k}`,
      left:
        rangeA && k < a.length
          ? {
              side: 'ours',
              lineNumber: rangeA.start + k + 1,
              text: a[k],
              conflictIndex: blockIndex,
            }
          : null,
      right:
        rangeB && k < b.length
          ? {
              side: 'theirs',
              lineNumber: rangeB.start + k + 1,
              text: b[k],
              conflictIndex: blockIndex,
            }
          : null,
      conflictIndex: blockIndex,
    })
  }
  return rows
}

/**
 * Aligns the two full stage versions. Conflict ranges are located in each
 * side so they render opposite each other; the gaps between them are diffed.
 */
export function buildConflictLayout(
  result: Pick<ConflictResult, 'blocks' | 'versions' | 'worktree'>,
): ConflictLayout {
  const ours = sourceLines(result.versions.ours)
  const theirs = sourceLines(result.versions.theirs)
  const oursIndex = buildLineIndex(ours)
  const theirsIndex = buildLineIndex(theirs)
  const worktree = result.worktree ? worktreeLines(result.worktree) : []
  const located: Array<{ ours: LocatedRange | null; theirs: LocatedRange | null }> = []
  let cursorA = 0
  let cursorB = 0

  for (const block of result.blocks) {
    const before = worktree.slice(Math.max(0, block.startLine - 4), block.startLine - 1)
    const after = worktree.slice(block.endLine, Math.min(worktree.length, block.endLine + 3))
    const rangeA = locateBlockRange(
      ours,
      oursIndex,
      splitBlockText(block.ours),
      cursorA,
      before,
      after,
    )
    const rangeB = locateBlockRange(
      theirs,
      theirsIndex,
      splitBlockText(block.theirs),
      cursorB,
      before,
      after,
    )
    located.push({ ours: rangeA, theirs: rangeB })
    if (rangeA) cursorA = rangeA.end
    if (rangeB) cursorB = rangeB.end
  }

  const rows: ConflictRow[] = []
  const regions: ConflictRegion[] = []
  let prevA = 0
  let prevB = 0
  result.blocks.forEach((_block, blockIndex) => {
    const a = located[blockIndex].ours ?? { start: cursorA, end: cursorA }
    const b = located[blockIndex].theirs ?? { start: cursorB, end: cursorB }
    rows.push(
      ...alignLines(
        { lines: ours.slice(prevA, a.start), start: prevA, side: 'ours' },
        { lines: theirs.slice(prevB, b.start), start: prevB, side: 'theirs' },
      ),
    )
    rows.push(...conflictRows({ lines: ours }, { lines: theirs }, a, b, blockIndex))
    regions.push({
      ours: rangeNumbers(a),
      theirs: rangeNumbers(b),
    })
    prevA = a.end
    prevB = b.end
  })
  rows.push(
    ...alignLines(
      { lines: ours.slice(prevA), start: prevA, side: 'ours' },
      { lines: theirs.slice(prevB), start: prevB, side: 'theirs' },
    ),
  )

  return { rows, regions, oursLineCount: ours.length, theirsLineCount: theirs.length }
}

function rangeNumbers(range: LocatedRange): number[] {
  const numbers: number[] = []
  for (let i = range.start; i < range.end; i++) numbers.push(i + 1)
  return numbers
}

/** Builds the editable Output model from the working-tree file. */
export function buildConflictDraft(
  result: Pick<ConflictResult, 'blocks' | 'worktree'>,
  layout: ConflictLayout,
): ConflictDraft {
  const lines = result.worktree ? worktreeLines(result.worktree) : []
  if (!result.blocks.length) {
    return {
      lines,
      blocks: [],
      dirty: false,
    }
  }

  const output: string[] = []
  const blocks: DraftBlock[] = []
  let cursor = 0
  for (const block of result.blocks) {
    const markerStart = Math.max(cursor, block.startLine - 1)
    const markerEnd = Math.max(markerStart, block.endLine)
    output.push(...lines.slice(cursor, markerStart))
    const startLine = output.length
    output.push('')
    blocks.push({
      index: block.index,
      resolution: 'unresolved',
      runs: [],
      startLine,
      endLine: startLine + 1,
      source: layout.regions[block.index] ?? { ours: [], theirs: [] },
    })
    cursor = markerEnd
  }
  output.push(...lines.slice(cursor))

  return { lines: output, blocks, dirty: false }
}

function allSelected(runs: SelectionRun[], side: ConflictSide, lineNumbers: number[]): boolean {
  if (lineNumbers.length === 0) return false
  const selected = new Set(runs.filter((r) => r.side === side).flatMap((r) => r.lines))
  return lineNumbers.every((n) => selected.has(n))
}

function isBlockSideFullySelected(block: DraftBlock, side: ConflictSide): boolean {
  return block.resolution !== 'custom' && allSelected(block.runs, side, block.source[side])
}

export function isSideFullySelected(
  draft: ConflictDraft,
  blockIndex: number,
  side: ConflictSide,
): boolean {
  const block = draft.blocks[blockIndex]
  return block ? isBlockSideFullySelected(block, side) : false
}

export type SideSelectionState = 'none' | 'partial' | 'all'

function hasBlockSideSelection(block: DraftBlock, side: ConflictSide): boolean {
  if (block.resolution === 'custom') return false
  return block.runs.some((run) => run.side === side && run.lines.length > 0)
}

export function sideSelectionState(
  draft: ConflictDraft,
  side: ConflictSide,
): SideSelectionState {
  let selectable = 0
  let selected = false
  let all = true
  for (const block of draft.blocks) {
    if (!block.source[side].length) continue
    selectable++
    if (isBlockSideFullySelected(block, side)) {
      selected = true
    } else {
      all = false
      if (hasBlockSideSelection(block, side)) selected = true
    }
  }
  if (!selectable || !selected) return 'none'
  return all ? 'all' : 'partial'
}

export function isLineSelected(
  draft: ConflictDraft,
  blockIndex: number,
  side: ConflictSide,
  lineNumber: number,
): boolean {
  const block = draft.blocks[blockIndex]
  return Boolean(block?.runs.some((r) => r.side === side && r.lines.includes(lineNumber)))
}

function emptyRuns(runs: SelectionRun[]): SelectionRun[] {
  return runs.filter((run) => run.lines.length > 0)
}

function selectedLinesForBlock(
  runs: SelectionRun[],
  sources: { ours: string[]; theirs: string[] },
): string[] {
  const out: string[] = []
  for (const run of runs) {
    for (const lineNumber of run.lines) {
      out.push(sources[run.side][lineNumber - 1] ?? '')
    }
  }
  return out
}

interface DraftContext {
  source: { ours: string[]; theirs: string[] }
}

function rewriteBlock(
  draft: ConflictDraft,
  blockIndex: number,
  resolution: BlockResolution,
  runs: SelectionRun[],
  ctx: DraftContext,
  linesOverride?: string[],
): ConflictDraft {
  const blocks = draft.blocks.map((b) => ({ ...b, runs: b.runs.map((r) => ({ ...r, lines: [...r.lines] })) }))
  const block = blocks[blockIndex]
  if (!block) return draft
  const newLines =
    linesOverride ?? (resolution === 'selected' ? selectedLinesForBlock(runs, ctx.source) : [''])
  const out = [...draft.lines]
  out.splice(block.startLine, block.endLine - block.startLine, ...newLines)
  const delta = newLines.length - (block.endLine - block.startLine)
  block.resolution = resolution
  block.runs = resolution === 'selected' ? emptyRuns(runs) : []
  const oldEnd = block.endLine
  block.endLine = block.startLine + newLines.length
  for (const other of blocks) {
    if (other.index <= block.index) continue
    if (other.startLine >= oldEnd) {
      other.startLine += delta
      other.endLine += delta
    }
  }
  return { lines: out, blocks, dirty: true }
}

interface ToggleOptions {
  source: { ours: string[]; theirs: string[] }
}

/** Ticks or unticks a whole side of a conflict (the header checkbox). */
export function toggleBlockSide(
  draft: ConflictDraft,
  blockIndex: number,
  side: ConflictSide,
  ctx: ToggleOptions,
): ConflictDraft {
  const block = draft.blocks[blockIndex]
  if (!block) return draft
  const all = block.source[side]
  if (!all.length) return draft
  const wasCustom = block.resolution === 'custom'
  const already = !wasCustom && allSelected(block.runs, side, all)
  let runs: SelectionRun[]
  if (already) {
    const remove = new Set(all)
    runs = block.runs
      .map((r) =>
        r.side === side ? { ...r, lines: r.lines.filter((n) => !remove.has(n)) } : r,
      )
      .filter((r) => r.lines.length > 0)
  } else {
    const selected = new Set(
      wasCustom
        ? []
        : block.runs.filter((r) => r.side === side).flatMap((r) => r.lines),
    )
    const missing = all.filter((n) => !selected.has(n))
    runs = wasCustom ? [{ side, lines: missing }] : [...block.runs, { side, lines: missing }]
  }
  const resolution = runs.length ? 'selected' : 'unresolved'
  return rewriteBlock(draft, blockIndex, resolution, runs, ctx)
}

/** Ticks or unticks a whole side across every conflict in the file (the pane header checkbox). */
export function toggleFileSide(
  draft: ConflictDraft,
  side: ConflictSide,
  ctx: ToggleOptions,
): ConflictDraft {
  if (!draft.blocks.some((block) => block.source[side].length)) return draft
  const clearing = sideSelectionState(draft, side) === 'all'
  let next = draft
  for (let index = 0; index < next.blocks.length; index++) {
    const block = next.blocks[index]
    if (!block.source[side].length) continue
    if (!clearing && isBlockSideFullySelected(block, side)) continue
    next = toggleBlockSide(next, index, side, ctx)
  }
  return next
}

/** Ticks or unticks one source line. */
export function toggleBlockLine(
  draft: ConflictDraft,
  blockIndex: number,
  side: ConflictSide,
  lineNumber: number,
  ctx: ToggleOptions,
): ConflictDraft {
  const block = draft.blocks[blockIndex]
  if (!block || !block.source[side].includes(lineNumber)) return draft
  const wasCustom = block.resolution === 'custom'
  const existing = wasCustom
    ? null
    : block.runs.find((r) => r.side === side && r.lines.includes(lineNumber))
  let runs: SelectionRun[]
  if (existing) {
    runs = block.runs
      .map((r) => {
        if (r.side !== side || !r.lines.includes(lineNumber)) return r
        return { ...r, lines: r.lines.filter((n) => n !== lineNumber) }
      })
      .filter((r) => r.lines.length > 0)
  } else if (wasCustom) {
    runs = [{ side, lines: [lineNumber] }]
  } else {
    const last = block.runs[block.runs.length - 1]
    if (
      last &&
      last.side === side &&
      last.lines[last.lines.length - 1] + 1 === lineNumber
    ) {
      runs = [
        ...block.runs.slice(0, -1),
        { ...last, lines: [...last.lines, lineNumber] },
      ]
    } else {
      runs = [...block.runs, { side, lines: [lineNumber] }]
    }
  }
  return rewriteBlock(
    draft,
    blockIndex,
    runs.length ? 'selected' : 'unresolved',
    runs,
    ctx,
  )
}

/** Replaces a block with only one side, e.g. the "Use A only" menu action. */
export function useOnlyBlockSide(
  draft: ConflictDraft,
  blockIndex: number,
  side: ConflictSide,
  ctx: ToggleOptions,
): ConflictDraft {
  const block = draft.blocks[blockIndex]
  if (!block) return draft
  const lines = [...block.source[side]]
  return rewriteBlock(
    draft,
    blockIndex,
    'selected',
    lines.length ? [{ side, lines }] : [],
    ctx,
  )
}

export function useBothBlockSides(
  draft: ConflictDraft,
  blockIndex: number,
  ctx: ToggleOptions,
): ConflictDraft {
  const block = draft.blocks[blockIndex]
  if (!block) return draft
  const runs: SelectionRun[] = []
  if (block.source.ours.length) runs.push({ side: 'ours', lines: [...block.source.ours] })
  if (block.source.theirs.length) runs.push({ side: 'theirs', lines: [...block.source.theirs] })
  if (!runs.length) return draft
  return rewriteBlock(draft, blockIndex, 'selected', runs, ctx)
}

export function clearBlock(draft: ConflictDraft, blockIndex: number, ctx: ToggleOptions): ConflictDraft {
  const block = draft.blocks[blockIndex]
  if (!block || (block.resolution === 'unresolved' && block.runs.length === 0)) return draft
  return rewriteBlock(draft, blockIndex, 'unresolved', [], ctx)
}

export interface ConflictChunkLabels {
  oursLabel: string
  theirsLabel: string
}

/** Replaces every unresolved block with standard conflict marker chunks. */
export function insertConflictChunks(
  draft: ConflictDraft,
  labels: ConflictChunkLabels[],
  ctx: DraftContext,
): ConflictDraft {
  let next = draft
  for (let index = 0; index < next.blocks.length; index++) {
    const block = next.blocks[index]
    if (!block || block.resolution !== 'unresolved') continue
    const label = labels[block.index]
    const ours = block.source.ours.map((n) => ctx.source.ours[n - 1] ?? '')
    const theirs = block.source.theirs.map((n) => ctx.source.theirs[n - 1] ?? '')
    const lines = [
      `<<<<<<< ${label?.oursLabel ?? 'HEAD'}`,
      ...ours,
      '=======',
      ...theirs,
      `>>>>>>> ${label?.theirsLabel ?? 'incoming'}`,
    ]
    next = rewriteBlock(next, index, 'custom', [], ctx, lines)
  }
  return next
}

export function unresolvedCount(draft: ConflictDraft): number {
  return draft.blocks.filter((b) => b.resolution === 'unresolved').length
}

export function textOfLines(lines: string[]): string {
  return lines.join('\n')
}

export function lineStartOffsets(lines: string[]): number[] {
  const offsets: number[] = []
  let offset = 0
  for (const line of lines) {
    offsets.push(offset)
    offset += line.length + 1
  }
  offsets.push(lines.length ? offset - 1 : 0)
  return offsets
}

function lineIndexAtOffset(text: string, offset: number): number {
  let line = 0
  const end = Math.max(0, Math.min(offset, text.length))
  for (let i = 0; i < end; i++) if (text.charCodeAt(i) === 10) line++
  return line
}

/**
 * Applies a direct Output edit. Any conflict range the edit touches becomes a
 * custom resolution and loses its source ticks.
 */
export function applyEditorChange(draft: ConflictDraft, change: EditorChange): ConflictDraft {
  const oldText = textOfLines(draft.lines)
  const offsets = lineStartOffsets(draft.lines)
  const from = Math.max(0, Math.min(change.from, oldText.length))
  const to = Math.max(from, Math.min(change.to, oldText.length))
  const newText = oldText.slice(0, from) + change.insert + oldText.slice(to)
  const newLines = newText.split('\n')
  const delta = change.insert.length - (to - from)

  const blocks = draft.blocks.map((block) => {
    const blockFrom = offsets[block.startLine]
    const blockTo = offsets[block.endLine]
    let overlaps = from < blockTo && to > blockFrom
    if (
      !overlaps &&
      block.resolution === 'unresolved' &&
      from === to &&
      from >= blockFrom &&
      from < blockTo
    ) {
      overlaps = true
    }

    let newFrom: number
    let newTo: number
    if (overlaps) {
      newFrom = blockFrom < from ? blockFrom : from
      newTo = blockTo > to ? blockTo + delta : from + change.insert.length
      if (newTo < newFrom) newTo = newFrom
    } else if (to <= blockFrom) {
      newFrom = blockFrom + delta
      newTo = blockTo + delta
    } else {
      newFrom = blockFrom
      newTo = blockTo
    }

    return {
      ...block,
      startLine: lineIndexAtOffset(newText, newFrom),
      endLine: lineIndexAtOffset(newText, newTo),
      resolution: overlaps ? ('custom' as const) : block.resolution,
      runs: overlaps ? [] : block.runs,
    }
  })

  return { lines: newLines, blocks, dirty: true }
}
