import type { GraphLayout } from '@/lib/graph/computeGraphLayout'
import { authorKey } from '@/lib/graph/authorKey'
import { headCommitIndex } from '@/lib/graph/pendingGraphRow'
import type { Branch, Commit } from '@/types/git'
import { buildGraphLayout } from './graphLayout'

export interface GraphView {
  /** Commits shown in the graph after the active view filters. */
  commits: Commit[]
  /** Layout rebuilt for `commits`, so lanes never reference hidden rows. */
  layout: GraphLayout
  headIndex: number
}

export interface GraphViewFilters {
  onlyMyWork: boolean
  /** `authorKey` of the current git user, or null when git config has no identity. */
  myAuthorKey: string | null
  hiddenAuthorKeys: string[]
  /** Branch ids (`local:…`, `remote:…`) hidden from the graph. */
  hiddenBranchIds: string[]
}

/**
 * Shared branches whose first-parent history is kept as context by "only my
 * work". Without that backbone a fork point becomes the end of both lines and
 * reads as a merge, which is exactly what the filtered view must not imply.
 */
const INTEGRATION_BRANCH_NAMES = new Set([
  'main',
  'master',
  'trunk',
  'develop',
  'qa',
  'staging',
  'release',
  'production',
])

function isIntegrationBranch(branch: Branch): boolean {
  const name = branch.name.toLowerCase()
  return INTEGRATION_BRANCH_NAMES.has(name) || name.startsWith('release/')
}

/** Full ref name a branch id resolves to in commit decorations. */
function branchRefName(branch: Branch): string {
  if (branch.kind === 'remote') {
    const rest = branch.id.startsWith('remote:')
      ? branch.id.slice('remote:'.length)
      : `${branch.remote ?? ''}/${branch.name}`
    return `refs/remotes/${rest}`
  }
  return `refs/heads/${branch.name}`
}

/**
 * Drops commits reachable only from hidden branch tips, and strips the hidden
 * branches' refs from commits still visible through another branch (shared
 * history). Mirrors `git log --all --not <hidden refs>`.
 */
function hideBranches(
  commits: Commit[],
  branches: Branch[],
  headSha: string | null,
  hiddenIds: Set<string>,
): Commit[] {
  if (hiddenIds.size === 0) return commits

  const bySha = new Map(commits.map((commit) => [commit.sha, commit]))
  const visibleTips = branches
    .filter((branch) => !hiddenIds.has(branch.id) && branch.tipSha)
    .map((branch) => branch.tipSha)
  if (headSha) visibleTips.push(headSha)
  if (visibleTips.length === 0) return commits

  const keep = new Set<string>()
  const stack = [...visibleTips]
  while (stack.length > 0) {
    const sha = stack.pop()
    if (!sha || keep.has(sha)) continue
    keep.add(sha)
    for (const parent of bySha.get(sha)?.parents ?? []) stack.push(parent)
  }

  const hiddenRefs = new Set(
    branches
      .filter((branch) => hiddenIds.has(branch.id))
      .map((branch) => branchRefName(branch)),
  )

  return commits
    .filter((commit) => keep.has(commit.sha))
    .map((commit) => {
      if (hiddenRefs.size === 0) return commit
      const refs = commit.refs.filter((ref) => !hiddenRefs.has(ref.name))
      return refs.length === commit.refs.length ? commit : { ...commit, refs }
    })
}

/** Visible commits reached first when walking up from a hidden commit. */
function nearestVisibleAncestors(
  start: string,
  bySha: Map<string, Commit>,
  visible: Set<string>,
): string[] {
  const found = new Set<string>()
  const seen = new Set<string>()
  const stack = [start]
  while (stack.length > 0) {
    const sha = stack.pop()
    if (!sha) continue
    if (visible.has(sha)) {
      found.add(sha)
      continue
    }
    if (seen.has(sha)) continue
    const commit = bySha.get(sha)
    if (!commit) continue
    seen.add(sha)
    stack.push(...commit.parents)
  }
  return [...found]
}

