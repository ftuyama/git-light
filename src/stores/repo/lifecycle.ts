import type { CommitPageInfo, DiscoveredRepo, OperationProgress, SnapshotOptions, SnapshotScope } from '@shared/git/models'
import type { CloneRepoRequest, InitRepoRequest } from '@shared/git/models'
import { nextTick } from 'vue'
import { perfAsync, perfRecord, perfSync } from '@shared/perf'
import type { RepositoryData } from '@/types/git'
import { gitService } from '@/lib/git'
import { useToastStore } from '@/stores/toast'
import { useUiStore } from '@/stores/ui'
import { buildGraphLayout, appendGraphLayout, EMPTY_LAYOUT, EMPTY_PAGE } from './graphLayout'
import { graphSnapshotOptions, scheduleSnapshotRefresh } from './refreshScheduler'
import { scheduleDiffReload } from './diffReloadScheduler'
import { resetPerRepoUiState } from './resetPerRepoUi'
import { isAutoFetchInFlight } from './gitActions'
import { useRepoTabsStore } from '@/stores/repoTabs'
import {
  applyCachedTabState,
  schedulePersistTabSnapshot,
  useRepoTabCacheStore,
  type CachedTabState,
} from '@/stores/repoTabCache'
import { loadResolvedConflictFiles } from '@/lib/conflicts/resolvedStore'
import { markBackendRepoPending, whenBackendRepoReady } from '@/lib/tauri/backendGate'
import { onWindowFocus } from '@/lib/tauri/windowFocus'
import { syncGithubAuthors } from '@/lib/githubAvatarSync'
import type { RepositoryState } from './types'
import { sameRepoPath } from '@/lib/git/repoPath'
import { repositoryTabPath } from '@/lib/git/worktree'
import { translate } from '@/locales'

type LifecycleStore = RepositoryState & {
  headCommitIndex: number
  $patch: (patch: Partial<RepositoryState>) => void
  onProgress(progress: OperationProgress): void
  applySnapshot(data: RepositoryData, page?: CommitPageInfo): void
  refreshSnapshot(
    scopes?: SnapshotScope[],
    extra?: Pick<SnapshotOptions, 'invalidateCommits'>,
  ): Promise<void>
  resetCommitBox(): void
  switchRepository(path: string): Promise<boolean>
  restoreCachedTab(cached: CachedTabState, token: number): boolean
  activateBackend(path: string): Promise<string | null>
  openRepository(path: string, options?: { silent?: boolean }): Promise<boolean>
  adoptOpenedRepository(result: { ok: boolean; data?: RepositoryData; message: string }): Promise<boolean>
  cloneRepository(request: CloneRepoRequest): Promise<boolean>
  initRepository(request: InitRepoRequest): Promise<boolean>
  discoverRepositories(root: string): Promise<DiscoveredRepo[]>
  restartAutoFetch(): void
  stopAutoFetch(): void
}

let changeUnsub: (() => void) | null = null
let progressUnsub: (() => void) | null = null
let focusUnsub: (() => void) | null = null

/**
 * Monotonic token for "which repository switch is the newest". The backend
 * serves a single open repository and every lifecycle write lands in the
 * singleton repo store, so any open/refresh completed after a newer switch
 * started must not touch the store — otherwise whichever IPC finished last
 * would paint the wrong repository into the visible tab.
 */
let switchToken = 0

/** Start of the user-visible switch, for the click→painted perf sample. */
let switchStartedAt = 0

/**
 * Sidebar rows a cached tab mounts on its first paint before that paint is
 * assumed to block the main thread long enough that a delayed skeleton would
 * never appear. Above this the skeleton is raised *before* the paint instead of
 * after it, otherwise the outgoing repository stays frozen on screen for the
 * whole render and no loading state is ever visible.
 */
const HEAVY_TAB_ROWS = 300

function cachedTabRows(cached: CachedTabState): number {
  return (
    cached.branches.length +
    cached.tags.length +
    cached.stashes.length +
    cached.worktrees.length +
    cached.workingTree.length
  )
}

