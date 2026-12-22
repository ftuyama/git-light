import type { BlameRequest, BlameResult, CloneRepoRequest, CommitPageInfo, CommitPageRequest, ConflictRequest, ConflictResult, DiffRequest, DiffResult, DiscoveredRepo, DiscoverReposRequest, FileHistoryRequest, FileHistoryResult, ImagePreviewRequest, ImagePreviewResult, InitRepoRequest, RecentRepository, RepoChangeEvent, SearchQuery, SearchResults, SnapshotScope } from '@shared/git/models'
import type { RebaseCommitsRequest, RebaseCommitsResult } from '@shared/git/rebase'
import { isJournalableAction, journalLabel } from '@shared/git/undoPolicy'
import type { ActionResult, GitAction, GitActionKind, RepositoryData } from '@/types/git'
import { DEFAULT_COMMIT_GRAPH_LIMIT } from '@/lib/preferences'
import { applyMockConflict, MOCK_CONFLICT_PATH, mockConflictResult } from '@/data/mockConflict'
import { buildMockBlame } from '@/data/mockBlame'
import { generateAwesomeShop } from '@/data/generateAwesomeShop'
import { mockDiff } from '@/data/mockDiff'
import type { GitService, SnapshotRefreshOptions } from './GitService'

const ACTION_MESSAGES: Partial<Record<GitActionKind, (target?: string) => string>> = {
  fetch: () => 'Fetched from origin',
  pull: () => 'Pulled latest changes from origin',
  push: () => 'Pushed commits to origin',
  'force-push': () => 'Force-pushed to origin',
  sync: () => 'Synced with origin',
  stash: () => 'Saved working tree to stash',
  'stash-files': () => 'Stashed selected files',
  'pop-stash': () => 'Popped latest stash',
  'apply-stash': () => 'Applied stash',
  'apply-stash-file': (t) => `Applied ${t ?? 'file'} from stash`,
  'drop-stash': () => 'Dropped stash',
  'rename-stash': () => 'Renamed stash',
  'cherry-pick': (t) => `Cherry-picked ${t ?? 'commit'}`,
  merge: (t) => `Merged ${t ?? 'branch'}`,
  rebase: (t) => `Rebased onto ${t ?? 'branch'}`,
  'interactive-rebase': () => 'Started interactive rebase',
  'reset-soft': (t) => `Soft reset to ${t ?? 'commit'}`,
  'reset-mixed': (t) => `Mixed reset to ${t ?? 'commit'}`,
  'reset-hard': (t) => `Hard reset to ${t ?? 'commit'}`,
  revert: (t) => `Reverted ${t ?? 'commit'}`,
  undo: () => 'Undid last operation',
  redo: () => 'Redid operation',
  refresh: () => 'Refreshed repository',
  'open-terminal': () => 'Opened terminal',
  checkout: (t) => `Checked out ${t ?? 'branch'}`,
  'create-branch': (t) => `Created and checked out ${t ?? ''}`.trim(),
  'delete-branch': (t) => `Deleted branch ${t ?? ''}`.trim(),
  'rename-branch': (t) => `Renamed branch ${t ?? ''}`.trim(),
  'compare-branches': () => 'Comparing branches',
  tag: (t) => `Tagged ${t ?? 'commit'}`,
  'copy-sha': () => 'Copied SHA to clipboard',
  'open-on-github': () => 'Opened on GitHub',
  'rebase-from-here': (t) => `Rebasing from ${t ?? 'commit'}`,
  'stage-all': () => 'Staged all changes',
  'unstage-all': () => 'Unstaged all changes',
  stage: (t) => `Staged ${t ?? 'file'}`,
  unstage: (t) => `Unstaged ${t ?? 'file'}`,
  commit: () => 'Created commit',
  'commit-and-push': () => 'Committed and pushed',
  'commit-and-force-push': () => 'Committed and force-pushed',
  'restore-file': (t) => `Restored ${t ?? 'file'}`,
  'stash-file': (t) => `Stashed ${t ?? 'file'}`,
  'mark-conflicts-resolved': () => 'Marked conflicts resolved',  'ignore-file': (t) => `Ignored ${t ?? 'file'}`,
  'create-patch': (t) => `Exported patch for ${t ?? 'file'}`,
  'mark-conflict': (t) => `Marked ${t ?? 'file'} as conflicted`,
  'open-in-editor': (t) => `Opened ${t ?? 'file'} in editor`,
  'open-merge-tool': (t) => `Opened ${t ?? 'file'} in merge tool`,
  'open-diff-tool': (t) => `Opened ${t ?? 'file'} in diff tool`,
  'delete-file': (t) => `Deleted ${t ?? 'file'}`,
  'worktree-add': () => 'Added worktree',
  'worktree-remove': (t) => `Removed worktree at ${t ?? ''}`.trim(),
  'remote-add': (t) => `Added remote ${t ?? ''}`.trim(),
  'fetch-all': () => 'Fetched all remotes',
  prune: () => 'Pruned stale remote branches',
  'push-tags': () => 'Pushed tags',
}

