/**
 * Wire models exchanged over IPC. These mirror the renderer domain types in
 * `src/types/git.ts` but use ISO-8601 string dates so the payload is trivially
 * serializable and unambiguous across the process boundary. `TauriGitService`
 * revives the strings into `Date` objects for the UI layer.
 */

export interface WireAuthor {
  name: string
  email: string
  avatarUrl: string
  initials: string
  color: string
}

export type WireRefType = 'head' | 'localBranch' | 'remoteBranch' | 'tag' | 'stash'

export interface WireRef {
  type: WireRefType
  name: string
  label: string
  isHead?: boolean
}

export interface WireCommit {
  sha: string
  shortSha: string
  parents: string[]
  subject: string
  body?: string
  author: WireAuthor
  committer: WireAuthor
  date: string
  refs: WireRef[]
  isMerge: boolean
  isCherryPick?: boolean
  /** Backfilled stash base outside the loaded window; excluded from pagination cursors. */
  isStashBase?: boolean
}

export type WireBranchKind = 'local' | 'remote'

export interface WireBranch {
  id: string
  name: string
  kind: WireBranchKind
  group: string
  remote?: string
  tipSha: string
  ahead: number
  behind: number
  isCurrent: boolean
  isFavorite: boolean
  lastActivity: string
  upstream?: string
}

export interface WireTag {
  id: string
  name: string
  sha: string
  message: string
  date: string
  annotated: boolean
}

export interface WireStash {
  id: string
  /** Commit SHA of the stash entry; stable across index shifts. */
  sha: string
  index: number
  message: string
  branch: string
  date: string
  filesChanged: number
  /** First-parent (base) commit the stash was created on; null when unresolvable. */
  baseSha: string | null
  /** Subject of the base commit; present when the base was resolved. */
  baseSubject?: string | null
}

export interface WireWorktree {
  id: string
  path: string
  branch: string
  /** Commit checked out in this worktree (`HEAD`), including detached HEAD. */
  headSha: string
  isMain: boolean
  isLocked: boolean
  /** Files with uncommitted changes; 0 for clean and for the open checkout. */
  changes: number
}

export type WireFileStatus =
  | 'modified'
  | 'added'
  | 'deleted'
  | 'renamed'
  | 'copied'
  | 'untracked'
  | 'ignored'
  | 'conflicted'

export interface WireWorkingTreeFile {
  id: string
  path: string
  fileName: string
  directory: string
  status: WireFileStatus
  staged: boolean
  additions: number
  deletions: number
  oldPath?: string
  isSubmodule?: boolean
}

/** In-progress git operation detected from the `.git` directory. */
export interface RepoState {
  detachedHead: boolean
  merging: boolean
  rebasing: boolean
  cherryPicking: boolean
  reverting: boolean
  bisecting: boolean
  /** Short label for the status bar, e.g. "REBASING (2/5)". */
  operationLabel: string | null
  /** Branch/commit being merged, cherry-picked, reverted or rebased. */
  operationSource: string | null
  /** Prepared commit message for an in-progress merge (MERGE_MSG). */
  mergeMessage?: string | null
}

export interface WireRepository {
  name: string
  path: string
  gitVersion: string
  currentBranch: string
  detached: boolean
  headSha: string
  ahead: number
  behind: number
  remoteUrl: string
  remotes: WireRemote[]
  state: RepoState
  canUndo: boolean
  canRedo: boolean
  undoLabel: string | null
  redoLabel: string | null
}

export interface WireRemote {
  name: string
  fetchUrl: string
  pushUrl: string
}

/** Which commits to include in the commit graph. */
export type GraphScope = 'head' | 'all'

/** Commit-graph pagination metadata. */
export interface CommitPageInfo {
  /** SHA of the oldest loaded commit; pass back to fetch the next page. */
  oldestSha: string | null
  hasMore: boolean
  total: number | null
}

export interface WireRepositorySnapshot {
  repository: WireRepository
  commits: WireCommit[]
  page: CommitPageInfo
  branches: WireBranch[]
  tags: WireTag[]
  stashes: WireStash[]
  worktrees: WireWorktree[]
  workingTree: WireWorkingTreeFile[]
  authors: WireAuthor[]
  /** Git `user.name` / `user.email` for the next commit. */
  commitAuthor: WireAuthor
}

export interface SnapshotOptions {
  /** Max commits to load in the graph window. */
  commitLimit?: number
  /** HEAD-only or all branches (`--all`). Defaults to `'all'`. */
  graphScope?: GraphScope
  /** Bypass the commits cache and re-run `git log`. */
  invalidateCommits?: boolean
  /** Which parts to (re)compute; omit for a full snapshot. */
  scopes?: SnapshotScope[]
}

export type SnapshotScope = 'commits' | 'status' | 'branches' | 'tags' | 'stashes' | 'worktrees'

export interface CommitPageRequest {
  /** Load commits older than this SHA (exclusive). */
  beforeSha: string
  limit?: number
  graphScope?: GraphScope
  /** Commits already loaded; used with `graphScope: 'all'` (`git log --skip`). */
  skip?: number
}

export interface CommitPageResult {
  commits: WireCommit[]
  page: CommitPageInfo
}

/** Long-running operation progress pushed from main to renderer. */
export interface OperationProgress {
  operationId: string
  kind: string
  phase: string
  /** 0..100 when known, otherwise null for indeterminate. */
  percent: number | null
  done: boolean
}

