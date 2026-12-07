import { Menu, MenuItem, PredefinedMenuItem, Submenu, CheckMenuItem } from '@tauri-apps/api/menu'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  APP_HOMEPAGE,
  APP_NAME,
  APP_REPOSITORY,
} from '@shared/app/metadata'
import type { CommandId, KeyBinding } from '@/lib/keybindings'
import { translate } from '@/locales'
import { useUiStore } from '@/stores/ui'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoTabsStore } from '@/stores/repoTabs'
import {
  closeActiveRepositoryTab,
  reopenClosedRepositoryTab,
  switchToRepositoryTab,
} from '@/composables/useRepoActions'
import { cloneRepository, initRepository } from './repoCommands'
import { tauriAppRelaunch } from './commands'
import { RELEASES_PAGE_URL } from './updater'
import { openExternalUrl } from './appBridge'
import { runUpdateCheck } from './updateCheck'

export interface AppMenuLabels {
  checkForUpdates: string
  settings: string
  quit: string
  file: string
  newTab: string
  closeTab: string
  reopenClosedTab: string
  openRepository: string
  cloneRepository: string
  initRepository: string
  view: string
  edit: string
  cut: string
  copy: string
  paste: string
  selectAll: string
  relaunch: string
  fullscreen: string
  zoomIn: string
  zoomOut: string
  zoomReset: string
  window: string
  minimize: string
  zoomWindow: string
  tabs: string
  noOpenTabs: string
  help: string
  website: string
  github: string
  issues: string
  releases: string
}

/**
 * Native menu labels in the active locale. Built on demand (never at module
 * load) so switching language and rebuilding the menu picks up the change.
 */
export function appMenuLabels(): AppMenuLabels {
  return {
    checkForUpdates: translate('menu.checkForUpdates'),
    settings: translate('menu.settings'),
    quit: translate('menu.quit', { app: APP_NAME }),
    file: translate('menu.file'),
    newTab: translate('menu.newTab'),
    closeTab: translate('menu.closeTab'),
    reopenClosedTab: translate('menu.reopenClosedTab'),
    openRepository: translate('menu.openRepository'),
    cloneRepository: translate('menu.cloneRepository'),
    initRepository: translate('menu.initRepository'),
    view: translate('menu.view'),
    edit: translate('menu.edit'),
    cut: translate('menu.cut'),
    copy: translate('menu.copy'),
    paste: translate('menu.paste'),
    selectAll: translate('menu.selectAll'),
    relaunch: translate('menu.relaunch', { app: APP_NAME }),
    fullscreen: translate('menu.fullscreen'),
    zoomIn: translate('menu.zoomIn'),
    zoomOut: translate('menu.zoomOut'),
    zoomReset: translate('menu.zoomReset'),
    window: translate('menu.window'),
    minimize: translate('menu.minimize'),
    zoomWindow: translate('menu.zoomWindow'),
    tabs: translate('menu.tabs'),
    noOpenTabs: translate('menu.noOpenTabs'),
    help: translate('menu.help'),
    website: translate('menu.website'),
    github: translate('menu.github'),
    issues: translate('menu.issues'),
    releases: translate('menu.releases'),
  }
}

/** External links shown under the app menu; labels follow the active locale. */
export function helpItems(): { label: string; url: string }[] {
  const labels = appMenuLabels()
  return [
    { label: labels.website, url: APP_HOMEPAGE },
    { label: labels.github, url: APP_REPOSITORY },
    { label: labels.issues, url: `${APP_REPOSITORY}/issues` },
    { label: labels.releases, url: RELEASES_PAGE_URL },
  ]
}

/** Zoom bounds and step for the webview (1 = 100%). */
export const APP_ZOOM_MIN = 0.5
export const APP_ZOOM_MAX = 2
const APP_ZOOM_STEP = 0.1

/** Clamp a zoom factor into the supported range and round off float drift. */
export function clampZoom(value: number): number {
  const clamped = Math.min(APP_ZOOM_MAX, Math.max(APP_ZOOM_MIN, value))
  return Math.round(clamped * 100) / 100
}