/**
 * In-memory implementation backed by generated data. Actions resolve after a
 * short delay to mimic real latency so the UI can show progress states.
 */
export class MockGitService implements GitService {
  private data: RepositoryData | null = null
  private page: CommitPageInfo = { oldestSha: null, hasMore: false, total: null }
  private undoLabels: string[] = []
  private redoLabels: string[] = []

  get commitPage(): CommitPageInfo {
    return this.page
  }

  async recentRepos(): Promise<RecentRepository[]> {
    return []
  }

  async removeRecent(_path: string): Promise<RecentRepository[]> {
    return []
  }

  async openRepository(
    _path: string,
    options?: SnapshotRefreshOptions,
  ): Promise<{ ok: boolean; data?: RepositoryData; message: string }> {
    const data = await this.load(options)
    return { ok: true, data, message: `Opened ${data.repository.name}` }
  }

  async pickAndOpenRepository(
    options?: SnapshotRefreshOptions,
  ): Promise<{
    ok: boolean
    cancelled?: boolean
    data?: RepositoryData
    message: string
  }> {
    const data = await this.load(options)
    return { ok: true, data, message: `Opened ${data.repository.name}` }
  }

  async cloneRepository(
    _request: CloneRepoRequest,
    options?: SnapshotRefreshOptions,
  ): Promise<{ ok: boolean; data?: RepositoryData; message: string }> {
    const data = await this.load(options)
    return { ok: true, data, message: `Cloned ${data.repository.name}` }
  }

  async initRepository(
    _request: InitRepoRequest,
    options?: SnapshotRefreshOptions,
  ): Promise<{ ok: boolean; data?: RepositoryData; message: string }> {
    const data = await this.load(options)
    return { ok: true, data, message: `Initialized ${data.repository.name}` }
  }

  async discoverRepositories(_request: DiscoverReposRequest): Promise<DiscoveredRepo[]> {
    return []
  }

  async closeRepository(): Promise<void> {
    this.data = null
    this.undoLabels = []
    this.redoLabels = []
  }

  async refreshSnapshot(
    _scopes?: SnapshotScope[],
    options?: SnapshotRefreshOptions,
  ): Promise<RepositoryData> {
    return this.load(options)
  }

  async loadMoreCommits(request: CommitPageRequest): Promise<{
    commits: RepositoryData['commits']
    page: CommitPageInfo
    repositoryPath?: string
  }> {
    await delay(200)
    if (!this.data) return { commits: [], page: this.page }
    const limit = request.limit ?? DEFAULT_COMMIT_GRAPH_LIMIT
    const beforeIndex = this.data.commits.findIndex((c) => c.sha === request.beforeSha)
    if (beforeIndex < 0) {
      return { commits: [], page: { ...this.page, hasMore: false } }
    }
    const start = beforeIndex + 1
    const commits = this.data.commits.slice(start, start + limit)
    const hasMore = start + limit < this.data.commits.length
    const page: CommitPageInfo = {
      oldestSha: commits.at(-1)?.sha ?? null,
      hasMore,
      total: null,
    }
    this.page = page
    return { commits, page, repositoryPath: this.data.repository.path }
  }

