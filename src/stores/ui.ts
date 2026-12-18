import { defineStore } from 'pinia'
import type { GraphScope } from '@shared/git/models'
import { syncThemePreference } from '@/lib/applyTheme'
import { applyFontScale } from '@/lib/applyFontScale'
import { setRemoteAvatarsEnabled } from '@/lib/avatarCache'
import { applyLocale, DEFAULT_LOCALE, isAppLocale, type AppLocale } from '@/lib/locales'
import { defaultKeymap, sanitizeKeymap, type CommandId, type KeyBinding, type Keymap } from '@/lib/keybindings'
import {
  clampAutoFetchIntervalSec,
  clampCommitGraphLimit,
  clampColumnWidth,
  clampEditorFontSize,
  clampEditorTabSize,
  clampFontScale,
  clampLeftSidebarSize,
  clampRightSidebarSize,
  clampSectionHeight,
  clampWorkingTreeChangesSize,
  shouldCollapseLeftSidebar,
  shouldCollapseRightSidebar,
  DEFAULT_COLUMNS,
  SECTION_KEYS,
  DEFAULT_COLUMN_WIDTHS,
  DEFAULT_FONT_SCALE,
  DEFAULT_PULL_DEFAULT,
  DEFAULT_SECTIONS,
  DEFAULT_STATUS_BAR_ITEMS,
  DEFAULT_VISIBLE_SECTIONS,
  defaultPreferences,
  mergePreferences,
  sanitizeMergeTool,
  sanitizePullDefault,
  stepFontScale,
  type CommitColumnKey,
  type CommitColumnWidthKey,
  type DiffViewMode,
  type FileListView,
  type HiddenAuthor,
  type HiddenBranchesRepo,
  type HiddenRemotesRepo,
  type HiddenStashesRepo,
  type HiddenTagsRepo,
  type SoloRefsRepo,
  type PullDefault,
  type RepoTabPref,
  type SectionKey,
  type SidebarSectionState,
  type StatusBarItemKey,
  type UiMode,
  type UserPreferences,
  ZOOM_MAX,
  ZOOM_MIN,
} from '@/lib/preferences'
import { DEFAULT_CUSTOM_THEME, type CustomTheme } from '@/lib/customTheme'
import { applyEditorAppearance } from '@/lib/editorAppearance'
import { applySyntaxTheme, DEFAULT_SYNTAX_THEME, type SyntaxThemeId } from '@/lib/syntaxThemes'
import { currentPreferencesKey, preferencesKeyFor, DEFAULT_PROFILE_ID } from '@/lib/profiles'
import type { ThemePreference } from '@/lib/themes'

const LEGACY_STORE_KEY = 'git-light:ui'
let persistTimer: ReturnType<typeof setTimeout> | undefined
let persistenceBound = false

function readPersisted(): Partial<UserPreferences> | null {
  try {
    const key = currentPreferencesKey()
    const raw =
      localStorage.getItem(key) ??
      (key === preferencesKeyFor(DEFAULT_PROFILE_ID) ? localStorage.getItem(LEGACY_STORE_KEY) : null)
    return raw ? (JSON.parse(raw) as Partial<UserPreferences>) : null
  } catch {
    return null
  }
}

function writePersisted(state: UserPreferences): void {
  try {
    localStorage.setItem(currentPreferencesKey(), JSON.stringify(state))
  } catch {
    /* ignore */
  }
}