/**
 * Commits kept by "only my work": every commit of the user, the labels of
 * local branches and HEAD, plus the first-parent history of the integration
 * branches (`main`, `qa`, …).
 *
 * The integration backbone is what makes a branch fork look like a fork: main
 * keeps going below the fork point instead of ending there together with the
 * branch line. Other authors' side branches stay hidden, and merge edges into
 * those hidden branches are dropped so no fake merge fan appears.
 */
function onlyMyWorkCommits(
  commits: Commit[],
  branches: Branch[],
  headSha: string | null,
  myAuthorKey: string,
  hiddenBranchIds: Set<string>,
): Commit[] {
  const bySha = new Map(commits.map((commit) => [commit.sha, commit]))
  const visible = new Set<string>()
  const isMine = (sha: string): boolean => {
    const commit = bySha.get(sha)
    return commit != null && authorKey(commit.author) === myAuthorKey
  }

  // The user's whole history, including work already merged.
  for (const commit of commits) {
    if (authorKey(commit.author) === myAuthorKey) visible.add(commit.sha)
  }

  // Local branches keep their labels even when someone else wrote the tip.
  for (const branch of branches) {
    if (branch.kind !== 'local' || hiddenBranchIds.has(branch.id)) continue
    if (bySha.has(branch.tipSha)) visible.add(branch.tipSha)
  }

  const headCommit =
    (headSha ? bySha.get(headSha) : undefined) ??
    commits.find((commit) => commit.refs.some((ref) => ref.isHead))
  if (headCommit) visible.add(headCommit.sha)

  // Integration backbone: first parents only, so merged side branches stay out.
  for (const branch of branches) {
    if (hiddenBranchIds.has(branch.id) || !isIntegrationBranch(branch)) continue
    let sha: string | undefined = branch.tipSha
    const seen = new Set<string>()
    while (sha && bySha.has(sha) && !seen.has(sha)) {
      seen.add(sha)
      visible.add(sha)
      sha = bySha.get(sha)?.parents[0]
    }
  }

  const parentCache = new Map<string, string[]>()

  return commits
    .filter((commit) => visible.has(commit.sha))
    .map((commit) => {
      const parents: string[] = []
      const mine = isMine(commit.sha)
      for (let index = 0; index < commit.parents.length; index++) {
        const parent = commit.parents[index]
        const isFirstParent = index === 0

        if (visible.has(parent)) {
          // Side branches only earn an edge on the user's own merges. Other
          // people's merges (and bot syncs) stay on their first-parent line.
          if (isFirstParent || (mine && isMine(parent))) parents.push(parent)
          continue
        }
        if (!bySha.has(parent)) {
          if (isFirstParent) parents.push(parent)
          continue
        }

        let nearest = parentCache.get(parent)
        if (!nearest) {
          nearest = nearestVisibleAncestors(parent, bySha, visible)
          parentCache.set(parent, nearest)
        }
        if (isFirstParent) {
          parents.push(...nearest)
        } else if (mine) {
          // Keep only the user's own commits from the collapsed side branch;
          // its shared integration commits are already on the backbone.
          parents.push(...nearest.filter((sha) => isMine(sha)))
        }
      }

      const unique = [...new Set(parents)]
      const unchanged =
        unique.length === commit.parents.length &&
        unique.every((sha, index) => sha === commit.parents[index])
      return unchanged ? commit : { ...commit, parents: unique }
    })
}

export function buildGraphView(
  commits: Commit[],
  branches: Branch[],
  headSha: string | null,
  filters: GraphViewFilters,
): GraphView {
  const hidden = new Set(filters.hiddenAuthorKeys.map((key) => key.toLowerCase()))
  const onlyMine = filters.onlyMyWork && filters.myAuthorKey != null
  const hiddenBranchIds = new Set(filters.hiddenBranchIds)
  let visible = hideBranches(commits, branches, headSha, hiddenBranchIds)

  if (onlyMine) {
    visible = onlyMyWorkCommits(
      visible,
      branches,
      headSha,
      filters.myAuthorKey!,
      hiddenBranchIds,
    )
  }
  if (hidden.size > 0) {
    visible = visible.filter((commit) => !hidden.has(authorKey(commit.author)))
  }

  const index = headCommitIndex(visible, headSha ?? undefined)
  return {
    commits: visible,
    layout: buildGraphLayout(visible, index),
    headIndex: index,
  }
}