/** Step a zoom factor up (+1) or down (-1), clamped to the supported range. */
export function nextZoom(current: number, direction: 1 | -1): number {
  return clampZoom(current + direction * APP_ZOOM_STEP)
}

const ACCELERATOR_KEYS: Record<string, string> = {
  '=': 'Equal',
  '-': 'Minus',
  ',': 'Comma',
  '.': 'Period',
  '/': 'Slash',
  ';': 'Semicolon',
  "'": 'Quote',
  '`': 'Backquote',
  '[': 'BracketLeft',
  ']': 'BracketRight',
  '\\': 'Backslash',
  tab: 'Tab',
  space: 'Space',
  enter: 'Enter',
  escape: 'Escape',
  backspace: 'Backspace',
  delete: 'Delete',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
}

/** Convert an app keybinding to a Tauri menu accelerator, or null when unsupported. */
export function bindingToAccelerator(binding: KeyBinding): string | null {
  const key =
    ACCELERATOR_KEYS[binding.key] ?? (/^[a-z0-9]$/.test(binding.key) ? binding.key.toUpperCase() : null)
  if (!key) return null
  const parts: string[] = []
  if (binding.ctrlMeta) parts.push('CmdOrCtrl')
  if (binding.alt) parts.push('Alt')
  if (binding.shift) parts.push('Shift')
  parts.push(key)
  return parts.join('+')
}

function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return true
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    ''
  return /mac/i.test(platform)
}

/** Resolve the accelerator for a command from the live keymap, with a fallback. */
function acceleratorFor(command: CommandId, fallback?: string): string | undefined {
  const bindings = useUiStore().keybindings[command] ?? []
  for (const binding of bindings) {
    const accelerator = bindingToAccelerator(binding)
    if (accelerator) return accelerator
  }
  return fallback
}

let zoomLevel = 1

async function applyZoom(next: number): Promise<void> {
  zoomLevel = clampZoom(next)
  try {
    await getCurrentWebview().setZoom(zoomLevel)
  } catch (err) {
    console.error('[git-light] set zoom failed:', err)
  }
}

async function minimizeWindow(): Promise<void> {
  try {
    await getCurrentWindow().minimize()
  } catch (err) {
    console.error('[git-light] minimize window failed:', err)
  }
}

/** macOS-style "Zoom": toggle between maximized and restored window size. */
async function toggleMaximizeWindow(): Promise<void> {
  try {
    const win = getCurrentWindow()
    if (await win.isMaximized()) await win.unmaximize()
    else await win.maximize()
  } catch (err) {
    console.error('[git-light] toggle maximize failed:', err)
  }
}

async function toggleFullscreen(): Promise<void> {
  try {
    const win = getCurrentWindow()
    const wasFullscreen = await win.isFullscreen()
    await win.setFullscreen(!wasFullscreen)
  } catch (err) {
    console.error('[git-light] toggle fullscreen failed:', err)
  }
}

function relaunch(): void {
  void tauriAppRelaunch().catch((err) => console.error('[git-light] relaunch failed:', err))
}

let tabsSubmenu: Submenu | null = null
let tabsSubscribed = false
let tabsRefreshTimer: ReturnType<typeof setTimeout> | undefined
let tabsRefreshChain: Promise<void> = Promise.resolve()

/** Rebuild the Window → Tabs submenu from the current tabs store. */
async function refreshTabsMenu(): Promise<void> {
  const labels = appMenuLabels()
  const submenu = tabsSubmenu
  if (!submenu) return
  const tabsStore = useRepoTabsStore()
  const existing = await submenu.items()
  for (const item of existing) await submenu.remove(item)

  const tabs = tabsStore.tabs
  if (tabs.length === 0) {
    const empty = await MenuItem.new({
      id: 'window-tab-empty',
      text: labels.noOpenTabs,
      enabled: false,
    })
    await submenu.append(empty)
    return
  }

  const items = await Promise.all(
    tabs.map((tab, index) =>
      CheckMenuItem.new({
        id: `window-tab-${index}`,
        text: tab.name,
        checked: tab.path === tabsStore.activePath,
        action: () => {
          void switchToRepositoryTab(tab.path)
        },
      }),
    ),
  )
  await submenu.append(items)
}