export interface RepoChangeEvent {
  path: string
  /** Which areas likely changed, to allow scoped refresh. */
  scopes: SnapshotScope[]
}

/* ----------------------------- Diff models ----------------------------- */

export type DiffSource = 'worktree' | 'index' | 'commit' | 'range'

export interface DiffRequest {
  path: string
  source: DiffSource
  /** For source==='commit' or 'range'. */
  sha?: string
  toSha?: string
  ignoreWhitespace?: boolean
}

export interface CommitFilesRequest {
  sha: string
}

export interface CompareCommitsRequest {
  fromSha: string
  toSha: string
}

export interface DiffLine {
  type: 'context' | 'add' | 'del' | 'hunk' | 'meta'
  content: string
  oldLine: number | null
  newLine: number | null
}

export interface DiffHunk {
  header: string
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  lines: DiffLine[]
}

export interface DiffResult {
  path: string
  oldPath?: string
  binary: boolean
  tooLarge: boolean
  language: string
  hunks: DiffHunk[]
  additions: number
  deletions: number
  /** Patch metadata used to rebuild `git apply` payloads. */
  newFile?: boolean
  deletedFile?: boolean
  fileMode?: number
  /** Diff content uses CRLF; patches must restore `\r` on body lines. */
  crlf?: boolean
  /** Detected encoding of the shown content (e.g. `UTF-8`). */
  encoding?: string
  /**
   * Full text of the new/current side (LF-normalized), used by the whole-file
   * views. Absent for binary/oversized files or when the text is not UTF-8.
   */
  content?: string
}

/* ------------------------- Image preview models ------------------------ */

export interface ImagePreviewRequest {
  path: string
  source: DiffSource
  /** For source==='commit' or 'range'. */
  sha?: string
  toSha?: string
}

export interface ImagePreviewSide {
  dataUrl: string
  sizeBytes: number
}

export interface ImagePreviewResult {
  path: string
  mime: string
  oldImage?: ImagePreviewSide | null
  newImage?: ImagePreviewSide | null
  tooLarge: boolean
}

/* ----------------------------- Blame models ---------------------------- */

export interface BlameRequest {
  path: string
  source: DiffSource
  sha?: string
  toSha?: string
}

export interface WireBlameLine {
  lineNumber: number
  commitSha: string
  shortSha: string
  author: string
  authorEmail: string
  authorTime: number
  summary?: string
  content: string
}

export interface BlameResult {
  path: string
  language: string
  lines: WireBlameLine[]
}

/* ------------------------ File history models ------------------------- */

export interface FileHistoryRequest {
  path: string
  limit?: number
}

export interface FileHistoryEntry {
  sha: string
  shortSha: string
  subject: string
  author: string
  date: string
}

export interface FileHistoryResult {
  path: string
  entries: FileHistoryEntry[]
}

/* --------------------------- Conflict models --------------------------- */

export interface ConflictRequest {
  path: string
}

export interface ConflictBlock {
  index: number
  oursLabel: string
  theirsLabel: string
  ours: string
  theirs: string
  base?: string
  startLine: number
  endLine: number
}

export interface ConflictVersions {
  base: string | null
  ours: string | null
  theirs: string | null
}

export interface ConflictResult {
  path: string
  binary: boolean
  hasMarkers: boolean
  blocks: ConflictBlock[]
  versions: ConflictVersions
  oursCommit: string | null
  theirsCommit: string | null
  /** Current on-disk contents, including conflict markers when present. */
  worktree: string | null
}

/* ---------------------------- Search models ---------------------------- */

export interface SearchQuery {
  text: string
  fields?: ('message' | 'author' | 'sha')[]
  regex?: boolean
  limit?: number
  graphScope?: GraphScope
}

export interface SearchCommitHit {
  sha: string
  shortSha: string
  subject: string
  author: string
  date: string
}

export interface SearchResults {
  commits: SearchCommitHit[]
  files: string[]
}

/* ---------------------------- Action models ---------------------------- */

export interface RecentRepository {
  path: string
  name: string
  lastOpened: number
}

export interface OpenRepoResult {
  ok: boolean
  snapshot?: WireRepositorySnapshot
  error?: import('./errors').SerializedGitError
}

/* ---------------------- Onboarding (clone/init/discover) ---------------------- */

export interface DiscoveredRepo {
  path: string
  name: string
}

export interface CloneRepoRequest {
  url: string
  parentPath: string
  name?: string
}

export interface InitRepoRequest {
  path: string
  defaultBranch?: string
}

export interface DiscoverReposRequest {
  root: string
  maxDepth?: number
}

export interface ExecutedGitCommand {
  /** Full argv without the leading `git`, e.g. `["fetch", "--all"]`. */
  argv: string[]
  /** Human-readable command line, e.g. `git fetch --all`. */
  command: string
  stdout: string
  stderr: string
  exitCode: number | null
  /** True when the command exited with 0 (or was allowed to fail). */
  ok: boolean
  /** True when stdout/stderr were truncated for transport. */
  truncated: boolean
}

export interface ActionEnvelope {
  ok: boolean
  message: string
  /** Successful action that changed nothing (e.g. no local changes to stash). */
  noop?: boolean
  error?: import('./errors').SerializedGitError
  /** Conflicted files when an operation stops mid-way. */
  conflicts?: string[]
  /** Every git CLI invocation executed for this action, in order. */
  commands?: ExecutedGitCommand[]
}
