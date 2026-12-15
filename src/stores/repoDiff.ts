import { defineStore } from 'pinia'
import type {
  BlameResult,
  ConflictResult,
  DiffRequest,
  DiffResult,
  FileHistoryEntry,
} from '@shared/git/models'
import type { WorkingTreeFile } from '@/types/git'
import { fileSelectionKey, selectionRangeKeys } from '@/features/working-tree/fileSelection'
import { gitService } from '@/lib/git'
import { translate } from '@/locales'
import { useRepositoryStore } from './repository'
import { useSelectionStore } from './selection'
import { useToastStore } from './toast'
import { useUiStore } from './ui'

export type FilePanelMode = 'diff' | 'blame'

/**
 * Monotonic guards for the detail panel. Each new request invalidates the
 * responses of older ones so a slow IPC call can never paint a file the user
 * already navigated away from.
 */
let viewSeq = 0
let listSeq = 0
let historySeq = 0

const CONFLICT_CACHE_TTL_MS = 30_000
const conflictCache = new Map<string, { result: ConflictResult; at: number }>()
const conflictInFlight = new Map<string, Promise<ConflictResult>>()
let conflictCacheVersion = 0

function getCachedConflict(path: string): ConflictResult | null {
  const entry = conflictCache.get(path)
  if (!entry) return null
  if (Date.now() - entry.at > CONFLICT_CACHE_TTL_MS) {
    conflictCache.delete(path)
    return null
  }
  return entry.result
}

function invalidateConflictCache(): void {
  conflictCacheVersion += 1
  conflictCache.clear()
  conflictInFlight.clear()
}

function fetchConflict(path: string): Promise<ConflictResult> {
  const pending = conflictInFlight.get(path)
  if (pending) return pending
  const version = conflictCacheVersion
  const request = gitService.getConflict({ path }).then((result) => {
    if (version === conflictCacheVersion) {
      conflictCache.set(path, { result, at: Date.now() })
    }
    return result
  })
  const cleanup = (): void => {
    if (conflictInFlight.get(path) === request) conflictInFlight.delete(path)
  }
  request.then(cleanup, cleanup)
  conflictInFlight.set(path, request)
  return request
}

