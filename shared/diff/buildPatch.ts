import type { DiffHunk, DiffLine } from '@shared/git/models'

export interface PatchFileInfo {
  /** Renamed-from path, when the diff spans a rename. */
  oldPath?: string
  /** The patch creates the file (`--- /dev/null`). */
  newFile?: boolean
  /** The patch deletes the file (`+++ /dev/null`). */
  deletedFile?: boolean
  /** File mode reported by git (e.g. 100644); defaults to 100644. */
  fileMode?: number
  /** Diff content uses CRLF; body lines get their `\r` back. */
  crlf?: boolean
}

/** Builds a unified diff patch for `git apply --cached`. */
function buildPatch(path: string, hunks: DiffHunk[], info: PatchFileInfo = {}): string {
  const aPath = info.oldPath ?? path
  const eol = info.crlf ? '\r' : ''
  let out = `diff --git a/${aPath} b/${path}\n`
  if (info.newFile) {
    out += `new file mode ${info.fileMode || 100644}\n`
  } else if (info.deletedFile) {
    out += `deleted file mode ${info.fileMode || 100644}\n`
  }
  out += info.newFile ? '--- /dev/null\n' : `--- a/${aPath}\n`
  out += info.deletedFile ? '+++ /dev/null\n' : `+++ b/${path}\n`
  for (const hunk of hunks) {
    out += formatHunk(hunk, eol)
  }
  return out
}

export function buildPatchFromHunk(
  path: string,
  hunk: DiffHunk,
  info?: PatchFileInfo,
): string {
  return buildPatch(path, [hunk], info)
}

/** Builds a patch containing only the selected change lines (plus bridging context). */
export function buildPatchFromHunkLines(
  path: string,
  hunk: DiffHunk,
  lineIndices: number[],
  info?: PatchFileInfo,
): string {
  const subset = subsetHunkLines(hunk, lineIndices)
  return buildPatch(path, [subset], info)
}

function formatHunk(hunk: DiffHunk, eol = ''): string {
  const clean = (s: string): string => (s.endsWith('\r') ? s.slice(0, -1) : s)
  let out = `${clean(hunk.header)}\n`
  for (const line of hunk.lines) {
    const content = clean(line.content)
    if (line.type === 'meta') {
      out += `${content}\n`
    } else if (line.type === 'add') {
      out += `+${content}${eol}\n`
    } else if (line.type === 'del') {
      out += `-${content}${eol}\n`
    } else {
      out += ` ${content}${eol}\n`
    }
  }
  return out
}

function subsetHunkLines(hunk: DiffHunk, lineIndices: number[]): DiffHunk {
  if (lineIndices.length === 0) {
    throw new Error('No lines selected for partial staging')
  }

  const sorted = [...lineIndices].sort((a, b) => a - b)
  const min = sorted[0]
  const max = sorted[sorted.length - 1]
  const selected = new Set(lineIndices)
  const { start, end } = extendRangeWithContext(hunk, min, max)

  const lines: DiffLine[] = []
  let lastIncluded = -1
  for (let i = start; i <= end; i++) {
    const line = hunk.lines[i]
    if (!line) continue
    if (line.type === 'meta') {
      // `\ No newline at end of file` belongs to the line above it: keep it
      // only when that line survived the selection.
      if (lastIncluded === i - 1) lines.push(line)
    } else if (line.type === 'context' || selected.has(i)) {
      lines.push(line)
      lastIncluded = i
    }
  }
  // A trailing meta line sits just past the extended range, so it needs its
  // own check against the last line that made it into the subset.
  const afterRange = hunk.lines[end + 1]
  if (afterRange?.type === 'meta' && lastIncluded === end) {
    lines.push(afterRange)
  }

  if (lines.length === 0) {
    throw new Error('No stageable lines in selection')
  }

  return recalculateHunkHeader(lines)
}

const MAX_CONTEXT_LINES = 3

function extendRangeWithContext(
  hunk: DiffHunk,
  min: number,
  max: number,
): { start: number; end: number } {
  let start = min
  let end = max

  let leadingContext = 0
  while (
    start > 0 &&
    hunk.lines[start - 1]?.type === 'context' &&
    leadingContext < MAX_CONTEXT_LINES
  ) {
    start--
    leadingContext++
  }

  let trailingContext = 0
  while (
    end < hunk.lines.length - 1 &&
    hunk.lines[end + 1]?.type === 'context' &&
    trailingContext < MAX_CONTEXT_LINES
  ) {
    end++
    trailingContext++
  }

  return { start, end }
}

function recalculateHunkHeader(lines: DiffLine[]): DiffHunk {
  let oldLines = 0
  let newLines = 0
  for (const line of lines) {
    if (line.type === 'context' || line.type === 'del') oldLines++
    if (line.type === 'context' || line.type === 'add') newLines++
  }

  const { oldStart, newStart } = hunkStart(lines)
  const header = `@@ -${oldStart},${oldLines} +${newStart},${newLines} @@`

  return {
    header,
    oldStart,
    oldLines,
    newStart,
    newLines,
    lines,
  }
}

function hunkStart(lines: DiffLine[]): { oldStart: number; newStart: number } {
  for (const line of lines) {
    if (line.type === 'context' || line.type === 'del') {
      if (line.oldLine != null) {
        return { oldStart: line.oldLine, newStart: line.newLine ?? line.oldLine }
      }
    }
  }
  for (const line of lines) {
    if (line.type === 'add' && line.newLine != null) {
      // A zero-length old range starts at the line *before* the insertion;
      // inserting at the very top of the file starts at 0 (`-0,0`).
      return { oldStart: line.newLine - 1, newStart: line.newLine }
    }
  }
  return { oldStart: 1, newStart: 1 }
}
