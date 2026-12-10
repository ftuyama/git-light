import type { GitActionKind } from './actions'
import type { SnapshotScope } from './models'

/** Snapshot scopes to refresh after a git action. `undefined` means full refresh. */
export function scopesForAction(kind: GitActionKind): SnapshotScope[] | undefined {
  if (kind === 'refresh') return undefined

  if (
    kind.startsWith('reset') ||
    kind.includes('rebase') ||
    kind.includes('merge') ||
    kind.includes('cherry') ||
    kind.includes('revert')
  ) {
    return ['commits', 'branches', 'status']
  }
  // A checkout moves the open checkout's HEAD, which the worktree list also
  // reports; refreshing it keeps "go to the worktree that holds this branch"
  // from pointing at an outdated branch name.
  if (kind === 'checkout' || kind === 'checkout-commit' || kind === 'checkout-tag') {
    return ['commits', 'branches', 'status', 'worktrees']
  }
  if (kind.includes('branch')) {
    return ['commits', 'branches', 'status']
  }
  if (kind === 'commit' || kind === 'amend' || kind === 'commit-and-push' || kind === 'commit-and-force-push') {
    return ['commits', 'status']
  }
  if (kind.includes('stash')) return ['stashes', 'status']
  if (
    kind.includes('stage') ||
    kind.includes('discard') ||
    kind.includes('conflict') ||
    kind === 'restore-file' ||
    kind === 'delete-file' ||
    kind === 'ignore-file'
  ) {
    return ['status']
  }
  if (kind.startsWith('worktree')) return ['worktrees']
  if (kind.startsWith('lfs-')) return ['status']
  if (kind.startsWith('bisect-')) return ['commits', 'branches', 'status']
  if (kind === 'fetch' || kind === 'pull' || kind === 'push' || kind === 'sync' || kind === 'fetch-all') {
    return ['branches', 'commits', 'status']
  }
  if (kind === 'create-tag' || kind === 'delete-tag' || kind === 'tag') return ['tags', 'commits']
  if (kind === 'undo' || kind === 'redo') return ['commits', 'branches', 'status']
  return ['status', 'branches']
}