function scheduleTabsRefresh(): void {
  if (tabsRefreshTimer) return
  tabsRefreshTimer = setTimeout(() => {
    tabsRefreshTimer = undefined
    // Chain refreshes so overlapping tab mutations cannot interleave the
    // remove/append calls on the live native submenu.
    tabsRefreshChain = tabsRefreshChain
      .then(refreshTabsMenu)
      .catch((err) => console.error('[git-light] tabs menu refresh failed:', err))
  }, 30)
}

/** Build + install the native app/window menu. */
export async function setupAppMenu(): Promise<void> {
  const labels = appMenuLabels()
  const ui = useUiStore()
  const repo = useRepositoryStore()
  const isMac = isMacPlatform()

  const about = await MenuItem.new({
    id: 'about',
    text: translate('menu.about', { app: APP_NAME }),
    action: () => {
      ui.openAbout()
    },
  })
  const checkUpdates = await MenuItem.new({
    id: 'check-for-updates',
    text: labels.checkForUpdates,
    action: () => {
      void runUpdateCheck('menu').catch((err) =>
        console.error('[git-light] update check failed:', err),
      )
    },
  })
  const settings = await MenuItem.new({
    id: 'open-settings',
    text: labels.settings,
    accelerator: 'CmdOrCtrl+Comma',
    action: () => {
      ui.openSettings()
    },
  })
  const appLinks = await Promise.all(
    helpItems().map((entry) =>
      MenuItem.new({
        id: `app-link-${entry.label}`,
        text: entry.label,
        action: () => {
          void openExternalUrl(entry.url)
        },
      }),
    ),
  )

  const appItems: Array<Submenu | MenuItem | PredefinedMenuItem | CheckMenuItem> = [about]
  appItems.push(await PredefinedMenuItem.new({ item: 'Separator' }), checkUpdates, settings)
  appItems.push(await PredefinedMenuItem.new({ item: 'Separator' }), ...appLinks)
  if (isMac) {
    appItems.push(
      await PredefinedMenuItem.new({ item: 'Separator' }),
      await PredefinedMenuItem.new({ item: 'Hide' }),
      await PredefinedMenuItem.new({ item: 'HideOthers' }),
      await PredefinedMenuItem.new({ item: 'ShowAll' }),
    )
  }
  appItems.push(
    await PredefinedMenuItem.new({ item: 'Separator' }),
    await PredefinedMenuItem.new({ item: 'Quit', text: labels.quit }),
  )
  const appSubmenu = await Submenu.new({ id: 'app', text: APP_NAME, items: appItems })

  const fileSubmenu = await Submenu.new({
    id: 'file',
    text: labels.file,
    items: [
      await MenuItem.new({
        id: 'new-tab',
        text: labels.newTab,
        accelerator: acceleratorFor('newTab', 'CmdOrCtrl+T'),
        action: () => {
          void repo.pickAndOpenRepository()
        },
      }),
      await MenuItem.new({
        id: 'close-tab',
        text: labels.closeTab,
        accelerator: acceleratorFor('closeTab', 'CmdOrCtrl+W'),
        action: () => {
          void closeActiveRepositoryTab()
        },
      }),
      await MenuItem.new({
        id: 'reopen-closed-tab',
        text: labels.reopenClosedTab,
        accelerator: acceleratorFor('reopenClosedTab', 'CmdOrCtrl+Shift+T'),
        action: () => {
          void reopenClosedRepositoryTab()
        },
      }),
      await PredefinedMenuItem.new({ item: 'Separator' }),
      await MenuItem.new({
        id: 'file-clone-repository',
        text: labels.cloneRepository,
        action: () => {
          void cloneRepository()
        },
      }),
      await MenuItem.new({
        id: 'file-init-repository',
        text: labels.initRepository,
        action: () => {
          void initRepository()
        },
      }),
      await MenuItem.new({
        id: 'file-open-repository',
        text: labels.openRepository,
        action: () => {
          void repo.pickAndOpenRepository()
        },
      }),
    ],
  })

  // Native clipboard shortcuts (cut/copy/paste/select all) only exist while
  // the app menu carries the matching predefined items; without this menu a
  // custom Tauri menu drops them for every text field in the webview.
  const editSubmenu = await Submenu.new({
    id: 'edit',
    text: labels.edit,
    items: [
      await PredefinedMenuItem.new({ item: 'Cut', text: labels.cut }),
      await PredefinedMenuItem.new({ item: 'Copy', text: labels.copy }),
      await PredefinedMenuItem.new({ item: 'Paste', text: labels.paste }),
      await PredefinedMenuItem.new({ item: 'SelectAll', text: labels.selectAll }),
    ],
  })

  const viewSubmenu = await Submenu.new({
    id: 'view',
    text: labels.view,
    items: [
      await MenuItem.new({
        id: 'relaunch',
        text: labels.relaunch,
        action: relaunch,
      }),
      await MenuItem.new({
        id: 'toggle-fullscreen',
        text: labels.fullscreen,
        accelerator: isMac ? 'Ctrl+Cmd+F' : 'F11',
        action: () => {
          void toggleFullscreen()
        },
      }),
      await PredefinedMenuItem.new({ item: 'Separator' }),
      await MenuItem.new({
        id: 'zoom-in',
        text: labels.zoomIn,
        accelerator: 'CmdOrCtrl+Shift+Equal',
        action: () => {
          void applyZoom(nextZoom(zoomLevel, 1))
        },
      }),
      await MenuItem.new({
        id: 'zoom-out',
        text: labels.zoomOut,
        accelerator: 'CmdOrCtrl+Shift+Minus',
        action: () => {
          void applyZoom(nextZoom(zoomLevel, -1))
        },
      }),
      await MenuItem.new({
        id: 'zoom-reset',
        text: labels.zoomReset,
        accelerator: 'CmdOrCtrl+Shift+0',
        action: () => {
          void applyZoom(1)
        },
      }),
    ],
  })

  tabsSubmenu = await Submenu.new({ id: 'window-tabs', text: labels.tabs, items: [] })
  const windowSubmenu = await Submenu.new({
    id: 'window',
    text: labels.window,
    items: [
      await MenuItem.new({
        id: 'window-minimize',
        text: labels.minimize,
        action: () => {
          void minimizeWindow()
        },
      }),
      await MenuItem.new({
        id: 'window-zoom',
        text: labels.zoomWindow,
        action: () => {
          void toggleMaximizeWindow()
        },
      }),
      await PredefinedMenuItem.new({ item: 'Separator' }),
      tabsSubmenu,
    ],
  })

  const helpEntries = await Promise.all(
    helpItems().map((entry) =>
      MenuItem.new({
        id: `help-${entry.label}`,
        text: entry.label,
        action: () => {
          void openExternalUrl(entry.url)
        },
      }),
    ),
  )
  const helpSubmenu = await Submenu.new({
    id: 'help',
    text: labels.help,
    items: helpEntries,
  })

  const menu = await Menu.new({
    items: [appSubmenu, fileSubmenu, editSubmenu, viewSubmenu, windowSubmenu, helpSubmenu],
  })
  await menu.setAsAppMenu()
  await menu.setAsWindowMenu()
  if (isMac) {
    await windowSubmenu.setAsWindowsMenuForNSApp()
    await helpSubmenu.setAsHelpMenuForNSApp()
  }

  await refreshTabsMenu()
  if (!tabsSubscribed) {
    tabsSubscribed = true
    useRepoTabsStore().$subscribe(scheduleTabsRefresh, { detached: true })
  }
}
