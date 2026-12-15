import { translate } from '@/locales'
import type { GitAction, GitActionKind } from '@/types/git'

export { scopesForAction } from '@shared/git/snapshotScopes'

/** Paths a conflict-resolving action hands back to the resolved list. */
export function conflictResolutionPaths(action: GitAction): string[] {
  switch (action.kind) {
    case 'resolve-conflict-ours':
    case 'resolve-conflict-theirs':
    case 'save-conflict-resolution':
    case 'mark-conflict-resolved':
      return action.target ? [action.target] : []
    case 'mark-conflicts-resolved':
      return Array.isArray(action.meta?.paths)
        ? action.meta.paths.filter((path): path is string => typeof path === 'string')
        : []
    default:
      return []
  }
}

/** Actions that move the operation to the next commit/step or close it. */
export function isOperationAdvanceAction(kind: GitActionKind): boolean {
  return kind.endsWith('-continue') || kind.endsWith('-abort') || kind === 'rebase-skip'
}

export function describeAction(action: GitAction): string {
  const paths = Array.isArray(action.meta?.paths)
    ? action.meta.paths.filter((path): path is string => typeof path === 'string')
    : []
  const target = action.target
    ? ` "${action.target}"`
    : paths.length > 1
      ? ` (${paths.length} files)`
      : ''
  const params = { action: action.kind, target }
  switch (action.kind) {
    case 'force-push':
    case 'commit-and-force-push':
      return translate('shell.operations.describe.forcePush', params)
    case 'discard-file':
    case 'discard-all':
    case 'discard-patch':
      return translate('shell.operations.describe.discard', params)
    case 'delete-file':
      return translate('shell.operations.describe.deleteFile', params)
    case 'drop-stash':
      return translate('shell.operations.describe.dropStash', params)
    case 'reset-hard':
      return translate('shell.operations.describe.resetHard', params)
    default:
      return translate('shell.operations.describe.fallback', params)
  }
}

export function isBranchSwitchAction(kind: GitAction['kind']): boolean {
  return (
    kind === 'checkout' ||
    kind === 'checkout-commit' ||
    kind === 'checkout-tag' ||
    kind === 'create-branch'
  )
}

export function labelForOperation(action: GitAction): string | null {
  switch (action.kind) {
    case 'fetch':
    case 'fetch-all':
      return translate('shell.operations.progress.fetching')
    case 'pull':
      return translate('shell.operations.progress.pulling')
    case 'push':
      return translate('shell.operations.progress.pushing')
    case 'force-push':
      return translate('shell.operations.progress.forcePushing')
    case 'sync':
      return translate('shell.operations.progress.syncing')
    case 'commit-and-push':
      return translate('shell.operations.progress.committingAndPushing')
    case 'commit-and-force-push':
      return translate('shell.operations.progress.committingAndForcePushing')
    case 'rebase':
    case 'interactive-rebase':
    case 'rebase-from-here':
    case 'rebase-range':
      return translate('shell.operations.progress.rebasing')
    case 'merge':
      return translate('shell.operations.progress.merging')
    case 'lfs-track':
    case 'lfs-untrack':
    case 'lfs-prune':
      return translate('shell.operations.progress.lfs')
    case 'bisect-start':
    case 'bisect-good':
    case 'bisect-bad':
    case 'bisect-skip':
    case 'bisect-reset':
      return translate('shell.operations.progress.bisecting')
    case 'checkout':
      return translate('shell.operations.progress.switchingTo', {
        branch: action.target ?? translate('common.labels.branch'),
      })
    case 'checkout-commit':
      return translate('shell.operations.progress.checkingOutCommit')
    case 'checkout-tag':
      return translate('shell.operations.progress.checkingOutTag', {
        tag: action.target ?? translate('common.labels.tag'),
      })
    case 'create-branch':
      return translate('shell.operations.progress.creatingBranch', {
        branch: String(action.meta?.name ?? translate('common.labels.branch')),
      })
    default:
      return null
  }
}
