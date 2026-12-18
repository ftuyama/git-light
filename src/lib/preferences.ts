import {
  DEFAULT_CUSTOM_THEME,
  sanitizeCustomTheme,
  type CustomTheme,
} from './customTheme'
import { isThemePreference, type ThemePreference } from './themes'
import {
  DEFAULT_SYNTAX_THEME,
  isSyntaxThemeId,
  type SyntaxThemeId,
} from './syntaxThemes'
import { sanitizeKeymap, type Keymap } from './keybindings'
import { isAppLocale, type AppLocale } from './locales'
import { isEditorFontFamily } from './editorFonts'

export type CommitColumnKey = 'author' | 'sha' | 'when'

export type FileListView = 'path' | 'tree'

/** Catalog keys (`settings.columns.*`); translate at render time. */
export const COLUMN_LABEL_KEYS: Record<CommitColumnKey, string> = {
  author: 'settings.columns.author',
  sha: 'settings.columns.sha',
  when: 'settings.columns.when',
}

export const SECTION_KEYS = [
  'favorites',
  'localBranches',
  'remoteBranches',
  'tags',
  'stashes',
  'worktrees',
] as const

export type SectionKey = (typeof SECTION_KEYS)[number]

/** Bounds for a manually resized sidebar section body (pixels). */
export const SECTION_HEIGHT_MIN = 64
export const SECTION_HEIGHT_MAX = 4000

export function clampSectionHeight(value: number): number {
  return clamp(value, SECTION_HEIGHT_MIN, SECTION_HEIGHT_MAX)
}

/** Keeps the order sections were opened in; unknown/duplicate keys are dropped. */
export function sanitizeSectionOrder(value: unknown): SectionKey[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<SectionKey>()
  const order: SectionKey[] = []
  for (const key of value) {
    if (SECTION_KEYS.includes(key as SectionKey) && !seen.has(key as SectionKey)) {
      seen.add(key as SectionKey)
      order.push(key as SectionKey)
    }
  }
  return order
}

/** Keeps valid per-section heights; missing keys mean auto-height. */
export function sanitizeSectionHeights(value: unknown): Record<string, number> {
  if (value == null || typeof value !== 'object') return {}
  const heights: Record<string, number> = {}
  for (const key of SECTION_KEYS) {
    const raw = (value as Record<string, unknown>)[key]
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      heights[key] = clampSectionHeight(raw)
    }
  }
  return heights
}

/** Catalog keys (`settings.sections.*`); translate at render time. */
export const SECTION_LABEL_KEYS: Record<SectionKey, string> = {
  favorites: 'settings.sections.favorites',
  localBranches: 'settings.sections.localBranches',
  remoteBranches: 'settings.sections.remoteBranches',
  tags: 'settings.sections.tags',
  stashes: 'settings.sections.stashes',
  worktrees: 'settings.sections.worktrees',
}

export const ADVANCED_SECTION_KEYS = ['tags', 'stashes', 'worktrees'] as const satisfies readonly SectionKey[]

export type SidebarSectionState = 'expanded' | 'collapsed' | 'hidden'

export const SIDEBAR_SECTION_STATES: readonly SidebarSectionState[] = ['expanded', 'collapsed', 'hidden']

/** Catalog keys (`settings.sectionStates.*`); translate at render time. */
export const SIDEBAR_SECTION_STATE_LABEL_KEYS: Record<SidebarSectionState, string> = {
  expanded: 'settings.sectionStates.expanded',
  collapsed: 'settings.sectionStates.collapsed',
  hidden: 'settings.sectionStates.hidden',
}

export const STATUS_BAR_ITEM_KEYS = [
  'version',
  'zoom',
  'commits',
  'output',
  'stagedChanged',
] as const

export type StatusBarItemKey = (typeof STATUS_BAR_ITEM_KEYS)[number]

/** Catalog keys (`settings.statusBar.*`); translate at render time. */
export const STATUS_BAR_ITEM_LABEL_KEYS: Record<StatusBarItemKey, string> = {
  version: 'settings.statusBar.version',
  zoom: 'settings.statusBar.zoom',
  commits: 'settings.statusBar.commits',
  output: 'settings.statusBar.output',
  stagedChanged: 'settings.statusBar.stagedChanged',
}

