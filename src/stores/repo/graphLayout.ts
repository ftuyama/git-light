import {
  computeGraphLayout,
  extendGraphLayout,
  type GraphLayout,
} from '@/lib/graph/computeGraphLayout'
import { perfSync } from '@shared/perf'
import type { CommitPageInfo } from '@shared/git/models'
import type { Commit } from '@/types/git'

export const EMPTY_LAYOUT: GraphLayout = { nodes: [], bands: [], maxLanes: 1 }
export const EMPTY_PAGE: CommitPageInfo = { oldestSha: null, hasMore: false, total: null }

export function buildGraphLayout(commits: Commit[]): GraphLayout {
  return perfSync(`buildGraphLayout(${commits.length})`, () => computeGraphLayout(commits))
}

export function appendGraphLayout(
  existingCommits: Commit[],
  newCommits: Commit[],
  prevLayout: GraphLayout,
): GraphLayout {
  return perfSync(`appendGraphLayout(+${newCommits.length})`, () =>
    extendGraphLayout(existingCommits, newCommits, prevLayout),
  )
}
