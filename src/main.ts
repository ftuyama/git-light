import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import type { RecentRepository } from '@shared/git/models'
import { isTauri } from '@/lib/backend'
import { useMockGitServiceIfRequested } from '@/lib/git'
import App from './App.vue'
import { i18n, resolveSystemLocale } from './locales'
import { syncThemePreference } from './lib/applyTheme'
import { applySyntaxTheme } from './lib/syntaxThemes'
import { useUiStore } from './stores/ui'
import { useProfilesStore } from './stores/profiles'
import { useRepositoryStore } from './stores/repository'
import { useRepoTabsStore } from './stores/repoTabs'
import { applyCachedTabState, loadPersistedTabSnapshot } from './stores/repoTabCache'
import { preloadSavedTabs } from './stores/repo/tabPreload'
import { sameRepoPath } from './lib/git/repoPath'
import { repositoryTabPath } from './lib/git/worktree'
import { attachPerfToTerminal } from '@/lib/tauri/perfBridge'
import 'splitpanes/dist/splitpanes.css'
import 'file-icons-js/css/style.css'
import './assets/theme.css'

function startupRepositoryCandidates(
  tabs: { path: string }[],
  lastPath: string | null,
  recentRepos: RecentRepository[],
): string[] {
  const candidates: string[] = []
  if (lastPath) candidates.push(lastPath)
  for (const tab of tabs) {
    if (!candidates.includes(tab.path)) candidates.push(tab.path)
  }
  for (const item of [...recentRepos].sort((a, b) => b.lastOpened - a.lastOpened)) {
    if (!candidates.includes(item.path)) candidates.push(item.path)
  }
  return candidates
}

async function restoreSession(
  candidates: string[],
  open: (path: string) => Promise<boolean>,
): Promise<string | null> {
  for (const path of candidates) {
    try {
      if (await open(path)) return path
    } catch (err) {
      console.error(`[git-light] failed to restore ${path}:`, err)
    }
  }
  return null
}

