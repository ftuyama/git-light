import type { Branch, Worktree } from '@/types/git'
import { sameRepoPath } from './repoPath'

/**
 * Worktree that has this local branch checked out somewhere other than the
 * open checkout. Git refuses a second checkout of the same branch, so callers
 * use this to send the user to the worktree that already owns it.
 */
export function findWorktreeForBranch(
  worktrees: Worktree[],
  branchName: string,
  repoPath?: string | null,
): Worktree | undefined {
  return worktrees.find(
    (entry) => entry.branch === branchName && !sameRepoPath(entry.path, repoPath),
  )
}

/**
 * Commit checked out in a worktree. Uses the worktree's own HEAD SHA so dirty
 * detached worktrees still have a commit to hang their WIP row from; older
 * cached snapshots without `headSha` fall back to the branch tip.
 */
export function worktreeTipSha(worktree: Worktree, branches: Branch[]): string | null {
  if (worktree.headSha) return worktree.headSha
  if (worktree.branch === 'detached HEAD' || worktree.branch === 'bare') return null
  const branch = branches.find(
    (candidate) => candidate.kind === 'local' && candidate.name === worktree.branch,
  )
  return branch?.tipSha ?? null
}

/**
 * Path that identifies the repository behind any of its worktrees, so a tab can
 * follow the user from the main checkout into a linked worktree and back.
 * `isMain` flags the checkout that is open (not the repository's main worktree),
 * so it cannot be used here; `git worktree list` always reports the main one first.
 */
export function repositoryTabPath(path: string, worktrees: Worktree[]): string {
  return worktrees[0]?.path ?? path
}

/** True when `path` is a linked worktree rather than the repository's main checkout. */
export function isLinkedWorktree(path: string | null | undefined, worktrees: Worktree[]): boolean {
  if (!path) return false
  return !sameRepoPath(repositoryTabPath(path, worktrees), path)
}