export const DEFAULT_STATUS_BAR_ITEMS: Record<StatusBarItemKey, boolean> = {
  version: true,
  zoom: true,
  commits: true,
  output: true,
  stagedChanged: true,
}

export const DEFAULT_VISIBLE_SECTIONS: Record<SectionKey, boolean> = {
  favorites: true,
  localBranches: true,
  remoteBranches: true,
  tags: true,
  stashes: true,
  worktrees: true,
}

export interface CommitColumnPrefs {
  author: boolean
  sha: boolean
  when: boolean
}

export const COMMIT_GRAPH_LIMIT_MIN = 25
export const COMMIT_GRAPH_LIMIT_RECOMMENDED = 500
export const DEFAULT_COMMIT_GRAPH_LIMIT = COMMIT_GRAPH_LIMIT_RECOMMENDED

export function clampCommitGraphLimit(value: number): number {
  const rounded = Math.round(value)
  if (!Number.isFinite(rounded)) return DEFAULT_COMMIT_GRAPH_LIMIT
  return Math.max(COMMIT_GRAPH_LIMIT_MIN, rounded)
}

export type DiffViewMode = 'hunk' | 'inline' | 'split'

/** `unified` is the pre-whole-file name for the hunk-only view. */
export function sanitizeDiffViewMode(value: unknown): DiffViewMode {
  if (value === 'hunk' || value === 'inline' || value === 'split') return value
  if (value === 'unified') return 'hunk'
  return 'inline'
}

export type UiMode = 'basic' | 'advanced'
function isUiMode(value: unknown): value is UiMode {
  return value === 'basic' || value === 'advanced'
}

/** App-wide interface zoom bounds and step (`1` = 100%). */
export const ZOOM_MIN = 0.5
export const ZOOM_MAX = 2
export const ZOOM_STEP = 0.1

/** Presets offered by the status bar zoom menu. */
export const ZOOM_PRESETS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const

/** Presets offered by the Appearance > Font size setting. */
export const FONT_SCALE_OPTIONS = [0.75, 0.9, 1, 1.1, 1.25, 1.5] as const

export const DEFAULT_FONT_SCALE = 1

/** Bounds for the code font size used by diffs and blame. */
export const EDITOR_FONT_SIZE_MIN = 8
export const EDITOR_FONT_SIZE_MAX = 32
export const DEFAULT_EDITOR_FONT_SIZE = 12

export function clampEditorFontSize(value: unknown): number {
  const rounded =
    typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : DEFAULT_EDITOR_FONT_SIZE
  return Math.min(EDITOR_FONT_SIZE_MAX, Math.max(EDITOR_FONT_SIZE_MIN, rounded))
}

export const EDITOR_TAB_SIZE_MIN = 1
export const EDITOR_TAB_SIZE_MAX = 8
export const DEFAULT_EDITOR_TAB_SIZE = 4

export function clampEditorTabSize(value: unknown): number {
  const rounded =
    typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : DEFAULT_EDITOR_TAB_SIZE
  return Math.min(EDITOR_TAB_SIZE_MAX, Math.max(EDITOR_TAB_SIZE_MIN, rounded))
}

function sanitizeEditorFontFamily(value: unknown): string {
  return isEditorFontFamily(value) ? value : ''
}

/**
 * Editor word wrap replaced the separate diff/blame toggles; keep reading the
 * old keys so an existing preference is not lost on upgrade.
 */
function sanitizeEditorWordWrap(saved: Partial<UserPreferences>): boolean {
  const legacy = saved as Partial<UserPreferences> & {
    diffWordWrap?: boolean
    blameWordWrap?: boolean
  }
  return saved.editorWordWrap ?? legacy.diffWordWrap ?? legacy.blameWordWrap ?? false
}

/** Clamp any value to the supported zoom range and round off float drift. */
export function clampFontScale(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_FONT_SCALE
  return Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value)) * 100) / 100
}

/** Step the zoom one increment in (`1`) or out (`-1`). */
export function stepFontScale(current: number, direction: 1 | -1): number {
  return clampFontScale(current + direction * ZOOM_STEP)
}

/**
 * What the toolbar pull button does. `fetch-all` only fetches; the rest run
 * `git pull` with the matching fast-forward policy.
 */