async function bootstrap(): Promise<void> {
  // Diagnostics first: everything below (session restore, first snapshot,
  // tab preloading) emits perf samples, and the terminal bridge is what makes
  // them visible outside devtools.
  attachPerfToTerminal()

  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)
  app.use(i18n)
  app.config.errorHandler = (err) => console.error('[git-light] render error:', err)

  // Mount first so a backend/startup failure can never leave a black screen:
  // the default store state renders StartupView.
  app.mount('#app')

  let useMock = false
  try {
    useMock = await useMockGitServiceIfRequested()
  } catch (err) {
    console.error('[git-light] mock backend setup failed:', err)
  }

  const profiles = useProfilesStore(pinia)
  try {
    // The active profile decides which preferences key `ui` reads.
    profiles.hydrate()
  } catch (err) {
    console.error('[git-light] profiles hydrate failed:', err)
  }

  const ui = useUiStore(pinia)
  try {
    await ui.hydrate()
  } catch (err) {
    console.error('[git-light] UI prefs hydrate failed:', err)
  }
  try {
    syncThemePreference(ui.theme, ui.customTheme)
    applySyntaxTheme(ui.syntaxTheme)
  } catch (err) {
    console.error('[git-light] theme sync failed:', err)
  }
  // Native menus are built once with literal labels, so a language change has
  // to rebuild them. Watched here instead of inside the store to keep the
  // store free of Tauri imports.
  watch(
    () => ui.resolvedLocale,
    () => {
      if (!isTauri()) return
      void import('@/lib/tauri/appMenu')
        .then(({ setupAppMenu }) => setupAppMenu())
        .catch((err) => console.error('[git-light] app menu rebuild failed:', err))
    },
  )
  // Persisted choice wins; otherwise follow the OS locale. Detection is an OS
  // round-trip, so it must not hold up session restore.
  void resolveSystemLocale()
    .then((locale) => ui.setSystemLocale(locale))
    .catch((err) => console.error('[git-light] locale detection failed:', err))

  const tabs = useRepoTabsStore(pinia)
  try {
    tabs.hydrate(ui.openRepoTabs, ui.lastRepositoryPath)
  } catch (err) {
    console.error('[git-light] tabs hydrate failed:', err)
  }

  const repo = useRepositoryStore(pinia)
  const preferredPath = tabs.activePath ?? ui.lastRepositoryPath

  // Warm launch: paint the previous session's last snapshot right away and
  // revalidate it below. The restore splash stays for cold starts or when no
  // usable snapshot exists.
  const persisted = loadPersistedTabSnapshot()
  if (
    persisted &&
    preferredPath &&
    sameRepoPath(persisted.repository.path || persisted.path, preferredPath)
  ) {
    const cachedPath = persisted.repository.path || persisted.path
    try {
      applyCachedTabState(repo, persisted)
      repo.screen = 'main'
      tabs.addTab(
        cachedPath,
        persisted.repository.name,
        repositoryTabPath(cachedPath, persisted.worktrees),
      )
      ui.setLastRepositoryPath(cachedPath)
    } catch (err) {
      console.error('[git-light] startup snapshot restore failed:', err)
      repo.screen = 'restoring'
    }
  }

  let initFailed = false
  const initPromise = repo.init().catch((err) => {
    console.error('[git-light] backend init failed (is the Tauri IPC reachable?):', err)
    initFailed = true
  })

  if (useMock && typeof repo.loadMock === 'function') {
    await initPromise
    if (initFailed) {
      // No backend, no restore: fall back to the startup picker instead of
      // leaving the restore splash on screen forever.
      repo.screen = 'startup'
      return
    }
    try {
      tabs.syncFromRecent(repo.recentRepos)
    } catch (err) {
      console.error('[git-light] tabs sync failed:', err)
    }
    try {
      await repo.loadMock()
    } catch (err) {
      console.error('[git-light] mock load failed:', err)
      repo.screen = 'startup'
    }
  } else {
    const open = (path: string): Promise<boolean> => repo.openRepository(path, { silent: true })
    // Start opening the preferred repository while repo.init finishes its
    // recents round-trip, instead of stacking the two IPCs.
    let openedPath: string | null = null
    if (preferredPath) {
      try {
        if (await open(preferredPath)) openedPath = preferredPath
      } catch (err) {
        console.error(`[git-light] failed to restore ${preferredPath}:`, err)
      }
    }
    await initPromise
    if (initFailed) {
      repo.screen = 'startup'
      return
    }
    try {
      tabs.syncFromRecent(repo.recentRepos)
    } catch (err) {
      console.error('[git-light] tabs sync failed:', err)
    }
    if (!openedPath) {
      try {
        const remaining = startupRepositoryCandidates(
          tabs.tabs,
          ui.lastRepositoryPath,
          repo.recentRepos,
        ).filter((path) => !preferredPath || !sameRepoPath(path, preferredPath))
        openedPath = await restoreSession(remaining, open)
      } catch (err) {
        console.error('[git-light] session restore failed:', err)
      }
    }
    if (openedPath) {
      ui.setLastRepositoryPath(openedPath)
      tabs.setActive(openedPath)
      if (tabs.tabs.length > 1) {
        // Warm the other tabs after the visible repository has painted: doing
        // it inline competes with the first snapshot for git processes.
        const visiblePath = openedPath
        window.setTimeout(() => void preloadSavedTabs(repo, tabs.tabs, visiblePath), 500)
      }
    } else {
      if (ui.lastRepositoryPath) ui.setLastRepositoryPath(null)
      // Nothing restorable: this is a genuine first open, so show the picker.
      repo.screen = 'startup'
    }
  }

  // Safety net: any path that neither opened a repository nor reached the
  // startup screen must not strand the user on the restore splash.
  if (repo.screen === 'restoring' && !repo.repository) repo.screen = 'startup'

  if (isTauri()) {
    // Startup update check (3s delay, snooze-aware).
    window.setTimeout(() => {
      void import('@/lib/tauri/updateCheck')
        .then(({ runUpdateCheck }) => runUpdateCheck('startup'))
        .catch((err) => console.error('[git-light] update check failed:', err))
    }, 3000)
    void import('@/lib/tauri/appMenu')
      .then(({ setupAppMenu }) => setupAppMenu())
      .catch((err) => console.error('[git-light] app menu setup failed:', err))
  }
}

bootstrap().catch((err) => console.error('[git-light] bootstrap failed:', err))