  async getDiff(request: DiffRequest): Promise<DiffResult> {
    const data = await this.load()
    const file = data.workingTree.find((entry) => entry.path === request.path)
    const fromHistory = request.source === 'commit' || request.source === 'range'
    const diff = mockDiff(request.path, fromHistory ? 'modified' : (file?.status ?? 'modified'))
    return {
      ...diff,
      oldPath: file?.oldPath,
      encoding: diff.binary ? undefined : 'UTF-8',
    }
  }

  async getImagePreview(request: ImagePreviewRequest): Promise<ImagePreviewResult> {
    return {
      path: request.path,
      mime: 'image/png',
      oldImage: null,
      newImage: null,
      tooLarge: false,
    }
  }

  async getBlame(request: BlameRequest): Promise<BlameResult> {
    const data = await this.load()
    return buildMockBlame(request.path, data.authors).blame
  }

  async getFileHistory(request: FileHistoryRequest): Promise<FileHistoryResult> {
    const data = await this.load()
    const limit = request.limit ?? 10
    return {
      path: request.path,
      entries: buildMockBlame(request.path, data.authors).history.slice(0, limit),
    }
  }

  async getConflict(request: ConflictRequest): Promise<ConflictResult> {
    const data = await this.load()
    const conflicted = data.workingTree.some(
      (file) => file.path === request.path && file.status === 'conflicted',
    )
    if (conflicted && request.path === MOCK_CONFLICT_PATH) {
      return mockConflictResult(request.path)
    }
    return {
      path: request.path,
      binary: false,
      hasMarkers: false,
      blocks: [],
      versions: { base: null, ours: null, theirs: null },
      oursCommit: null,
      theirsCommit: null,
      worktree: null,
    }
  }

  async getCommitFiles(sha: string): Promise<RepositoryData['workingTree']> {
    const data = await this.load()
    const stashMatch = /^stash@\{\d+\}$/.exec(sha)
    if (stashMatch) {
      const tag = sha.replace(/[^a-z0-9]+/gi, '')
      return data.workingTree.slice(0, Math.min(8, data.workingTree.length)).map((file, index) => ({
        ...file,
        id: `stash-${tag}-${index}`,
        staged: false,
      }))
    }
    const commit = data.commits.find((c) => c.sha === sha)
    if (!commit) return []
    const limit = commit.isMerge ? 8 : 5
    return data.workingTree.slice(0, Math.min(limit, data.workingTree.length)).map((file, index) => ({
      ...file,
      id: `commit-${sha.slice(0, 7)}-${index}`,
      staged: false,
    }))
  }

  async getCompareFiles(fromSha: string, toSha: string): Promise<RepositoryData['workingTree']> {
    const data = await this.load()
    void fromSha
    void toSha
    return data.workingTree.slice(0, 4).map((file, index) => ({
      ...file,
      id: `compare-${index}`,
      staged: false,
    }))
  }

  async search(query: SearchQuery): Promise<SearchResults> {
    const data = await this.load()
    const needle = query.text.toLowerCase()
    const commits = data.commits
      .filter((c) => c.subject.toLowerCase().includes(needle) || c.sha.startsWith(needle))
      .slice(0, query.limit ?? 50)
      .map((c) => ({
        sha: c.sha,
        shortSha: c.shortSha,
        subject: c.subject,
        author: c.author.name,
        date: c.date.toISOString(),
      }))
    const files = data.workingTree
      .map((f) => f.path)
      .filter((p) => p.toLowerCase().includes(needle))
      .slice(0, query.limit ?? 50)
    return { commits, files }
  }