/**
 * Resolves once Vue flushed *and* the browser presented a frame.
 *
 * Needed to get a just-raised skeleton on screen before a paint that blocks the
 * main thread: a single `nextTick` only puts the overlay in the DOM, and the
 * frame that would show it is the very frame the blocking render delays — so the
 * loading state and the new repository would reach the screen together, i.e. no
 * skeleton at all. Two animation frames guarantee the previous frame was
 * painted. Frames are throttled while the window is occluded, so the wait is
 * capped.
 */
async function nextFrame(): Promise<void> {
  await nextTick()
  // Node (unit tests) has no rAF; a macrotask is the closest equivalent.
  const raf =
    typeof globalThis.requestAnimationFrame === 'function'
      ? globalThis.requestAnimationFrame
      : (cb: () => void) => setTimeout(cb, 16)
  await new Promise<void>((resolve) => {
    let settled = false
    const finish = (): void => {
      if (settled) return
      settled = true
      resolve()
    }
    const timer = setTimeout(finish, 250)
    raf(() =>
      raf(() => {
        clearTimeout(timer)
        finish()
      }),
    )
  })
}

/**
 * Ticket of the skeleton currently raised, if any.
 *
 * Two switches in flight can name the same repository (leave erp, come back),
 * so a bare path match is not enough to decide who owns the flags: a late
 * release from the first switch would drop the skeleton the second one just
 * raised. Every raise bumps the ticket and only the matching ticket may clear.
 */
let skeletonTicket = 0

/** Raises the skeleton for `path` and returns the ticket that owns it. */
function raiseSkeleton(
  store: Pick<RepositoryState, 'pendingRepoPath' | 'pendingRepoHeavy'>,
  path: string,
  heavy: boolean,
): number {
  skeletonTicket += 1
  store.pendingRepoPath = path
  store.pendingRepoHeavy = heavy
  return skeletonTicket
}

/** Cancels any skeleton (and any pending release) without touching the repo. */
function cancelSkeleton(
  store: Pick<RepositoryState, 'pendingRepoPath' | 'pendingRepoHeavy'>,
): void {
  skeletonTicket += 1
  store.pendingRepoPath = null
  store.pendingRepoHeavy = false
}

function clearSkeleton(
  store: Pick<RepositoryState, 'pendingRepoPath' | 'pendingRepoHeavy'>,
  ticket: number,
): void {
  if (ticket !== skeletonTicket) return
  store.pendingRepoPath = null
  store.pendingRepoHeavy = false
}

/**
 * Drops the skeleton once the new repository's first paint has flushed.
 *
 * The flush itself can take seconds on a big repository (thousands of sidebar
 * rows), which is exactly the window the skeleton has to cover.
 */
function releaseSkeletonAfterPaint(
  store: Pick<RepositoryState, 'pendingRepoPath' | 'pendingRepoHeavy'>,
  ticket: number,
): void {
  void (async () => {
    try {
      await nextFrame()
    } finally {
      clearSkeleton(store, ticket)
      if (switchStartedAt > 0) {
        perfRecord('switch: click→painted', performance.now() - switchStartedAt)
        switchStartedAt = 0
      }
    }
  })()
}

/** Stays until dismissed: the reason can include a command to copy or a trust action. */
function showOpenFailure(
  store: LifecycleStore,
  result: { message: string; errorCode?: string; errorDetail?: string },
  fallbackPath?: string,
): void {
  const toast = useToastStore()
  const blockedPath = result.errorDetail || fallbackPath
  const action =
    result.errorCode === 'DubiousOwnership' && blockedPath && gitService.trustRepository
      ? {
          label: translate('shell.toasts.trustRepository'),
          onClick: async () => {
            const trusted = await gitService.trustRepository!(blockedPath)
            if (!trusted.ok) {
              toast.showAlert({
                title: translate('shell.toasts.openFailed'),
                message: trusted.message || result.message,
              })
              return
            }
            toast.dismissAlert()
            await store.openRepository(blockedPath)
          },
        }
      : undefined
  toast.showAlert({
    title: translate('shell.toasts.openFailed'),
    message: result.message,
    action,
  })
}

