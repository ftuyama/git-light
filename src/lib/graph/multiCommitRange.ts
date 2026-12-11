import type { Commit } from '@/types/git'

/** Tree hash of the empty tree; the base for diffing a repository's root commit. */
export const EMPTY_TREE_SHA = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'

export interface MultiCommitRange {
  fromSha: string
  toSha: string
}

/**
 * Range that aggregates a multi-commit selection: from the parent of the oldest
 * selected commit up to the newest. `commits` must be in graph order (newest
 * first), which is how the repository store keeps them.
 *
 * The range covers any commits between the selected ones too; for the usual
 * contiguous (Shift-click) selection it is exactly the selected commits.
 */
export function multiCommitRange(commits: Commit[]): MultiCommitRange | null {
  if (commits.length < 2) return null
  const newest = commits[0]
  const oldest = commits[commits.length - 1]
  return { fromSha: oldest.parents[0] ?? EMPTY_TREE_SHA, toSha: newest.sha }
}