  async getRebaseCommits(request: RebaseCommitsRequest): Promise<RebaseCommitsResult> {
    const data = await this.load()
    const countMatch = /^HEAD~(\d+)$/.exec(request.base.trim())
    const count = countMatch ? Number(countMatch[1]) : 5
    const slice = data.commits.slice(0, Math.max(1, count)).reverse()
    return {
      base: request.base,
      baseShortSha: slice[0]?.shortSha ?? 'base',
      commits: slice.map((c) => ({
        sha: c.sha,
        shortSha: c.shortSha,
        subject: c.subject,
        authorName: c.author.name,
        date: c.date.toISOString(),
      })),
    }
  }

  async openTerminal(): Promise<boolean> {
    return true
  }

  async openPath(): Promise<void> {}

  async openInEditor(): Promise<void> {}

  async openInMergeTool(): Promise<boolean> {
    return true
  }

  async openInDiffTool(): Promise<void> {}

  async revealPath(): Promise<void> {}

  async cancelActiveOperation(): Promise<void> {}

  async load(options?: SnapshotRefreshOptions): Promise<RepositoryData> {
    await delay(280)
    if (!this.data) {
      const data = generateAwesomeShop(400)
      this.data = mockScenario() === 'conflict' ? applyMockConflict(data) : data
    }
    const limit = options?.commitLimit ?? DEFAULT_COMMIT_GRAPH_LIMIT
    const commits = this.data.commits.slice(0, limit)
    const page: CommitPageInfo = {
      oldestSha: commits.at(-1)?.sha ?? null,
      hasMore: this.data.commits.length > limit,
      total: null,
    }
    this.page = page
    this.syncUndoState()
    return { ...this.data, commits }
  }

  private syncUndoState(): void {
    if (!this.data) return
    this.data.repository = {
      ...this.data.repository,
      canUndo: this.undoLabels.length > 0,
      canRedo: this.redoLabels.length > 0,
      undoLabel: this.undoLabels.at(-1) ?? null,
      redoLabel: this.redoLabels.at(-1) ?? null,
    }
  }

  async execute(action: GitAction): Promise<ActionResult> {
    await delay(latencyFor(action.kind))
    const mockCommand = (extra: string[] = []) => {
      const argv = [action.kind, ...(action.target ? [action.target] : []), ...extra]
      return {
        argv,
        command: `git ${argv.join(' ')}`,
        stdout: '',
        stderr: '',
        exitCode: 0,
        ok: true,
        truncated: false,
      }
    }

    if (action.kind === 'undo') {
      if (this.undoLabels.length === 0) {
        return { ok: false, message: 'Nothing to undo.' }
      }
      const label = this.undoLabels.pop()!
      this.redoLabels.push(label)
      this.syncUndoState()
      return { ok: true, message: `Undid ${label}`, commands: [mockCommand()] }
    }

    if (action.kind === 'redo') {
      if (this.redoLabels.length === 0) {
        return { ok: false, message: 'Nothing to redo.' }
      }
      const label = this.redoLabels.pop()!
      this.undoLabels.push(label)
      this.syncUndoState()
      return { ok: true, message: `Redid ${label}`, commands: [mockCommand()] }
    }

    const message = ACTION_MESSAGES[action.kind]?.(action.target) ?? `Ran ${action.kind}`
    if (isJournalableAction(action.kind)) {
      this.undoLabels.push(journalLabel(action))
      this.redoLabels = []
      this.syncUndoState()
    }
    return { ok: true, message, commands: [mockCommand()] }
  }

  onRepositoryChanged(_cb: (event: RepoChangeEvent) => void): () => void {
    return () => {}
  }

  onProgress(_cb: (progress: import('@shared/git/models').OperationProgress) => void): () => void {
    return () => {}
  }
}

function latencyFor(kind: GitActionKind): number {
  if (kind === 'fetch' || kind === 'pull' || kind === 'sync') return 900
  if (kind === 'push' || kind === 'force-push' || kind === 'commit-and-push' || kind === 'commit-and-force-push') return 1100
  if (kind === 'copy-sha' || kind === 'undo' || kind === 'redo') return 120
  return 360
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function mockScenario(): string | null {
  if (typeof window === 'undefined') return null
  return new URLSearchParams(window.location.search).get('mock')
}