function snapshot(state: {
  leftSize: number
  rightSize: number
  workingTreeChangesSize: number
  leftCollapsed: boolean
  rightCollapsed: boolean
  sections: Record<string, boolean>
  sectionOrder: SectionKey[]
  sectionHeights: Record<string, number>
  visibleSections: Record<string, boolean>
  statusBarItems: Record<string, boolean>
  compactToolbar: boolean
  columns: UserPreferences['columns']
  columnWidths: UserPreferences['columnWidths']
  graphScopeAll: boolean
  graphOnlyMyWork: boolean
  hiddenAuthors: HiddenAuthor[]
  hiddenBranchesByRepo: HiddenBranchesRepo[]
  hiddenStashesByRepo: HiddenStashesRepo[]
  hiddenTagsByRepo: HiddenTagsRepo[]
  hiddenRemotesByRepo: HiddenRemotesRepo[]
  soloRefsByRepo: SoloRefsRepo[]
  commitGraphLimit: number
  showTimeMarkers: boolean
  showMergeIndicators: boolean
  fileListView: FileListView
  lastRepositoryPath: string | null
  openRepoTabs: RepoTabPref[]
  diffViewMode: DiffViewMode
  editorFontFamily: string
  editorFontSize: number
  editorTabSize: number
  editorShowMonospaceFonts: boolean
  editorSyntaxHighlighting: boolean
  editorShowLineNumbers: boolean
  editorWordWrap: boolean
  theme: ThemePreference
  customTheme: CustomTheme
  syntaxTheme: SyntaxThemeId
  fontScale: number
  uiMode: UiMode
  locale: AppLocale | null
  ignoreWhitespace: boolean
  signOffCommit: boolean
  signCommit: boolean
  remoteAvatars: boolean
  autoFetchIntervalSec: number
  pullDefault: PullDefault
  mergeTool: string
  keybindings: Keymap
}): UserPreferences {
  return {
    leftSize: state.leftSize,
    rightSize: state.rightSize,
    workingTreeChangesSize: state.workingTreeChangesSize,
    leftCollapsed: state.leftCollapsed,
    rightCollapsed: state.rightCollapsed,
    sections: state.sections,
    sectionOrder: state.sectionOrder,
    sectionHeights: state.sectionHeights,
    visibleSections: state.visibleSections,
    statusBarItems: state.statusBarItems,
    compactToolbar: state.compactToolbar,
    columns: state.columns,
    columnWidths: state.columnWidths,
    graphScopeAll: state.graphScopeAll,
    graphOnlyMyWork: state.graphOnlyMyWork,
    hiddenAuthors: state.hiddenAuthors,
    hiddenBranchesByRepo: state.hiddenBranchesByRepo,
    hiddenStashesByRepo: state.hiddenStashesByRepo,
    hiddenTagsByRepo: state.hiddenTagsByRepo,
    hiddenRemotesByRepo: state.hiddenRemotesByRepo,
    soloRefsByRepo: state.soloRefsByRepo,
    commitGraphLimit: state.commitGraphLimit,
    showTimeMarkers: state.showTimeMarkers,
    showMergeIndicators: state.showMergeIndicators,
    fileListView: state.fileListView,
    lastRepositoryPath: state.lastRepositoryPath,
    openRepoTabs: state.openRepoTabs,
    diffViewMode: state.diffViewMode,
    editorFontFamily: state.editorFontFamily,
    editorFontSize: state.editorFontSize,
    editorTabSize: state.editorTabSize,
    editorShowMonospaceFonts: state.editorShowMonospaceFonts,
    editorSyntaxHighlighting: state.editorSyntaxHighlighting,
    editorShowLineNumbers: state.editorShowLineNumbers,
    editorWordWrap: state.editorWordWrap,
    theme: state.theme,
    customTheme: state.customTheme,
    syntaxTheme: state.syntaxTheme,
    fontScale: state.fontScale,
    uiMode: state.uiMode,
    locale: state.locale,
    ignoreWhitespace: state.ignoreWhitespace,
    signOffCommit: state.signOffCommit,
    signCommit: state.signCommit,
    remoteAvatars: state.remoteAvatars,
    autoFetchIntervalSec: state.autoFetchIntervalSec,
    pullDefault: state.pullDefault,
    mergeTool: state.mergeTool,
    keybindings: state.keybindings,
  }
}