export type PullDefault = 'fetch-all' | 'ff' | 'ff-only' | 'rebase'

export const DEFAULT_PULL_DEFAULT: PullDefault = 'ff'

export function sanitizePullDefault(value: unknown): PullDefault {
  return value === 'fetch-all' || value === 'ff' || value === 'ff-only' || value === 'rebase'
    ? value
    : DEFAULT_PULL_DEFAULT
}

/** Git mergetool name; empty inherits `git config merge.tool`. */
export function sanitizeMergeTool(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export function sanitizeHiddenAuthors(value: unknown): HiddenAuthor[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const authors: HiddenAuthor[] = []
  for (const entry of value) {
    if (entry == null || typeof entry !== 'object') continue
    const key = typeof (entry as HiddenAuthor).key === 'string' ? (entry as HiddenAuthor).key.trim() : ''
    if (!key) continue
    const normalized = key.toLowerCase()
    if (seen.has(normalized)) continue
    seen.add(normalized)
    const label =
      typeof (entry as HiddenAuthor).label === 'string' && (entry as HiddenAuthor).label.trim()
        ? (entry as HiddenAuthor).label.trim()
        : key
    authors.push({ key: normalized, label })
  }
  return authors
}

export function sanitizeHiddenBranchesByRepo(value: unknown): HiddenBranchesRepo[] {
  if (!Array.isArray(value)) return []
  const byPath = new Map<string, Set<string>>()
  for (const entry of value) {
    if (entry == null || typeof entry !== 'object') continue
    const path = typeof (entry as HiddenBranchesRepo).path === 'string'
      ? (entry as HiddenBranchesRepo).path
      : ''
    if (!path) continue
    const ids = (entry as HiddenBranchesRepo).branchIds
    if (!Array.isArray(ids)) continue
    const list = byPath.get(path) ?? new Set<string>()
    for (const id of ids) {
      if (typeof id === 'string' && id.trim()) list.add(id.trim())
    }
    byPath.set(path, list)
  }
  return [...byPath.entries()]
    .filter(([, ids]) => ids.size > 0)
    .map(([path, ids]) => ({ path, branchIds: [...ids] }))
}

export function sanitizeHiddenStashesByRepo(value: unknown): HiddenStashesRepo[] {
  return sanitizeStringListByRepo<HiddenStashesRepo>(value, 'shas')
}

function sanitizeStringListByRepo<T extends { path: string }>(
  value: unknown,
  field: string,
): T[] {
  if (!Array.isArray(value)) return []
  const byPath = new Map<string, Set<string>>()
  for (const entry of value) {
    if (entry == null || typeof entry !== 'object') continue
    const path = typeof (entry as { path?: unknown }).path === 'string'
      ? (entry as { path: string }).path
      : ''
    if (!path) continue
    const raw = (entry as Record<string, unknown>)[field]
    if (!Array.isArray(raw)) continue
    const list = byPath.get(path) ?? new Set<string>()
    for (const item of raw) {
      if (typeof item === 'string' && item.trim()) list.add(item.trim())
    }
    byPath.set(path, list)
  }
  return [...byPath.entries()]
    .filter(([, items]) => items.size > 0)
    .map(([path, items]) => ({ path, [field]: [...items] }) as T)
}

export function sanitizeHiddenTagsByRepo(value: unknown): HiddenTagsRepo[] {
  return sanitizeStringListByRepo<HiddenTagsRepo>(value, 'names')
}

export function sanitizeHiddenRemotesByRepo(value: unknown): HiddenRemotesRepo[] {
  return sanitizeStringListByRepo<HiddenRemotesRepo>(value, 'names')
}

export function sanitizeSoloRefsByRepo(value: unknown): SoloRefsRepo[] {
  return sanitizeStringListByRepo<SoloRefsRepo>(value, 'refs')
}

export const AUTO_FETCH_INTERVAL_OPTIONS = [0, 60, 300, 600, 1800, 3600, 7200] as const

export const DEFAULT_AUTO_FETCH_INTERVAL_SEC = 300

export function clampAutoFetchIntervalSec(value: unknown): number {
  const rounded =
    typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : DEFAULT_AUTO_FETCH_INTERVAL_SEC
  return (AUTO_FETCH_INTERVAL_OPTIONS as readonly number[]).includes(rounded)
    ? rounded
    : DEFAULT_AUTO_FETCH_INTERVAL_SEC
}

const WORKING_TREE_CHANGES_SIZE_MIN = 20
const WORKING_TREE_CHANGES_SIZE_MAX = 80
const DEFAULT_WORKING_TREE_CHANGES_SIZE = 62

/** Round to the nearest integer and keep it inside the inclusive range. */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function clampWorkingTreeChangesSize(value: number): number {
  return clamp(value, WORKING_TREE_CHANGES_SIZE_MIN, WORKING_TREE_CHANGES_SIZE_MAX)
}

export const LEFT_SIDEBAR_SIZE_MIN = 14
export const LEFT_SIDEBAR_SIZE_MAX = 36
export const LEFT_SIDEBAR_COLLAPSE_SIZE = 12
export const LEFT_SIDEBAR_COLLAPSE_HINT_SIZE = LEFT_SIDEBAR_COLLAPSE_SIZE + 6

export const RIGHT_SIDEBAR_SIZE_MIN = 16
export const RIGHT_SIDEBAR_SIZE_MAX = 44
export const RIGHT_SIDEBAR_COLLAPSE_SIZE = 14
export const RIGHT_SIDEBAR_COLLAPSE_HINT_SIZE = RIGHT_SIDEBAR_COLLAPSE_SIZE + 6

export function clampLeftSidebarSize(value: number): number {
  return clamp(value, LEFT_SIDEBAR_SIZE_MIN, LEFT_SIDEBAR_SIZE_MAX)
}

export function clampRightSidebarSize(value: number): number {
  return clamp(value, RIGHT_SIDEBAR_SIZE_MIN, RIGHT_SIDEBAR_SIZE_MAX)
}

export function shouldCollapseLeftSidebar(size: number): boolean {
  return size <= LEFT_SIDEBAR_COLLAPSE_SIZE
}

export function shouldCollapseRightSidebar(size: number): boolean {
  return size <= RIGHT_SIDEBAR_COLLAPSE_SIZE
}

export function isInLeftSidebarCollapseHintZone(size: number): boolean {
  return size <= LEFT_SIDEBAR_COLLAPSE_HINT_SIZE
}

export function isInRightSidebarCollapseHintZone(size: number): boolean {
  return size <= RIGHT_SIDEBAR_COLLAPSE_HINT_SIZE
}

export function shouldShowLeftSidebarCollapseHint(
  liveSize: number,
  storedSize: number,
): boolean {
  return liveSize < storedSize && isInLeftSidebarCollapseHintZone(liveSize)
}

export function shouldShowRightSidebarCollapseHint(
  liveSize: number,
  storedSize: number,
): boolean {
  return liveSize < storedSize && isInRightSidebarCollapseHintZone(liveSize)
}

export interface RepoTabPref {
  path: string
  name: string
  /** Main-worktree path; all worktrees of one repository share it. */
  repoPath?: string
  alias?: string
}

/** An author filtered out of the commit graph, matched by email (or name). */
export interface HiddenAuthor {
  key: string
  label: string
}

/** Branch ids hidden from the graph for one repository. */
export interface HiddenBranchesRepo {
  path: string
  branchIds: string[]
}

/** Stash commit SHAs hidden from the graph for one repository. */
export interface HiddenStashesRepo {
  path: string
  shas: string[]
}

/** Tags hidden from the graph for one repository. */
export interface HiddenTagsRepo {
  path: string
  names: string[]
}

/** Remotes whose branches are hidden from the graph for one repository. */
export interface HiddenRemotesRepo {
  path: string
  names: string[]
}

/** Refs kept visible in Solo mode for one repository. */
export interface SoloRefsRepo {
  path: string
  refs: string[]
}

export interface UserPreferences {
  leftSize: number
  rightSize: number
  workingTreeChangesSize: number
  leftCollapsed: boolean
  rightCollapsed: boolean
  sections: Record<string, boolean>
  /** Order expanded sections were opened in; new sections append to the end. */
  sectionOrder: SectionKey[]
  /** Manually resized section body heights in pixels; missing = auto. */
  sectionHeights: Record<string, number>
  visibleSections: Record<string, boolean>
  statusBarItems: Record<string, boolean>
  /** Shorter toolbar with smaller buttons and tighter spacing. */
  compactToolbar: boolean
  columns: CommitColumnPrefs
  columnWidths: CommitColumnWidths
  graphScopeAll: boolean
  /** Hide branches whose loaded history contains none of the user's commits. */
  graphOnlyMyWork: boolean
  /** Authors whose commits stay hidden in the graph. */
  hiddenAuthors: HiddenAuthor[]
  /** Branches hidden from the graph, stored per repository path. */
  hiddenBranchesByRepo: HiddenBranchesRepo[]
  /** Stashes hidden from the graph, stored per repository path. */
  hiddenStashesByRepo: HiddenStashesRepo[]
  /** Tags hidden from the graph, stored per repository path. */
  hiddenTagsByRepo: HiddenTagsRepo[]
  /** Remotes whose branches are hidden from the graph, stored per repository path. */
  hiddenRemotesByRepo: HiddenRemotesRepo[]
  /** Refs kept visible in Solo mode, stored per repository path. */
  soloRefsByRepo: SoloRefsRepo[]
  commitGraphLimit: number
  showTimeMarkers: boolean
  showMergeIndicators: boolean
  fileListView: FileListView
  lastRepositoryPath: string | null
  openRepoTabs: RepoTabPref[]
  diffViewMode: DiffViewMode
  /** Font family for code in diffs/blame; empty string uses the app mono stack. */
  editorFontFamily: string
  editorFontSize: number
  editorTabSize: number
  /** Restricts the font list in settings to monospace families. */
  editorShowMonospaceFonts: boolean
  editorSyntaxHighlighting: boolean
  editorShowLineNumbers: boolean
  /** Wraps long lines in diffs and blame instead of scrolling horizontally. */
  editorWordWrap: boolean
  theme: ThemePreference
  /** Base colors used when `theme` is `custom`; other tokens are derived in CSS. */
  customTheme: CustomTheme
  /** Code colors for diffs/blame, independent of `theme`; `app` follows it. */
  syntaxTheme: SyntaxThemeId
  /** App-wide interface zoom; `1` = 100%. See `ZOOM_MIN`/`ZOOM_MAX`. */
  fontScale: number
  uiMode: UiMode
  /** `null` = follow the OS locale detected at startup. */
  locale: AppLocale | null
  ignoreWhitespace: boolean
  signOffCommit: boolean
  signCommit: boolean
  remoteAvatars: boolean
  autoFetchIntervalSec: number
  pullDefault: PullDefault
  /** Git mergetool name; empty inherits `git config merge.tool`. */
  mergeTool: string
  keybindings?: Keymap
}

export const PREFERENCES_KEY = 'git-light:preferences'

export const DEFAULT_SECTIONS: Record<SectionKey, boolean> = {
  favorites: true,
  localBranches: true,
  remoteBranches: false,
  tags: false,
  stashes: false,
  worktrees: false,
}

export const DEFAULT_COLUMNS: CommitColumnPrefs = {
  author: false,
  sha: false,
  when: true,
}

export type CommitColumnWidthKey = 'refs' | 'graph' | 'commit' | 'author' | 'sha' | 'when'

export interface CommitColumnWidths {
  refs: number
  graph: number
  commit: number
  author: number
  sha: number
  when: number
}

export const DEFAULT_COLUMN_WIDTHS: CommitColumnWidths = {
  refs: 140,
  graph: 300,
  commit: 240,
  author: 96,
  sha: 56,
  when: 96,
}

/** Catalog keys (`settings.columnWidths.*`); translate at render time. */
export const COLUMN_WIDTH_LABEL_KEYS: Record<CommitColumnWidthKey, string> = {
  refs: 'settings.columnWidths.refs',
  graph: 'settings.columnWidths.graph',
  commit: 'settings.columnWidths.commit',
  author: 'settings.columnWidths.author',
  sha: 'settings.columnWidths.sha',
  when: 'settings.columnWidths.when',
}

export const COLUMN_WIDTH_LIMITS: Record<CommitColumnWidthKey, { min: number; max: number }> = {
  refs: { min: 56, max: 360 },
  graph: { min: 56, max: Number.POSITIVE_INFINITY },
  commit: { min: 120, max: 720 },
  author: { min: 56, max: 360 },
  sha: { min: 56, max: 360 },
  when: { min: 56, max: 360 },
}

export function clampColumnWidth(key: CommitColumnWidthKey, value: number): number {
  const { min, max } = COLUMN_WIDTH_LIMITS[key]
  return clamp(value, min, max)
}

export function defaultPreferences(): UserPreferences {
  return {
    leftSize: 18,
    rightSize: 24,
    workingTreeChangesSize: DEFAULT_WORKING_TREE_CHANGES_SIZE,
    leftCollapsed: false,
    rightCollapsed: false,
    sections: { ...DEFAULT_SECTIONS },
    sectionOrder: [],
    sectionHeights: {},
    visibleSections: { ...DEFAULT_VISIBLE_SECTIONS },
    statusBarItems: { ...DEFAULT_STATUS_BAR_ITEMS },
    compactToolbar: false,
    columns: { ...DEFAULT_COLUMNS },
    columnWidths: { ...DEFAULT_COLUMN_WIDTHS },
    graphScopeAll: true,
    graphOnlyMyWork: false,
    hiddenAuthors: [],
    hiddenBranchesByRepo: [],
    hiddenStashesByRepo: [],
    hiddenTagsByRepo: [],
    hiddenRemotesByRepo: [],
    soloRefsByRepo: [],
    commitGraphLimit: DEFAULT_COMMIT_GRAPH_LIMIT,
    showTimeMarkers: true,
    showMergeIndicators: true,
    fileListView: 'path',
    lastRepositoryPath: null,
    openRepoTabs: [],
    diffViewMode: 'inline',
    editorFontFamily: '',
    editorFontSize: DEFAULT_EDITOR_FONT_SIZE,
    editorTabSize: DEFAULT_EDITOR_TAB_SIZE,
    editorShowMonospaceFonts: true,
    editorSyntaxHighlighting: true,
    editorShowLineNumbers: true,
    editorWordWrap: false,
    // Follow the OS light/dark setting; `resolveTheme` falls back to light when
    // the platform reports no preference. An explicit theme still overrides it.
    theme: 'system',
    customTheme: { ...DEFAULT_CUSTOM_THEME },
    syntaxTheme: DEFAULT_SYNTAX_THEME,
    fontScale: DEFAULT_FONT_SCALE,
    uiMode: 'advanced',
    locale: null,
    ignoreWhitespace: false,
    signOffCommit: false,
    signCommit: false,
    remoteAvatars: true,
    autoFetchIntervalSec: DEFAULT_AUTO_FETCH_INTERVAL_SEC,
    pullDefault: DEFAULT_PULL_DEFAULT,
    mergeTool: '',
    keybindings: undefined,
  }
}

export function mergePreferences(saved: Partial<UserPreferences> | null): UserPreferences {
  const defaults = defaultPreferences()
  if (!saved) return defaults
  return {
    leftSize: clampLeftSidebarSize(saved.leftSize ?? defaults.leftSize),
    rightSize: clampRightSidebarSize(saved.rightSize ?? defaults.rightSize),
    workingTreeChangesSize: clampWorkingTreeChangesSize(
      saved.workingTreeChangesSize ?? defaults.workingTreeChangesSize,
    ),
    leftCollapsed: saved.leftCollapsed ?? defaults.leftCollapsed,
    rightCollapsed: saved.rightCollapsed ?? defaults.rightCollapsed,
    sections: { ...DEFAULT_SECTIONS, ...(saved.sections ?? {}) },
    sectionOrder: sanitizeSectionOrder(saved.sectionOrder),
    sectionHeights: sanitizeSectionHeights(saved.sectionHeights),
    visibleSections: { ...DEFAULT_VISIBLE_SECTIONS, ...(saved.visibleSections ?? {}) },
    statusBarItems: { ...DEFAULT_STATUS_BAR_ITEMS, ...(saved.statusBarItems ?? {}) },
    compactToolbar: saved.compactToolbar ?? defaults.compactToolbar,
    columns: { ...DEFAULT_COLUMNS, ...(saved.columns ?? {}) },
    columnWidths: { ...DEFAULT_COLUMN_WIDTHS, ...(saved.columnWidths ?? {}) },
    graphScopeAll: saved.graphScopeAll ?? defaults.graphScopeAll,
    graphOnlyMyWork: saved.graphOnlyMyWork ?? defaults.graphOnlyMyWork,
    hiddenAuthors: sanitizeHiddenAuthors(saved.hiddenAuthors),
    hiddenBranchesByRepo: sanitizeHiddenBranchesByRepo(saved.hiddenBranchesByRepo),
    hiddenStashesByRepo: sanitizeHiddenStashesByRepo(saved.hiddenStashesByRepo),
    hiddenTagsByRepo: sanitizeHiddenTagsByRepo(saved.hiddenTagsByRepo),
    hiddenRemotesByRepo: sanitizeHiddenRemotesByRepo(saved.hiddenRemotesByRepo),
    soloRefsByRepo: sanitizeSoloRefsByRepo(saved.soloRefsByRepo),
    commitGraphLimit: clampCommitGraphLimit(saved.commitGraphLimit ?? defaults.commitGraphLimit),
    showTimeMarkers: saved.showTimeMarkers ?? defaults.showTimeMarkers,
    showMergeIndicators: saved.showMergeIndicators ?? defaults.showMergeIndicators,
    fileListView: saved.fileListView ?? defaults.fileListView,
    lastRepositoryPath: saved.lastRepositoryPath ?? defaults.lastRepositoryPath,
    openRepoTabs: Array.isArray(saved.openRepoTabs)
      ? saved.openRepoTabs
          .filter(
            (tab): tab is RepoTabPref =>
              typeof tab === 'object' &&
              tab != null &&
              typeof tab.path === 'string' &&
              typeof tab.name === 'string',
          )
          .map((tab) => ({
            path: tab.path,
            name: tab.name,
            ...(typeof tab.repoPath === 'string' && tab.repoPath.trim()
              ? { repoPath: tab.repoPath }
              : {}),
            ...(typeof tab.alias === 'string' && tab.alias.trim() ? { alias: tab.alias } : {}),
          }))
      : defaults.openRepoTabs,
    diffViewMode: sanitizeDiffViewMode(saved.diffViewMode),
    editorFontFamily: sanitizeEditorFontFamily(saved.editorFontFamily),
    editorFontSize: clampEditorFontSize(saved.editorFontSize),
    editorTabSize: clampEditorTabSize(saved.editorTabSize),
    editorShowMonospaceFonts: saved.editorShowMonospaceFonts ?? defaults.editorShowMonospaceFonts,
    editorSyntaxHighlighting: saved.editorSyntaxHighlighting ?? defaults.editorSyntaxHighlighting,
    editorShowLineNumbers: saved.editorShowLineNumbers ?? defaults.editorShowLineNumbers,
    editorWordWrap: sanitizeEditorWordWrap(saved),
    theme: isThemePreference(saved.theme) ? saved.theme : defaults.theme,
    customTheme: sanitizeCustomTheme(saved.customTheme),
    syntaxTheme: isSyntaxThemeId(saved.syntaxTheme) ? saved.syntaxTheme : defaults.syntaxTheme,
    fontScale: clampFontScale(saved.fontScale ?? defaults.fontScale),
    uiMode: isUiMode(saved.uiMode) ? saved.uiMode : defaults.uiMode,
    locale: isAppLocale(saved.locale) ? saved.locale : defaults.locale,
    ignoreWhitespace: saved.ignoreWhitespace ?? defaults.ignoreWhitespace,
    signOffCommit: saved.signOffCommit ?? defaults.signOffCommit,
    signCommit: saved.signCommit ?? defaults.signCommit,
    remoteAvatars: saved.remoteAvatars ?? defaults.remoteAvatars,
    autoFetchIntervalSec: clampAutoFetchIntervalSec(
      saved.autoFetchIntervalSec ?? defaults.autoFetchIntervalSec,
    ),
    pullDefault: sanitizePullDefault(saved.pullDefault),
    mergeTool: sanitizeMergeTool(saved.mergeTool),
    keybindings: saved.keybindings !== undefined ? sanitizeKeymap(saved.keybindings) : undefined,
  }
}
