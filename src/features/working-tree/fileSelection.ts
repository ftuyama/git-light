import type { WorkingTreeFile } from '@/types/git'

/** A file row is unique by path *and* side (a file can be staged and modified at once). */
export function fileSelectionKey(file: Pick<WorkingTreeFile, 'path' | 'staged'>): string {
  return `${file.staged ? 'staged' : 'unstaged'}:${file.path}`
}

/** Keys from the anchor row to the clicked row in display order, or null if either is hidden. */
export function selectionRangeKeys(
  files: WorkingTreeFile[],
  anchorKey: string,
  targetKey: string,
): string[] | null {
  const anchorIndex = files.findIndex((file) => fileSelectionKey(file) === anchorKey)
  const targetIndex = files.findIndex((file) => fileSelectionKey(file) === targetKey)
  if (anchorIndex < 0 || targetIndex < 0) return null
  const start = Math.min(anchorIndex, targetIndex)
  const end = Math.max(anchorIndex, targetIndex)
  return files.slice(start, end + 1).map(fileSelectionKey)
}