export const useUiStore = defineStore('ui', {
  state: () => ({
    leftSize: 18,
    rightSize: 24,
    workingTreeChangesSize: defaultPreferences().workingTreeChangesSize,
    leftCollapsed: false,
    rightCollapsed: false,
    /** Right panel closed by a double-clicked commit; shows no collapse rail. */
    rightHidden: false,
    sections: { ...DEFAULT_SECTIONS } as Record<string, boolean>,
    sectionOrder: [] as SectionKey[],
    sectionHeights: {} as Record<string, number>,
    visibleSections: { ...DEFAULT_VISIBLE_SECTIONS } as Record<string, boolean>,
    statusBarItems: { ...DEFAULT_STATUS_BAR_ITEMS } as Record<string, boolean>,
    compactToolbar: defaultPreferences().compactToolbar,
    columns: { ...DEFAULT_COLUMNS },
    columnWidths: { ...DEFAULT_COLUMN_WIDTHS },
    graphScopeAll: true,
    graphOnlyMyWork: false,
    hiddenAuthors: [] as HiddenAuthor[],
    hiddenBranchesByRepo: [] as HiddenBranchesRepo[],
    hiddenStashesByRepo: [] as HiddenStashesRepo[],
    hiddenTagsByRepo: [] as HiddenTagsRepo[],
    hiddenRemotesByRepo: [] as HiddenRemotesRepo[],
    soloRefsByRepo: [] as SoloRefsRepo[],
    commitGraphLimit: defaultPreferences().commitGraphLimit,
    showTimeMarkers: true,
    showMergeIndicators: true,
    fileListView: 'path' as FileListView,
    lastRepositoryPath: null as string | null,
    openRepoTabs: [] as RepoTabPref[],
    diffViewMode: 'inline' as DiffViewMode,
    editorFontFamily: defaultPreferences().editorFontFamily,
    editorFontSize: defaultPreferences().editorFontSize,
    editorTabSize: defaultPreferences().editorTabSize,
    editorShowMonospaceFonts: defaultPreferences().editorShowMonospaceFonts,
    editorSyntaxHighlighting: defaultPreferences().editorSyntaxHighlighting,
    editorShowLineNumbers: defaultPreferences().editorShowLineNumbers,
    editorWordWrap: defaultPreferences().editorWordWrap,
    theme: defaultPreferences().theme,
    customTheme: defaultPreferences().customTheme,
    syntaxTheme: DEFAULT_SYNTAX_THEME as SyntaxThemeId,
    fontScale: defaultPreferences().fontScale,
    uiMode: defaultPreferences().uiMode,
    locale: null as AppLocale | null,
    /** OS/browser locale, used when the user has no explicit preference. */
    systemLocale: DEFAULT_LOCALE as AppLocale,
    ignoreWhitespace: false,
    signOffCommit: false,
    signCommit: false,
    remoteAvatars: true,
    autoFetchIntervalSec: defaultPreferences().autoFetchIntervalSec,
    pullDefault: DEFAULT_PULL_DEFAULT as PullDefault,
    mergeTool: defaultPreferences().mergeTool,
    keybindings: defaultKeymap(),
    commandPaletteOpen: false,
    settingsOpen: false,
    /** Settings row to scroll to when the dialog opens (e.g. from a diff header). */
    settingsAnchor: null as string | null,
    aboutOpen: false,
    leftCollapseHint: false,
    rightCollapseHint: false,
    leftCollapsedBeforeDiff: null as boolean | null,
    suppressPaneAnimation: false,
  }),
  getters: {
    graphScope(state): GraphScope {
      return state.graphScopeAll ? 'all' : 'head'
    },
    clampedCommitGraphLimit(state): number {
      return clampCommitGraphLimit(state.commitGraphLimit)
    },
    isAdvanced(state): boolean {
      return state.uiMode === 'advanced'
    },
    /** Locale the UI is rendered in: explicit choice, else detected system. */
    resolvedLocale(state): AppLocale {
      return state.locale ?? state.systemLocale
    },
    /** App-wide zoom as a whole percentage (e.g. `110` for 1.1). */
    zoomPercent(state): number {
      return Math.round(state.fontScale * 100)
    },
    canZoomIn(state): boolean {
      return state.fontScale < ZOOM_MAX
    },
    canZoomOut(state): boolean {
      return state.fontScale > ZOOM_MIN
    },
  },
  actions: {
    async hydrate(): Promise<void> {
      this.applyPreferences(mergePreferences(readPersisted()))
      if (persistenceBound) return
      persistenceBound = true
      this.$subscribe(() => {
        clearTimeout(persistTimer)
        persistTimer = setTimeout(() => this.persistNow(), 200)
      })
      window.addEventListener('beforeunload', () => this.persistNow())
    },
    /** Re-reads preferences for the active profile (used after a profile switch). */
    reloadPreferences(): void {
      this.applyPreferences(mergePreferences(readPersisted()))
      this.syncLocale()
    },
    /** Applies a full preference set and its visible side effects. */
    applyPreferences(saved: UserPreferences): void {
      this.leftSize = saved.leftSize
      this.rightSize = saved.rightSize
      this.workingTreeChangesSize = saved.workingTreeChangesSize
      this.leftCollapsed = saved.leftCollapsed
      this.rightCollapsed = saved.rightCollapsed
      this.rightHidden = false
      this.sections = { ...saved.sections }
      this.sectionOrder = [...saved.sectionOrder]
      this.sectionHeights = { ...saved.sectionHeights }
      this.visibleSections = { ...saved.visibleSections }
      this.statusBarItems = { ...saved.statusBarItems }
      this.compactToolbar = saved.compactToolbar
      this.columns = saved.columns
      this.columnWidths = saved.columnWidths
      this.graphScopeAll = saved.graphScopeAll
      this.graphOnlyMyWork = saved.graphOnlyMyWork
      this.hiddenAuthors = saved.hiddenAuthors.map((author) => ({ ...author }))
      this.hiddenBranchesByRepo = saved.hiddenBranchesByRepo.map((entry) => ({
        path: entry.path,
        branchIds: [...entry.branchIds],
      }))
      this.hiddenStashesByRepo = saved.hiddenStashesByRepo.map((entry) => ({
        path: entry.path,
        shas: [...entry.shas],
      }))
      this.hiddenTagsByRepo = saved.hiddenTagsByRepo.map((entry) => ({
        path: entry.path,
        names: [...entry.names],
      }))
      this.hiddenRemotesByRepo = saved.hiddenRemotesByRepo.map((entry) => ({
        path: entry.path,
        names: [...entry.names],
      }))
      this.soloRefsByRepo = saved.soloRefsByRepo.map((entry) => ({
        path: entry.path,
        refs: [...entry.refs],
      }))
      this.commitGraphLimit = saved.commitGraphLimit
      this.showTimeMarkers = saved.showTimeMarkers
      this.showMergeIndicators = saved.showMergeIndicators
      this.fileListView = saved.fileListView
      this.lastRepositoryPath = saved.lastRepositoryPath
      this.openRepoTabs = saved.openRepoTabs.map((tab) => ({ ...tab }))
      this.diffViewMode = saved.diffViewMode
      this.editorFontFamily = saved.editorFontFamily
      this.editorFontSize = saved.editorFontSize
      this.editorTabSize = saved.editorTabSize
      this.editorShowMonospaceFonts = saved.editorShowMonospaceFonts
      this.editorSyntaxHighlighting = saved.editorSyntaxHighlighting
      this.editorShowLineNumbers = saved.editorShowLineNumbers
      this.editorWordWrap = saved.editorWordWrap
      this.theme = saved.theme
      this.customTheme = { ...saved.customTheme }
      this.syntaxTheme = saved.syntaxTheme
      this.fontScale = saved.fontScale
      this.uiMode = saved.uiMode
      this.locale = saved.locale
      this.ignoreWhitespace = saved.ignoreWhitespace
      this.signOffCommit = saved.signOffCommit
      this.signCommit = saved.signCommit
      this.remoteAvatars = saved.remoteAvatars
      setRemoteAvatarsEnabled(saved.remoteAvatars)
      this.autoFetchIntervalSec = saved.autoFetchIntervalSec
      this.pullDefault = saved.pullDefault
      this.mergeTool = saved.mergeTool
      this.keybindings = saved.keybindings ? sanitizeKeymap(saved.keybindings) : defaultKeymap()
      if (typeof document !== 'undefined') {
        syncThemePreference(this.theme, this.customTheme)
        applySyntaxTheme(this.syntaxTheme)
        void applyFontScale(this.fontScale)
        this.syncEditorAppearance()
      }
    },
    /** Current preferences object, e.g. to seed a copied profile. */
    preferencesSnapshot(): UserPreferences {
      return snapshot(this)
    },
    persistNow(): void {
      clearTimeout(persistTimer)
      persistTimer = undefined
      writePersisted(
        snapshot({
          leftSize: this.leftSize,
          rightSize: this.rightSize,
          workingTreeChangesSize: this.workingTreeChangesSize,
          leftCollapsed: this.leftCollapsed,
          rightCollapsed: this.rightCollapsed,
          sections: this.sections,
          sectionOrder: this.sectionOrder,
          sectionHeights: this.sectionHeights,
          visibleSections: this.visibleSections,
          statusBarItems: this.statusBarItems,
          compactToolbar: this.compactToolbar,
          columns: this.columns,
          columnWidths: this.columnWidths,
          graphScopeAll: this.graphScopeAll,
          graphOnlyMyWork: this.graphOnlyMyWork,
          hiddenAuthors: this.hiddenAuthors,
          hiddenBranchesByRepo: this.hiddenBranchesByRepo,
          hiddenStashesByRepo: this.hiddenStashesByRepo,
          hiddenTagsByRepo: this.hiddenTagsByRepo,
          hiddenRemotesByRepo: this.hiddenRemotesByRepo,
          soloRefsByRepo: this.soloRefsByRepo,
          commitGraphLimit: this.clampedCommitGraphLimit,
          showTimeMarkers: this.showTimeMarkers,
          showMergeIndicators: this.showMergeIndicators,
          fileListView: this.fileListView,
          lastRepositoryPath: this.lastRepositoryPath,
          openRepoTabs: this.openRepoTabs,
          diffViewMode: this.diffViewMode,
          editorFontFamily: this.editorFontFamily,
          editorFontSize: this.editorFontSize,
          editorTabSize: this.editorTabSize,
          editorShowMonospaceFonts: this.editorShowMonospaceFonts,
          editorSyntaxHighlighting: this.editorSyntaxHighlighting,
          editorShowLineNumbers: this.editorShowLineNumbers,
          editorWordWrap: this.editorWordWrap,
          theme: this.theme,
          customTheme: this.customTheme,
          syntaxTheme: this.syntaxTheme,
          fontScale: this.fontScale,
          uiMode: this.uiMode,
          locale: this.locale,
          ignoreWhitespace: this.ignoreWhitespace,
          signOffCommit: this.signOffCommit,
          signCommit: this.signCommit,
          remoteAvatars: this.remoteAvatars,
          autoFetchIntervalSec: this.autoFetchIntervalSec,
          pullDefault: this.pullDefault,
          mergeTool: this.mergeTool,
          keybindings: this.keybindings,
        }),
      )
    },
    setLeftSize(size: number): void {
      if (shouldCollapseLeftSidebar(size)) {
        this.leftCollapsed = true
        return
      }
      this.leftSize = clampLeftSidebarSize(size)
    },
    setRightSize(size: number): void {
      if (shouldCollapseRightSidebar(size)) {
        this.rightCollapsed = true
        return
      }
      this.rightSize = clampRightSidebarSize(size)
    },
    setLeftCollapseHint(active: boolean): void {
      this.leftCollapseHint = active
    },
    setRightCollapseHint(active: boolean): void {
      this.rightCollapseHint = active
    },
    clearSidebarCollapseHints(): void {
      this.leftCollapseHint = false
      this.rightCollapseHint = false
    },
    setWorkingTreeChangesSize(size: number): void {
      this.workingTreeChangesSize = clampWorkingTreeChangesSize(size)
    },
    openCommandPalette(): void {
      this.commandPaletteOpen = true
    },
    closeCommandPalette(): void {
      this.commandPaletteOpen = false
    },
    toggleCommandPalette(): void {
      this.commandPaletteOpen = !this.commandPaletteOpen
    },
    toggleLeft(): void {
      this.leftCollapsed = !this.leftCollapsed
    },
    toggleRight(): void {
      const visible = !this.rightCollapsed && !this.rightHidden
      this.rightHidden = false
      this.rightCollapsed = visible
    },
    /** Double-clicking a commit closes the right panel without leaving a rail. */
    hideRightForCommit(): void {
      this.suppressPaneAnimation = true
      this.rightHidden = true
    },
    /** Opening that commit again brings the panel back, on the commit's files. */
    showRightForCommit(): void {
      this.suppressPaneAnimation = true
      this.rightHidden = false
      this.rightCollapsed = false
    },
    autoCollapseLeftForDiff(): void {
      if (this.leftCollapsedBeforeDiff !== null) return
      this.leftCollapsedBeforeDiff = this.leftCollapsed
      if (!this.leftCollapsed) {
        this.leftCollapsed = true
        this.suppressPaneAnimation = true
      }
    },
    restoreLeftAfterDiff(): void {
      if (this.leftCollapsedBeforeDiff === null) return
      const wasExpanded = !this.leftCollapsedBeforeDiff
      this.leftCollapsedBeforeDiff = null
      if (wasExpanded) {
        this.leftCollapsed = false
        this.suppressPaneAnimation = true
      }
    },
    toggleSection(key: string): void {
      const opening = !this.isSectionOpen(key)
      this.sections = { ...this.sections, [key]: opening }
      this.recordSectionToggle(key, opening)
    },
    isSectionOpen(key: string): boolean {
      if (key in this.sections) return this.sections[key]!
      if (key in DEFAULT_SECTIONS) return DEFAULT_SECTIONS[key as SectionKey]
      return true
    },
    isSectionVisible(key: string): boolean {
      if (key in this.visibleSections) return this.visibleSections[key]!
      if (key in DEFAULT_VISIBLE_SECTIONS)
        return DEFAULT_VISIBLE_SECTIONS[key as SectionKey]
      return true
    },
    toggleSectionVisible(key: string): void {
      this.visibleSections = {
        ...this.visibleSections,
        [key]: !this.isSectionVisible(key),
      }
    },
    setSectionVisible(key: string, visible: boolean): void {
      this.visibleSections = { ...this.visibleSections, [key]: visible }
    },
    isStatusBarItemVisible(key: StatusBarItemKey): boolean {
      return this.statusBarItems[key] ?? DEFAULT_STATUS_BAR_ITEMS[key]
    },
    setStatusBarItemVisible(key: StatusBarItemKey, visible: boolean): void {
      this.statusBarItems = { ...this.statusBarItems, [key]: visible }
    },
    setCompactToolbar(value: boolean): void {
      this.compactToolbar = value
    },
    isColumnVisible(key: CommitColumnKey): boolean {
      return this.columns[key] ?? DEFAULT_COLUMNS[key]
    },
    toggleColumn(key: CommitColumnKey): void {
      this.columns[key] = !this.isColumnVisible(key)
    },
    setColumnVisible(key: CommitColumnKey, visible: boolean): void {
      this.columns[key] = visible
    },
    toggleTimeMarkers(): void {
      this.showTimeMarkers = !this.showTimeMarkers
    },
    setShowTimeMarkers(visible: boolean): void {
      this.showTimeMarkers = visible
    },
    toggleMergeIndicators(): void {
      this.showMergeIndicators = !this.showMergeIndicators
    },
    setShowMergeIndicators(visible: boolean): void {
      this.showMergeIndicators = visible
    },
    setColumnWidth(key: CommitColumnWidthKey, width: number): void {
      this.columnWidths[key] = clampColumnWidth(key, width)
    },
    resetColumnWidths(): void {
      this.columnWidths = { ...DEFAULT_COLUMN_WIDTHS }
    },
    setSectionOpen(key: string, open: boolean): void {
      this.sections = { ...this.sections, [key]: open }
      this.recordSectionToggle(key, open)
    },
    /** Opening appends to the tab order; closing removes it so reopening appends again. */
    recordSectionToggle(key: string, open: boolean): void {
      const order = this.sectionOrder.filter((entry) => entry !== key)
      if (open && (SECTION_KEYS as readonly string[]).includes(key)) {
        order.push(key as SectionKey)
      }
      this.sectionOrder = order
    },
    sectionHeight(key: string): number | null {
      return this.sectionHeights[key] ?? null
    },
    setSectionHeight(key: string, height: number | null): void {
      const next = { ...this.sectionHeights }
      if (height == null) delete next[key]
      else next[key] = clampSectionHeight(height)
      this.sectionHeights = next
    },
    sectionState(key: string): SidebarSectionState {
      if (!this.isSectionVisible(key)) return 'hidden'
      return this.isSectionOpen(key) ? 'expanded' : 'collapsed'
    },
    setSectionState(key: string, state: SidebarSectionState): void {
      if (state === 'hidden') {
        this.setSectionVisible(key, false)
        return
      }
      this.setSectionVisible(key, true)
      this.setSectionOpen(key, state === 'expanded')
    },
    setLeftVisible(visible: boolean): void {
      this.leftCollapsed = !visible
    },
    setRightVisible(visible: boolean): void {
      this.rightHidden = false
      this.rightCollapsed = !visible
    },
    setGraphScopeAll(value: boolean): void {
      this.graphScopeAll = value
    },
    setGraphOnlyMyWork(value: boolean): void {
      this.graphOnlyMyWork = value
    },
    hideAuthor(author: HiddenAuthor): void {
      if (/^\s*$/.test(author.key)) return
      const key = author.key.trim().toLowerCase()
      if (this.hiddenAuthors.some((entry) => entry.key === key)) return
      this.hiddenAuthors = [...this.hiddenAuthors, { key, label: author.label || key }]
    },
    unhideAuthor(key: string): void {
      const normalized = key.trim().toLowerCase()
      this.hiddenAuthors = this.hiddenAuthors.filter((entry) => entry.key !== normalized)
    },
    clearHiddenAuthors(): void {
      this.hiddenAuthors = []
    },
    hiddenBranchIdsFor(path: string | null | undefined): string[] {
      if (!path) return []
      return this.hiddenBranchesByRepo.find((entry) => entry.path === path)?.branchIds ?? []
    },
    isBranchHidden(path: string | null | undefined, branchId: string): boolean {
      return this.hiddenBranchIdsFor(path).includes(branchId)
    },
    setBranchHidden(
      path: string | null | undefined,
      branchId: string,
      hidden: boolean,
    ): void {
      if (!path) return
      const others = this.hiddenBranchesByRepo.filter((entry) => entry.path !== path)
      const current = new Set(this.hiddenBranchIdsFor(path))
      if (hidden) current.add(branchId)
      else current.delete(branchId)
      this.hiddenBranchesByRepo = current.size
        ? [...others, { path, branchIds: [...current] }]
        : others
    },
    toggleBranchHidden(path: string | null | undefined, branchId: string): void {
      this.setBranchHidden(path, branchId, !this.isBranchHidden(path, branchId))
    },
    clearHiddenBranches(path: string | null | undefined): void {
      if (!path) return
      this.hiddenBranchesByRepo = this.hiddenBranchesByRepo.filter(
        (entry) => entry.path !== path,
      )
    },
    hiddenStashShasFor(path: string | null | undefined): string[] {
      if (!path) return []
      return this.hiddenStashesByRepo.find((entry) => entry.path === path)?.shas ?? []
    },
    isStashHidden(path: string | null | undefined, sha: string): boolean {
      return this.hiddenStashShasFor(path).includes(sha)
    },
    setStashHidden(
      path: string | null | undefined,
      sha: string,
      hidden: boolean,
    ): void {
      if (!path || !sha) return
      const others = this.hiddenStashesByRepo.filter((entry) => entry.path !== path)
      const current = new Set(this.hiddenStashShasFor(path))
      if (hidden) current.add(sha)
      else current.delete(sha)
      this.hiddenStashesByRepo = current.size
        ? [...others, { path, shas: [...current] }]
        : others
    },
    toggleStashHidden(path: string | null | undefined, sha: string): void {
      this.setStashHidden(path, sha, !this.isStashHidden(path, sha))
    },
    hideAllStashes(path: string | null | undefined, shas: string[]): void {
      if (!path) return
      const unique = [...new Set(shas.filter(Boolean))]
      if (unique.length === 0) return
      const others = this.hiddenStashesByRepo.filter((entry) => entry.path !== path)
      this.hiddenStashesByRepo = [...others, { path, shas: unique }]
    },
    clearHiddenStashes(path: string | null | undefined): void {
      if (!path) return
      this.hiddenStashesByRepo = this.hiddenStashesByRepo.filter(
        (entry) => entry.path !== path,
      )
    },
    hiddenTagNamesFor(path: string | null | undefined): string[] {
      if (!path) return []
      return this.hiddenTagsByRepo.find((entry) => entry.path === path)?.names ?? []
    },
    isTagHidden(path: string | null | undefined, name: string): boolean {
      return this.hiddenTagNamesFor(path).includes(name)
    },
    toggleTagHidden(path: string | null | undefined, name: string): void {
      if (!path || !name) return
      const others = this.hiddenTagsByRepo.filter((entry) => entry.path !== path)
      const current = new Set(this.hiddenTagNamesFor(path))
      if (current.has(name)) current.delete(name)
      else current.add(name)
      this.hiddenTagsByRepo = current.size
        ? [...others, { path, names: [...current] }]
        : others
    },
    clearHiddenTags(path: string | null | undefined): void {
      if (!path) return
      this.hiddenTagsByRepo = this.hiddenTagsByRepo.filter((entry) => entry.path !== path)
    },
    hiddenRemoteNamesFor(path: string | null | undefined): string[] {
      if (!path) return []
      return this.hiddenRemotesByRepo.find((entry) => entry.path === path)?.names ?? []
    },
    isRemoteHidden(path: string | null | undefined, name: string): boolean {
      return this.hiddenRemoteNamesFor(path).includes(name)
    },
    toggleRemoteHidden(path: string | null | undefined, name: string): void {
      if (!path || !name) return
      const others = this.hiddenRemotesByRepo.filter((entry) => entry.path !== path)
      const current = new Set(this.hiddenRemoteNamesFor(path))
      if (current.has(name)) current.delete(name)
      else current.add(name)
      this.hiddenRemotesByRepo = current.size
        ? [...others, { path, names: [...current] }]
        : others
    },
    clearHiddenRemotes(path: string | null | undefined): void {
      if (!path) return
      this.hiddenRemotesByRepo = this.hiddenRemotesByRepo.filter((entry) => entry.path !== path)
    },
    soloRefsFor(path: string | null | undefined): string[] {
      if (!path) return []
      return this.soloRefsByRepo.find((entry) => entry.path === path)?.refs ?? []
    },
    isRefSoloed(path: string | null | undefined, key: string): boolean {
      return this.soloRefsFor(path).includes(key)
    },
    toggleSoloRef(path: string | null | undefined, key: string): void {
      if (!path || !key) return
      const others = this.soloRefsByRepo.filter((entry) => entry.path !== path)
      const current = new Set(this.soloRefsFor(path))
      if (current.has(key)) current.delete(key)
      else current.add(key)
      this.soloRefsByRepo = current.size
        ? [...others, { path, refs: [...current] }]
        : others
    },
    clearSoloRefs(path: string | null | undefined): void {
      if (!path) return
      this.soloRefsByRepo = this.soloRefsByRepo.filter((entry) => entry.path !== path)
    },
    setCommitGraphLimit(value: number): void {
      this.commitGraphLimit = clampCommitGraphLimit(value)
    },
    openSettings(anchor: string | null = null): void {
      this.settingsAnchor = anchor
      this.settingsOpen = true
    },
    closeSettings(): void {
      this.settingsOpen = false
      this.settingsAnchor = null
    },
    openAbout(): void {
      this.aboutOpen = true
    },
    closeAbout(): void {
      this.aboutOpen = false
    },
    setLastRepositoryPath(path: string | null): void {
      this.lastRepositoryPath = path
    },
    setOpenRepoTabs(tabs: RepoTabPref[], activePath: string | null): void {
      this.openRepoTabs = tabs.map((tab) => ({ ...tab }))
      this.lastRepositoryPath = activePath
    },
    setDiffViewMode(mode: DiffViewMode): void {
      this.diffViewMode = mode
    },
    setIgnoreWhitespace(value: boolean): void {
      this.ignoreWhitespace = value
    },
    setEditorFontFamily(fontFamily: string): void {
      this.editorFontFamily = fontFamily
      this.syncEditorAppearance()
    },
    setEditorFontSize(fontSize: number): void {
      this.editorFontSize = clampEditorFontSize(fontSize)
      this.syncEditorAppearance()
    },
    setEditorTabSize(tabSize: number): void {
      this.editorTabSize = clampEditorTabSize(tabSize)
      this.syncEditorAppearance()
    },
    setEditorShowMonospaceFonts(value: boolean): void {
      this.editorShowMonospaceFonts = value
    },
    setEditorSyntaxHighlighting(value: boolean): void {
      this.editorSyntaxHighlighting = value
    },
    setEditorShowLineNumbers(value: boolean): void {
      this.editorShowLineNumbers = value
    },
    setEditorWordWrap(value: boolean): void {
      this.editorWordWrap = value
    },
    syncEditorAppearance(): void {
      applyEditorAppearance({
        fontFamily: this.editorFontFamily,
        fontSize: this.editorFontSize,
        tabSize: this.editorTabSize,
      })
    },
    setSignOffCommit(value: boolean): void {
      this.signOffCommit = value
    },
    setSignCommit(value: boolean): void {
      this.signCommit = value
    },
    setRemoteAvatars(value: boolean): void {
      this.remoteAvatars = value
      setRemoteAvatarsEnabled(value)
    },
    setAutoFetchIntervalSec(value: number): void {
      this.autoFetchIntervalSec = clampAutoFetchIntervalSec(value)
    },
    setPullDefault(value: PullDefault): void {
      this.pullDefault = sanitizePullDefault(value)
    },
    setMergeTool(value: string): void {
      this.mergeTool = sanitizeMergeTool(value)
    },
    setFileListView(view: FileListView): void {
      this.fileListView = view
    },
    setTheme(theme: ThemePreference): void {
      this.theme = theme
      syncThemePreference(theme, this.customTheme)
    },
    setSyntaxTheme(theme: SyntaxThemeId): void {
      this.syntaxTheme = theme
      applySyntaxTheme(theme)
    },
    /** Updates one custom-theme color; live-applies when the custom theme is active. */
    setCustomThemeColor(key: keyof CustomTheme, value: string): void {
      this.customTheme = { ...this.customTheme, [key]: value }
      if (this.theme === 'custom') syncThemePreference(this.theme, this.customTheme)
    },
    resetCustomTheme(): void {
      this.customTheme = { ...DEFAULT_CUSTOM_THEME }
      if (this.theme === 'custom') syncThemePreference(this.theme, this.customTheme)
    },
    /** Sets the app-wide zoom, clamped to the supported range. */
    setFontScale(scale: number): void {
      this.fontScale = clampFontScale(scale)
      void applyFontScale(this.fontScale)
    },
    increaseZoom(): void {
      this.setFontScale(stepFontScale(this.fontScale, 1))
    },
    decreaseZoom(): void {
      this.setFontScale(stepFontScale(this.fontScale, -1))
    },
    resetZoom(): void {
      this.setFontScale(DEFAULT_FONT_SCALE)
    },
    setUiMode(mode: UiMode): void {
      this.uiMode = mode
    },
    /** Records the locale detected from the OS/browser and applies it. */
    setSystemLocale(locale: AppLocale): void {
      this.systemLocale = locale
      this.syncLocale()
    },
    /** `null` reverts to following the system locale. */
    setLocale(locale: AppLocale | null): void {
      this.locale = isAppLocale(locale) ? locale : null
      this.syncLocale()
    },
    syncLocale(): void {
      applyLocale(this.resolvedLocale)
    },
    resetLayout(): void {
      const d = defaultPreferences()
      this.leftSize = d.leftSize
      this.rightSize = d.rightSize
      this.workingTreeChangesSize = d.workingTreeChangesSize
      this.leftCollapsed = d.leftCollapsed
      this.rightCollapsed = d.rightCollapsed
      this.sectionOrder = []
      this.sectionHeights = {}
    },
    setBinding(command: CommandId, binding: KeyBinding | null): void {
      this.keybindings = { ...this.keybindings, [command]: binding ? [{ ...binding }] : [] }
    },
    clearBinding(command: CommandId): void {
      this.keybindings = { ...this.keybindings, [command]: [] }
    },
    resetBinding(command: CommandId): void {
      const defaults = defaultKeymap()
      this.keybindings = { ...this.keybindings, [command]: defaults[command].map((x) => ({ ...x })) }
    },
    resetAllKeybindings(): void {
      this.keybindings = defaultKeymap()
    },
  },
})