export const lifecycleActions = {
  async init(this: LifecycleStore): Promise<void> {
    // Register watchers before any await so startup can open the last
    // repository without waiting for the recents round-trip.
    changeUnsub?.()
    progressUnsub?.()
    focusUnsub?.()
    changeUnsub = gitService.onRepositoryChanged((event) => {
      // The backend watches exactly one repo. A stale watcher (tab preloads,
      // re-points that are still settling) can emit events for another
      // repository: never refresh the visible tab with another repo's data.
      if (this.repository && event.path && !sameRepoPath(event.path, this.repository.path)) {
        return
      }
      // In-app git actions already refresh once when they finish; their
      // HEAD/index events would otherwise paint the intermediate state.
      if (this.busyAction || this.refreshing) return
      scheduleSnapshotRefresh((scopes) => this.refreshSnapshot(scopes), event.scopes)
    })
    focusUnsub = onWindowFocus(() => {
      if (!this.repository || this.busyAction || this.refreshing || this.loading) return
      // FSEvents can coalesce/drop events while the app is in the background.
      scheduleSnapshotRefresh(
        (scopes) => this.refreshSnapshot(scopes),
        ['commits', 'branches', 'status'],
      )
    })
    progressUnsub = gitService.onProgress((progress) => this.onProgress(progress))
    this.recentRepos = await gitService.recentRepos()
  },

  onProgress(this: LifecycleStore, progress: OperationProgress): void {
    // Silent auto-fetch must never flash the progress banner or steal
    // the cancel button. Manual operations always set `busyAction`
    // (`runAction`) or `loading` (clone), so anything arriving with
    // neither is background noise.
    if (isAutoFetchInFlight() && !this.busyAction && !this.loading) return
    if (progress.done) {
      this.operationPhase = null
      this.canCancel = false
      return
    }
    this.operationPhase = progress.phase
    this.canCancel = true
  },

  async cancelOperation(this: LifecycleStore): Promise<void> {
    await gitService.cancelActiveOperation()
    this.operation = null
    this.operationPhase = null
    this.busyAction = null
    this.branchSwitching = false
    this.refreshing = false
    this.canCancel = false
  },

  applySnapshot(this: LifecycleStore, data: RepositoryData, page?: CommitPageInfo): void {
    // Compute layout from the incoming data (not from `this`) so the whole
    // snapshot can land in a single $patch notification.
    const layout = buildGraphLayout(data.commits)
    this.$patch({
      repository: data.repository,
      commits: data.commits,
      branches: data.branches,
      tags: data.tags,
      stashes: data.stashes,
      worktrees: data.worktrees,
      workingTree: data.workingTree,
      commitAuthor: data.commitAuthor,
      commitPage: page ?? gitService.commitPage ?? { ...EMPTY_PAGE },
      layout,
      resolvedConflictPaths: loadResolvedConflictFiles(data.repository, data.workingTree),
    })

    // Best-effort: resolve commit-author emails to GitHub avatars in the background.
    void syncGithubAuthors(data.repository?.remoteUrl)
    schedulePersistTabSnapshot(this)
  },

  resetCommitBox(this: LifecycleStore): void {
    this.commitMessage = ''
    this.commitDescription = ''
    this.amend = false
    this.preAmendDraft = null
    this.resolvedConflictPaths = []
  },

  /**
   * Re-points the backend's single open repository at `path` (see
   * `git_activate_repo`). Returns the canonical path the backend now serves,
   * or null when the service cannot activate (missing backend command, or a
   * failure that must not abort the switch). Callers keep using the path they
   * passed when null is returned.
   */
  async activateBackend(this: LifecycleStore, path: string): Promise<string | null> {
    if (typeof gitService.activateRepository !== 'function') return null
    try {
      const result = await gitService.activateRepository(path)
      return result.ok ? (result.path ?? null) : null
    } catch (err) {
      console.error('[git-light] backend repo activation failed:', err)
      return null
    }
  },

  async switchRepository(this: LifecycleStore, path: string): Promise<boolean> {
    if (sameRepoPath(this.repository?.path, path)) {
      // Re-selecting the repository that is already on screen: show it as-is
      // and abandon any switch still in flight — it would otherwise paint
      // itself over this tab (and leave its skeleton up) when it lands.
      ++switchToken
      cancelSkeleton(this)
      useRepoTabsStore().setActive(path)
      // The in-flight open we just abandoned still commits the backend's
      // `current` when its snapshot finishes, so re-assert the visible
      // repository and hold repo-scoped commands until the activation
      // settles: the next `git_snapshot`/`git_commit_page` must not answer
      // for the repository we are staying on.
      void markBackendRepoPending(this.activateBackend(path))
      return true
    }

    // Claim the newest-switch token up front: only the latest switch may
    // write to the store once a backend round-trip completes.
    const token = ++switchToken
    // Any switch supersedes the skeleton of a slower one still in flight (a
    // cached tab paints instantly, so nothing should stay covered).
    cancelSkeleton(this)
    switchStartedAt = performance.now()

    const cache = useRepoTabCacheStore()
    // Best-effort: a cache failure must never break switching tabs. Save
    // BEFORE touching any state so the previous repo stays restorable.
    try {
      cache.save(this)
    } catch (err) {
      console.error('[git-light] tab cache save failed:', err)
    }

    // A cached tab paints immediately and re-points the backend in the
    // background (`restoreCachedTab`); a cold tab has nothing to show until
    // the snapshot arrives, and `git_open_repo` re-points the backend itself,
    // so no separate activation round-trip is needed here.
    let cached: CachedTabState | undefined
    try {
      cached = cache.get(path)
    } catch (err) {
      console.error('[git-light] tab cache read failed:', err)
    }
    if (cached) return this.restoreCachedTab(cached, token)

    resetPerRepoUiState()
    this.resetCommitBox()
    this.searchOpen = false

    // The clicked tab is the one the user asked for: highlight it (and let the
    // loading skeleton name it) before the snapshot lands, so the tab bar never
    // points at the repository being replaced. Reverted on failure, but only
    // while this switch is still the newest one — `loading` is set by any newer
    // cold switch, and a newer cached one re-points the highlight itself.
    const tabs = useRepoTabsStore()
    const previousActive = tabs.activePath
    tabs.setActive(path)

    // User-initiated: report failures instead of staying silent.
    const ok = await this.openRepository(path)
    // `setActive` ignores paths without a tab, and the tab being left (or the
    // repository still in the store) is the right place to fall back to.
    const revertTo = previousActive ?? this.repository?.path
    if (!ok && !this.loading && tabs.activePath === path && revertTo) tabs.setActive(revertTo)
    return ok
  },

  /**
   * Paints an already-cached tab snapshot and revalidates it in the background.
   *
   * A light tab is applied synchronously so it is usable the instant it is
   * clicked. A *heavy* tab (thousands of sidebar rows: the branch/tag lists are
   * not virtualized) would block the main thread for seconds inside that same
   * click, leaving the outgoing repository frozen on screen with no visible
   * loading state — so for those the skeleton is raised first, one frame is
   * handed back to the browser, and only then the snapshot is applied.
   *
   * `git_activate_repo` (validation + watcher restart, ~100-250ms) runs
   * afterwards. Refreshes are gated on it (`whenBackendRepoReady`) so a
   * snapshot fetch can never answer for the repo we just left.
   *
   * `cached.repository.path` is the canonical spelling the backend resolved
   * when the tab was last opened, so it is also the path to activate.
   */
  restoreCachedTab(this: LifecycleStore, cached: CachedTabState, token: number): boolean {
    const activePath = cached.repository.path || cached.path

    const paint = (): void => {
      resetPerRepoUiState()
      this.resetCommitBox()
      this.searchOpen = false
      perfSync(
        `switch: cached paint (${cached.branches.length}b/${cached.commits.length}c)`,
        () => applyCachedTabState(this, cached),
      )
      this.screen = 'main'
      useRepoTabsStore().addTab(
        activePath,
        cached.repository.name,
        repositoryTabPath(activePath, cached.worktrees),
      )
      useUiStore().setLastRepositoryPath(activePath)
      schedulePersistTabSnapshot(this)
      this.restartAutoFetch()

      const activation = markBackendRepoPending(this.activateBackend(activePath))

      // Revalidate in the background; never let this reject unhandled.
      // Guarded by the switch token: if the user switched again meanwhile,
      // the stale result must not overwrite the now-active repo
      // (`refreshSnapshot` has an additional per-repo path guard at the data
      // level). Fresh caches (<30s) only refresh working-tree status, which is
      // the only scope that changes frequently while a tab is inactive.
      const age = Date.now() - (cached.savedAt ?? 0)
      void (async () => {
        try {
          await activation
          if (switchToken !== token) return
          if (age < 30_000) {
            await this.refreshSnapshot(['status'])
            return
          }
          const result = await gitService.openRepository(activePath, graphSnapshotOptions())
          if (switchToken !== token) return
          if (result.ok && result.data) {
            // A stray open may answer for another repository (the backend only
            // commits `current` when the open finishes); never paint that over
            // this tab. Drop the cache only when the open genuinely failed.
            if (!sameRepoPath(result.data.repository?.path, activePath)) return
            this.applySnapshot(result.data)
            try {
              useRepoTabCacheStore().save(this)
            } catch (err) {
              console.error('[git-light] tab cache save failed:', err)
            }
            return
          }
          useRepoTabCacheStore().remove(activePath)
          if (sameRepoPath(this.repository?.path, activePath)) await this.openRepository(activePath)
        } catch (err) {
          console.error('[git-light] tab background refresh failed:', err)
        }
      })()
    }

    if (cachedTabRows(cached) < HEAVY_TAB_ROWS) {
      paint()
      if (switchStartedAt > 0) {
        // Light cached tab: the patch returns without a blocking render, so
        // this is patch time, not paint time (the heavy path measures paint).
        perfRecord('switch: click→patched', performance.now() - switchStartedAt)
        switchStartedAt = 0
      }
      return true
    }

    // Heavy: raise the skeleton, let it reach the screen, then paint into the
    // blocked frame. `whenBackendRepoReady` keeps repo-scoped commands off the
    // backend until the activation below settles.
    const ticket = raiseSkeleton(this, activePath, true)
    void (async () => {
      await nextFrame()
      // Only a *newer switch* may cancel this paint. The skeleton ticket is not
      // consulted here: a late release from an earlier switch can legitimately
      // drop the overlay, but this switch still owns the repository state.
      if (switchToken !== token) {
        clearSkeleton(this, ticket)
        return
      }
      try {
        paint()
      } finally {
        releaseSkeletonAfterPaint(this, ticket)
      }
    })()
    return true
  },

  async openRepository(this: LifecycleStore, path: string, options?: { silent?: boolean }): Promise<boolean> {
    const toast = useToastStore()
    const token = ++switchToken
    const previousPath = this.repository?.path
    const isSwitch = Boolean(previousPath && !sameRepoPath(previousPath, path))
    if (isSwitch) {
      try {
        useRepoTabCacheStore().save(this)
      } catch (err) {
        console.error('[git-light] tab cache save failed:', err)
      }
      resetPerRepoUiState()
      this.resetCommitBox()
      this.searchOpen = false
    }
    this.loading = true
    // A switch keeps the outgoing repository in the store until the snapshot
    // lands; `pendingRepoPath` is what the UI turns into a loading skeleton
    // instead of painting that stale repository for the round-trip.
    const skeleton = isSwitch ? raiseSkeleton(this, path, false) : null
    let result: { ok: boolean; data?: RepositoryData; message: string }
    try {
      const opening = gitService.openRepository(path, graphSnapshotOptions())
      // A switch leaves the backend serving the previous repository until
      // `git_open_repo` lands. Hold repo-scoped commands (diff, blame, and
      // destructive actions above all) for that round-trip, exactly like a
      // cached switch holds them for `git_activate_repo`.
      if (isSwitch) void markBackendRepoPending(opening)
      result = await perfAsync('switch: git_open_repo', () => opening)
    } catch (err) {
      console.error('[git-light] open repository failed:', err)
      // The ticket names this open, so a superseded or failed open drops its own
      // skeleton instead of leaving the tab the user moved on to covered.
      if (skeleton !== null) clearSkeleton(this, skeleton)
      // A newer switch is in charge of the UI; stay quiet.
      if (switchToken !== token) return false
      this.loading = false
      if (!options?.silent) toast.push(translate('shell.toasts.couldNotOpen', { path }), 'error')
      return false
    }
    if (switchToken !== token) {
      if (skeleton !== null) clearSkeleton(this, skeleton)
      return false
    }
    this.loading = false
    if (!result.ok || !result.data) {
      if (skeleton !== null) clearSkeleton(this, skeleton)
      if (!options?.silent) showOpenFailure(this, result, path)
      return false
    }
    toast.dismissAlert()
    const data = result.data
    perfSync(
      `switch: applySnapshot (${data.commits.length}c/${data.branches.length}b)`,
      () => this.applySnapshot(data),
    )
    this.screen = 'main'
    // Use the canonical path the backend resolved: every later lookup (tab
    // identity, cache keys, favorites) keys off this spelling.
    const activePath = result.data.repository?.path ?? path
    const name = result.data.repository?.name ?? path
    useRepoTabsStore().addTab(activePath, name, repositoryTabPath(activePath, data.worktrees))
    try {
      useRepoTabCacheStore().save(this)
    } catch (err) {
      console.error('[git-light] tab cache save failed:', err)
    }
    this.recentRepos = await gitService.recentRepos()
    if (switchToken !== token) return true
    useRepoTabsStore().syncFromRecent(
      this.recentRepos,
      this.worktrees.map((entry) => entry.path),
    )
    useUiStore().setLastRepositoryPath(activePath)
    if (!options?.silent) toast.push(result.message, 'success')
    this.restartAutoFetch()
    // Keep the skeleton up until the snapshot's first paint has flushed: the
    // flush that mounts a big repository can block the main thread, and the
    // skeleton is the only thing explaining the wait.
    if (skeleton !== null) releaseSkeletonAfterPaint(this, skeleton)
    return true
  },

  async pickAndOpenRepository(this: LifecycleStore): Promise<boolean> {
    const toast = useToastStore()
    const token = ++switchToken
    const previousPath = this.repository?.path
    this.loading = true
    const result = await gitService.pickAndOpenRepository(graphSnapshotOptions())
    this.loading = false
    if (result.cancelled) return false
    if (!result.ok || !result.data) {
      if (switchToken !== token) return false
      if (result.message) showOpenFailure(this, result)
      return false
    }
    if (switchToken !== token) return false
    toast.dismissAlert()
    const repoPath = result.data.repository?.path
    if (previousPath && repoPath && previousPath !== repoPath) {
      resetPerRepoUiState()
      this.resetCommitBox()
      this.searchOpen = false
    }
    this.applySnapshot(result.data)
    this.screen = 'main'
    if (repoPath) {
      useRepoTabsStore().addTab(
        repoPath,
        result.data.repository?.name ?? repoPath,
        repositoryTabPath(repoPath, result.data.worktrees),
      )
      useRepoTabCacheStore().save(this)
      useUiStore().setLastRepositoryPath(repoPath)
    }
    this.recentRepos = await gitService.recentRepos()
    if (switchToken !== token) return true
    useRepoTabsStore().syncFromRecent(
      this.recentRepos,
      this.worktrees.map((entry) => entry.path),
    )
    toast.push(result.message, 'success')
    this.restartAutoFetch()
    return true
  },

  async adoptOpenedRepository(
    this: LifecycleStore,
    result: { ok: boolean; data?: RepositoryData; message: string },
  ): Promise<boolean> {
    const toast = useToastStore()
    if (!result.ok || !result.data) {
      if (result.message) toast.push(result.message, 'error')
      return false
    }
    const token = ++switchToken
    const previousPath = this.repository?.path
    const repoPath = result.data.repository?.path
    if (previousPath && repoPath && previousPath !== repoPath) {
      resetPerRepoUiState()
      this.resetCommitBox()
      this.searchOpen = false
    }
    if (switchToken !== token) return false
    this.applySnapshot(result.data)
    this.screen = 'main'
    if (repoPath) {
      useRepoTabsStore().addTab(
        repoPath,
        result.data.repository?.name ?? repoPath,
        repositoryTabPath(repoPath, result.data.worktrees),
      )
      try {
        useRepoTabCacheStore().save(this)
      } catch (err) {
        console.error('[git-light] tab cache save failed:', err)
      }
      useUiStore().setLastRepositoryPath(repoPath)
    }
    this.recentRepos = await gitService.recentRepos()
    useRepoTabsStore().syncFromRecent(
      this.recentRepos,
      this.worktrees.map((entry) => entry.path),
    )
    toast.push(result.message, 'success')
    this.restartAutoFetch()
    return true
  },

  async cloneRepository(this: LifecycleStore, request: CloneRepoRequest): Promise<boolean> {
    const toast = useToastStore()
    this.loading = true
    try {
      const result = await gitService.cloneRepository(request, graphSnapshotOptions())
      return await this.adoptOpenedRepository(result)
    } catch (err) {
      console.error('[git-light] clone repository failed:', err)
      toast.push(translate('shell.toasts.cloneFailed'), 'error')
      return false
    } finally {
      this.loading = false
    }
  },

  async initRepository(this: LifecycleStore, request: InitRepoRequest): Promise<boolean> {
    const toast = useToastStore()
    this.loading = true
    try {
      const result = await gitService.initRepository(request, graphSnapshotOptions())
      return await this.adoptOpenedRepository(result)
    } catch (err) {
      console.error('[git-light] init repository failed:', err)
      toast.push(translate('shell.toasts.initFailed'), 'error')
      return false
    } finally {
      this.loading = false
    }
  },

  async discoverRepositories(this: LifecycleStore, root: string): Promise<DiscoveredRepo[]> {
    try {
      return await gitService.discoverRepositories({ root, maxDepth: 2 })
    } catch (err) {
      console.error('[git-light] discover repositories failed:', err)
      return []
    }
  },

  async closeRepository(
    this: LifecycleStore,
    options?: { clearTabs?: boolean },
  ): Promise<void> {
    this.stopAutoFetch()
    // Invalidate any open/switch still in flight: its result must not repaint
    // a repository the user has just closed.
    ++switchToken
    cancelSkeleton(this)
    await gitService.closeRepository()
    this.repository = null
    this.commits = []
    this.commitPage = { ...EMPTY_PAGE }
    this.branches = []
    this.tags = []
    this.stashes = []
    this.worktrees = []
    this.workingTree = []
    this.layout = EMPTY_LAYOUT
    resetPerRepoUiState()
    this.resetCommitBox()
    this.searchOpen = false
    if (options?.clearTabs !== false) useRepoTabsStore().clear()
    this.screen = 'startup'
    this.recentRepos = await gitService.recentRepos()
  },

  async refreshSnapshot(
    this: LifecycleStore,
    scopes?: SnapshotScope[],
    extra?: Pick<SnapshotOptions, 'invalidateCommits'>,
  ): Promise<void> {
    if (!this.repository) return
    const token = switchToken
    const targetPath = this.repository.path
    // A cached tab is painted before its backend re-point settles. Waiting
    // here keeps `git_snapshot` from answering for the repository we just
    // left (its data would be discarded by the path guard below anyway, at
    // the cost of a full wasted snapshot).
    await whenBackendRepoReady()
    if (switchToken !== token || !sameRepoPath(this.repository?.path, targetPath)) return
    try {
      const includesCommits = !scopes || scopes.includes('commits')
      const data = await gitService.refreshSnapshot(scopes, {
        ...graphSnapshotOptions(),
        ...(includesCommits && extra?.invalidateCommits ? { invalidateCommits: true } : {}),
      })
      // `git_snapshot` serves the backend's single open repository. If that
      // no longer matches the repo on screen (stray open, preload finishing
      // mid-switch), this data belongs to another repository: stashes, files,
      // branches and the repo name itself would leak into this tab. Discard
      // it and re-point the backend so the next refresh targets the view.
      if (!sameRepoPath(data.repository?.path, targetPath)) {
        // Only re-point the backend if this response still belongs to the
        // repository on screen; a switch may have landed while we awaited.
        if (switchToken === token && sameRepoPath(this.repository?.path, targetPath)) {
          void this.activateBackend(targetPath)
        }
        return
      }
      const full = !scopes || scopes.length === 0
      if (full) {
        this.applySnapshot(data)
      } else {
        this.repository = data.repository
        if (scopes.includes('commits')) {
          this.commits = data.commits
          this.commitPage = gitService.commitPage ?? { ...EMPTY_PAGE }
          this.layout = buildGraphLayout(this.commits)
        }
        if (scopes.includes('branches')) {
          this.branches = data.branches
        }
        if (scopes.includes('tags')) this.tags = data.tags
        if (scopes.includes('stashes')) this.stashes = data.stashes
        if (scopes.includes('worktrees')) this.worktrees = data.worktrees
        if (scopes.includes('status')) this.workingTree = data.workingTree
      }
      scheduleDiffReload(this.workingTree, scopes)
      schedulePersistTabSnapshot(this)
    } catch {
      /* no repo open */
    }
  },

  async loadMoreCommits(this: LifecycleStore): Promise<void> {
    const oldestSha = this.commitPage.oldestSha
    if (!oldestSha || !this.commitPage.hasMore || this.loadingMoreCommits) return

    this.loadingMoreCommits = true
    const token = switchToken
    const targetPath = this.repository?.path
    try {
      const ui = useUiStore()
      const result = await gitService.loadMoreCommits({
        beforeSha: oldestSha,
        limit: ui.clampedCommitGraphLimit,
        graphScope: ui.graphScope,
        // Backfilled stash bases are not part of the log window: counting
        // them in `skip` would permanently skip real commits on scope 'all'.
        skip:
          ui.graphScope === 'all'
            ? this.commits.filter((c) => !c.isStashBase).length
            : undefined,
      })
      // The page belongs to the repo selected when the request started; a
      // meanwhile-completed switch must not receive the old repo's commits.
      // The backend also reports which repository answered: a divergent
      // `current` (a superseded open that finished late) would otherwise
      // append another repository's history to this graph.
      if (switchToken !== token || !sameRepoPath(this.repository?.path, targetPath)) return
      if (result.repositoryPath && !sameRepoPath(result.repositoryPath, targetPath)) {
        if (targetPath) void markBackendRepoPending(this.activateBackend(targetPath))
        return
      }
      if (result.commits.length === 0) {
        this.commitPage = { ...this.commitPage, hasMore: false }
        return
      }
      const existing = new Set(this.commits.map((c) => c.sha))
      const newCommits = result.commits.filter((c) => !existing.has(c.sha))
      if (newCommits.length === 0) {
        // Duplicates happen when `skip` drifts (new commits at the top).
        // Advance the cursor instead of claiming the history ended.
        const advanced = Boolean(result.page.oldestSha) && result.page.oldestSha !== oldestSha
        this.commitPage = advanced
          ? result.page
          : { ...this.commitPage, hasMore: false }
        return
      }
      const prevCommits = this.commits
      this.commits = [...prevCommits, ...newCommits]
      this.commitPage = result.page
      this.layout = appendGraphLayout(prevCommits, newCommits, this.layout)
    } finally {
      this.loadingMoreCommits = false
    }
  },

  async removeRecent(this: LifecycleStore, path: string): Promise<void> {
    this.recentRepos = await gitService.removeRecent(path)
  },

  async loadMock(this: LifecycleStore): Promise<void> {
    if (!gitService.load) return
    this.loading = true
    const data = await gitService.load()
    this.applySnapshot(data)
    useRepoTabsStore().addTab(
      data.repository.path,
      data.repository.name,
      repositoryTabPath(data.repository.path, data.worktrees),
    )
    this.screen = 'main'
    this.loading = false
  },

  scheduleRefresh(this: LifecycleStore, scopes?: SnapshotScope[]): void {
    scheduleSnapshotRefresh((merged) => this.refreshSnapshot(merged), scopes)
  },

  openSearch(this: LifecycleStore): void {
    this.searchOpen = true
  },

  closeSearch(this: LifecycleStore): void {
    this.searchOpen = false
  },
}
