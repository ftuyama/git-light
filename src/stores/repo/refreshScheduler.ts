import type { SnapshotOptions, SnapshotScope } from '@shared/git/models'
import { useUiStore } from '@/stores/ui'
import type { SnapshotRefreshOptions } from '@/lib/git/GitService'

let refreshTimer: ReturnType<typeof setTimeout> | null = null
let pendingRefreshScopes: SnapshotScope[] | undefined
let pendingFullRefresh = false
let suppressWatcherUntil = 0

/** Skip watcher-driven refreshes briefly after an in-app git action. */
export function suppressWatcherRefresh(ms = 1500): void {
  suppressWatcherUntil = Date.now() + ms
}

function isWatcherRefreshSuppressed(): boolean {
  return Date.now() < suppressWatcherUntil
}

export function graphSnapshotOptions(
  extra?: Pick<SnapshotOptions, 'invalidateCommits'>,
): SnapshotRefreshOptions {
  const ui = useUiStore()
  return {
    graphScope: ui.graphScope,
    commitLimit: ui.clampedCommitGraphLimit,
    ...extra,
  }
}

export function scheduleSnapshotRefresh(
  refresh: (scopes?: SnapshotScope[]) => Promise<void>,
  scopes?: SnapshotScope[],
): void {
  if (isWatcherRefreshSuppressed()) return
  if (refreshTimer) clearTimeout(refreshTimer)
  if (scopes === undefined) {
    pendingFullRefresh = true
  } else if (!pendingFullRefresh) {
    pendingRefreshScopes = [...new Set([...(pendingRefreshScopes ?? []), ...scopes])]
  }
  refreshTimer = setTimeout(() => {
    const merged = pendingFullRefresh ? undefined : pendingRefreshScopes
    pendingRefreshScopes = undefined
    pendingFullRefresh = false
    void refresh(merged)
  }, 150)
}