export const useRepoDiffStore = defineStore('repoDiff', {
  state: () => ({
    selectedFilePath: null as string | null,
    selectedFileStaged: null as boolean | null,
    /** Rows highlighted in the working tree; the primary file is always one of them. */
    selectedFileKeys: [] as string[],
    selectionAnchorKey: null as string | null,
    panelMode: 'diff' as FilePanelMode,
    commitFiles: [] as WorkingTreeFile[],
    commitFilesLoading: false,
    compareFiles: [] as WorkingTreeFile[],
    compareFilesLoading: false,
    /** Range behind a multi-commit selection's file list; null for a single commit/compare. */
    multiCommitRange: null as { fromSha: string; toSha: string } | null,
    diff: null as DiffResult | null,
    diffLoading: false,
    blame: null as BlameResult | null,
    blameLoading: false,
    blameRevisionSha: null as string | null,
    fileHistoryOpen: false,
    fileHistoryPath: null as string | null,
    fileHistoryEntries: [] as FileHistoryEntry[],
    fileHistoryLoading: false,
    conflict: null as ConflictResult | null,
    conflictLoading: false,
    conflictEditorFocusRequest: 0,
  }),

  getters: {
    selectedFileIsConflicted(): boolean {
      if (!this.selectedFilePath) return false
      const repo = useRepositoryStore()
      const file = repo.workingTree.find((f) => f.path === this.selectedFilePath)
      return file?.status === 'conflicted'
    },
    isFileSelected: (state) => (file: Pick<WorkingTreeFile, 'path' | 'staged'>): boolean =>
      state.selectedFileKeys.includes(fileSelectionKey(file)),
    selectedFiles(): WorkingTreeFile[] {
      const keys = new Set(this.selectedFileKeys)
      return useRepositoryStore().workingTree.filter((file) => keys.has(fileSelectionKey(file)))
    },
  },

  actions: {
    setPanelMode(mode: FilePanelMode): void {
      this.panelMode = mode
      if (mode === 'diff') {
        this.blameRevisionSha = null
      }
      if (!this.selectedFilePath) return
      if (mode === 'blame') {
        void this.loadBlame(this.selectedFilePath)
      } else if (this.selectedFileIsConflicted) {
        void this.loadConflict(this.selectedFilePath)
      } else {
        void this.loadDiff(this.selectedFilePath)
      }
    },

    /** Select a file and switch the detail panel straight to its blame view. */
    openFileBlame(path: string, options?: { staged?: boolean }): void {
      this.panelMode = 'blame'
      this.selectFile(path, options)
    },

    /** Open the conflict workspace and focus its output editor. */
    openConflictEditor(path: string, options?: { staged?: boolean }): void {
      this.panelMode = 'diff'
      this.conflictEditorFocusRequest += 1
      this.selectFile(path, options)
    },

    /** Warms a conflicted file before the click; failures stay silent. */
    prefetchConflict(path: string): Promise<void> {
      if (getCachedConflict(path)) return Promise.resolve()
      return fetchConflict(path).then(
        () => undefined,
        () => undefined,
      )
    },

    selectFile(path: string | null, options?: { staged?: boolean }): void {
      this.setPrimaryFile(path, options?.staged)
      if (path == null) {
        this.selectedFileKeys = []
        this.selectionAnchorKey = null
        return
      }
      const key = fileSelectionKey({ path, staged: this.selectedFileStaged ?? false })
      this.selectedFileKeys = [key]
      this.selectionAnchorKey = key
    },

    /** Opens one file without touching the multi-selection. */
    setPrimaryFile(path: string | null, staged?: boolean): void {
      viewSeq += 1
      this.selectedFilePath = path
      this.blameRevisionSha = null
      const repo = useRepositoryStore()
      const file = path ? repo.workingTree.find((f) => f.path === path) : undefined
      if (path == null) {
        this.selectedFileStaged = null
      } else if (staged !== undefined) {
        this.selectedFileStaged = staged
      } else {
        this.selectedFileStaged = file?.staged ?? false
      }
      const conflicted = file?.status === 'conflicted'
      this.diff = null
      this.blame = null
      // Hover-prefetched conflicts paint immediately; loadConflict still
      // refreshes them from disk without a spinner flash.
      this.conflict = path && conflicted ? getCachedConflict(path) : null
      if (!path) return
      if (conflicted) {
        if (this.panelMode === 'blame') {
          void this.loadBlame(path)
        } else {
          this.panelMode = 'diff'
          void this.loadConflict(path)
        }
      } else if (this.panelMode === 'blame') {
        void this.loadBlame(path)
      } else {
        void this.loadDiff(path)
      }
    },

    /** Cmd/Ctrl-click: add or remove one row, keeping the anchor for later Shift-clicks. */
    toggleFileSelection(path: string, staged: boolean): void {
      const key = fileSelectionKey({ path, staged })
      if (this.selectedFileKeys.includes(key)) {
        this.selectedFileKeys = this.selectedFileKeys.filter((k) => k !== key)
        if (this.selectionAnchorKey === key) {
          this.selectionAnchorKey = this.selectedFileKeys.at(-1) ?? null
        }
        if (this.selectedFilePath === path && this.selectedFileStaged === staged) {
          const next = this.selectedFiles[this.selectedFiles.length - 1]
          this.setPrimaryFile(next?.path ?? null, next?.staged)
        }
        return
      }
      this.selectedFileKeys = [...this.selectedFileKeys, key]
      this.selectionAnchorKey = key
      this.setPrimaryFile(path, staged)
    },

    /** Shift-click: select every visible row between the anchor and this one. */
    selectFileRange(path: string, staged: boolean, files: WorkingTreeFile[]): void {
      const keys = this.selectionAnchorKey
        ? selectionRangeKeys(files, this.selectionAnchorKey, fileSelectionKey({ path, staged }))
        : null
      if (!keys) {
        this.selectFile(path, { staged })
        return
      }
      this.selectedFileKeys = keys
      this.setPrimaryFile(path, staged)
    },

    clearFileSelection(): void {
      this.selectedFileKeys = []
      this.selectionAnchorKey = null
    },

    /** Drop rows removed by a refresh (e.g. a staged file moved to the other pane). */
    pruneFileSelection(): void {
      if (this.selectedFileKeys.length === 0) return
      const valid = new Set(useRepositoryStore().workingTree.map(fileSelectionKey))
      this.selectedFileKeys = this.selectedFileKeys.filter((key) => valid.has(key))
      if (this.selectionAnchorKey && !valid.has(this.selectionAnchorKey)) {
        this.selectionAnchorKey = null
      }
    },

    async loadCommitFiles(sha: string): Promise<void> {
      const seq = ++listSeq
      viewSeq += 1
      this.commitFilesLoading = true
      this.compareFilesLoading = false
      this.selectedFilePath = null
      this.selectedFileStaged = null
      this.selectedFileKeys = []
      this.selectionAnchorKey = null
      this.diff = null
      this.blame = null
      this.compareFiles = []
      this.multiCommitRange = null
      try {
        const files = await gitService.getCommitFiles(sha)
        if (seq !== listSeq) return
        this.commitFiles = files
      } catch (error) {
        if (seq !== listSeq) return
        this.commitFiles = []
        const detail = error instanceof Error ? error.message : String(error)
        useToastStore().push(translate('diff.toast.commitFilesFailed', { detail }), 'error')
      } finally {
        if (seq === listSeq) this.commitFilesLoading = false
      }
    },

    async loadCompareFiles(fromSha: string, toSha: string): Promise<void> {
      await this.loadRangeFiles(fromSha, toSha, false)
    },

    /**
     * Aggregate file list for several selected commits, applied to the range
     * from the oldest selected commit's parent to the newest.
     */
    async loadMultiCommitFiles(fromSha: string, toSha: string): Promise<void> {
      await this.loadRangeFiles(fromSha, toSha, true)
    },

    async loadRangeFiles(
      fromSha: string,
      toSha: string,
      multiCommit: boolean,
    ): Promise<void> {
      const seq = ++listSeq
      viewSeq += 1
      this.multiCommitRange = multiCommit ? { fromSha, toSha } : null
      this.compareFilesLoading = true
      this.commitFilesLoading = false
      this.commitFiles = []
      this.selectedFilePath = null
      this.selectedFileStaged = null
      this.selectedFileKeys = []
      this.selectionAnchorKey = null
      this.diff = null
      this.blame = null
      try {
        const files = await gitService.getCompareFiles(fromSha, toSha)
        if (seq !== listSeq) return
        this.compareFiles = files
      } catch (error) {
        if (seq !== listSeq) return
        this.compareFiles = []
        const detail = error instanceof Error ? error.message : String(error)
        useToastStore().push(translate('diff.toast.compareFailed', { detail }), 'error')
      } finally {
        if (seq === listSeq) this.compareFilesLoading = false
      }
    },

    clearCommitFiles(): void {
      this.commitFiles = []
      this.compareFiles = []
      this.multiCommitRange = null
      this.commitFilesLoading = false
      this.compareFilesLoading = false
      this.selectedFilePath = null
      this.selectedFileStaged = null
      this.selectedFileKeys = []
      this.selectionAnchorKey = null
      this.diff = null
      this.blame = null
    },

    /**
     * Which revision the detail panel should read for `path`: an explicit
     * comparison range, the commit/stash the file was listed from, or the
     * index/worktree depending on how the row is staged.
     */
    fileSourceForPath(path: string): Pick<DiffRequest, 'source' | 'sha' | 'toSha'> {
      const selection = useSelectionStore()
      const compare = selection.compareRange
      const commitSha = selection.selectedSha
      const stashRef = selection.selectedStash
      const listedInCommit = this.commitFiles.some((f) => f.path === path)

      const multi = this.multiCommitRange
      if (multi && this.compareFiles.some((f) => f.path === path)) {
        return { source: 'range', sha: multi.fromSha, toSha: multi.toSha }
      }
      if (compare && this.compareFiles.some((f) => f.path === path)) {
        return { source: 'range', sha: compare.fromSha, toSha: compare.toSha }
      }
      if (commitSha && !compare && listedInCommit) {
        return { source: 'commit', sha: commitSha }
      }
      if (stashRef && !commitSha && !compare && listedInCommit) {
        return { source: 'commit', sha: stashRef }
      }

      const staged =
        this.selectedFileStaged ??
        useRepositoryStore().workingTree.find((f) => f.path === path && f.staged)?.staged ??
        false
      return { source: staged ? 'index' : 'worktree' }
    },

    blameRequestForPath(path: string) {
      if (this.blameRevisionSha) {
        return { path, source: 'commit' as const, sha: this.blameRevisionSha }
      }
      const conflicted = useRepositoryStore().workingTree.some(
        (file) => file.path === path && file.status === 'conflicted',
      )
      if (conflicted) {
        return { path, source: 'commit' as const, sha: 'HEAD' }
      }
      return { path, ...this.fileSourceForPath(path) }
    },

    diffRequestForPath(path: string) {
      return {
        path,
        ...this.fileSourceForPath(path),
        ignoreWhitespace: useUiStore().ignoreWhitespace,
      }
    },

    async loadDiff(path: string): Promise<void> {
      const seq = ++viewSeq
      // Refreshing the file already on screen keeps its content mounted (no
      // spinner flash and no scroll reset); only a new target clears the view.
      const keepsDiff = this.diff?.path === path
      this.diffLoading = !keepsDiff
      this.blameLoading = false
      this.conflictLoading = false
      this.conflict = null
      this.blame = null
      try {
        const diff = await gitService.getDiff(this.diffRequestForPath(path))
        if (seq !== viewSeq) return
        this.diff = diff
      } catch (error) {
        if (seq !== viewSeq) return
        if (!keepsDiff) this.diff = null
        const detail = error instanceof Error ? error.message : String(error)
        useToastStore().push(translate('diff.toast.diffFailed', { detail }), 'error')
      } finally {
        if (seq === viewSeq) this.diffLoading = false
      }
    },

    async loadBlame(path: string): Promise<void> {
      const seq = ++viewSeq
      const keepsBlame = this.blame?.path === path
      this.blameLoading = !keepsBlame
      this.diffLoading = false
      this.conflictLoading = false
      this.conflict = null
      this.diff = null
      void this.loadFileHistory(path)
      try {
        const blame = await gitService.getBlame(this.blameRequestForPath(path))
        if (seq !== viewSeq) return
        this.blame = blame
      } catch (error) {
        if (seq !== viewSeq) return
        if (!keepsBlame) this.blame = null
        const detail = error instanceof Error ? error.message : String(error)
        useToastStore().push(translate('diff.toast.blameFailed', { detail }), 'error')
      } finally {
        if (seq === viewSeq) this.blameLoading = false
      }
    },

    async loadFileHistory(path: string): Promise<void> {
      const seq = ++historySeq
      this.fileHistoryPath = path
      this.fileHistoryLoading = true
      this.fileHistoryEntries = []
      try {
        const result = await gitService.getFileHistory({ path, limit: 50 })
        if (seq !== historySeq) return
        this.fileHistoryEntries = result.entries
      } catch (error) {
        if (seq !== historySeq) return
        this.fileHistoryEntries = []
        if (this.fileHistoryOpen) {
          const detail = error instanceof Error ? error.message : String(error)
          useToastStore().push(translate('diff.toast.historyFailed', { detail }), 'error')
        }
      } finally {
        if (seq === historySeq) this.fileHistoryLoading = false
      }
    },

    async openFileHistory(path: string): Promise<void> {
      this.fileHistoryOpen = true
      await this.loadFileHistory(path)
    },

    closeFileHistory(): void {
      this.fileHistoryOpen = false
    },

    async selectFileHistoryEntry(sha: string): Promise<void> {
      const path = this.fileHistoryPath
      if (!path) return
      const selection = useSelectionStore()
      selection.select(sha)
      await this.loadCommitFiles(sha)
      this.selectFile(path, { staged: false })
      this.closeFileHistory()
    },

    async selectBlameHistoryEntry(sha: string): Promise<void> {
      const path = this.selectedFilePath
      if (!path) return
      this.blameRevisionSha = sha
      await this.loadBlame(path)
    },

    async reloadCurrentFile(): Promise<void> {
      if (!this.selectedFilePath) return
      if (this.selectedFileIsConflicted) {
        await this.loadConflict(this.selectedFilePath)
      } else if (this.panelMode === 'blame') {
        await this.loadBlame(this.selectedFilePath)
      } else {
        await this.loadDiff(this.selectedFilePath)
      }
    },

    async loadConflict(path: string): Promise<void> {
      const seq = ++viewSeq
      const keepsConflict = this.conflict?.path === path
      this.conflictLoading = !keepsConflict
      this.diffLoading = false
      this.blameLoading = false
      this.diff = null
      this.blame = null
      try {
        const conflict = await fetchConflict(path)
        if (seq !== viewSeq) return
        this.conflict = conflict
      } catch (error) {
        if (seq !== viewSeq) return
        if (!keepsConflict) this.conflict = null
        const detail = error instanceof Error ? error.message : String(error)
        useToastStore().push(translate('diff.toast.conflictFailed', { detail }), 'error')
      } finally {
        if (seq === viewSeq) this.conflictLoading = false
      }
    },

    async afterConflictAction(path: string): Promise<void> {
      invalidateConflictCache()
      const repo = useRepositoryStore()
      const stillConflicted = repo.workingTree.some(
        (f) => f.path === path && f.status === 'conflicted',
      )
      if (stillConflicted) {
        await this.loadConflict(path)
      } else if (this.selectedFilePath === path) {
        this.conflict = null
        await this.loadDiff(path)
      }
    },

    resetOnRepoClose(): void {
      viewSeq += 1
      listSeq += 1
      historySeq += 1
      invalidateConflictCache()
      this.selectedFilePath = null
      this.selectedFileStaged = null
      this.selectedFileKeys = []
      this.selectionAnchorKey = null
      this.panelMode = 'diff'
      this.commitFiles = []
      this.compareFiles = []
      this.multiCommitRange = null
      this.commitFilesLoading = false
      this.compareFilesLoading = false
      this.diff = null
      this.diffLoading = false
      this.blame = null
      this.blameLoading = false
      this.blameRevisionSha = null
      this.fileHistoryOpen = false
      this.fileHistoryPath = null
      this.fileHistoryEntries = []
      this.fileHistoryLoading = false
      this.conflict = null
      this.conflictLoading = false
    },
  },
})
