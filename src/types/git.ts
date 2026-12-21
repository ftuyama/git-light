import type { RepoState } from '@shared/git/models'

export type { GitAction, GitActionKind, ActionResult } from '@shared/git/actions'

export interface Author {
  name: string
  email: string
  avatarUrl: string
  initials: string
  color: string
}

export type RefType = 'head' | 'localBranch' | 'remoteBranch' | 'tag' | 'stash'

export interface Ref {
  type: RefType
  name: string
  /** Short display name, e.g. "feature/payment" or "origin/main". */
  label: string
  isHead?: boolean
}

export interface Commit {
  sha: string
  shortSha: string
  parents: string[]
  subject: string
  body?: string
  author: Author
  committer: Author
  date: Date
  refs: Ref[]
  isMerge: boolean
  isCherryPick?: boolean
  /** Backfilled stash base outside the loaded window; excluded from pagination cursors. */
  isStashBase?: boolean
}

export type BranchKind = 'local' | 'remote'

export interface Branch {
  id: string
  name: string
  kind: BranchKind
  /** Grouping prefix, e.g. "feature", "release", "hotfix", or "" for root. */
  group: string
  remote?: string
  tipSha: string
  ahead: number
  behind: number
  isCurrent: boolean
  isFavorite: boolean
  lastActivity: Date
  upstream?: string
}

export interface Tag {
  id: string
  name: string
  sha: string
  message: string
  date: Date
  annotated?: boolean
}

export interface Stash {
  id: string
  /** Commit SHA of the stash entry; stable across index shifts. */
  sha: string
  index: number
  message: string
  branch: string
  date: Date
  filesChanged: number
  /** First-parent (base) commit the stash was created on; null when unresolvable. */
  baseSha: string | null
  /** Subject of the base commit; present when the base was resolved. */
  baseSubject?: string | null
}

export interface Worktree {
  id: string
  path: string
  branch: string
  /** Commit checked out in this worktree (`HEAD`), including detached HEAD. */
  headSha?: string
  isMain: boolean
  isLocked: boolean
  /** Files with uncommitted changes; 0 for clean and for the open checkout. */
  changes: number
}

export type FileStatus =
  | 'modified'
  | 'added'
  | 'deleted'
  | 'renamed'
  | 'copied'
  | 'untracked'
  | 'ignored'
  | 'conflicted'

export interface WorkingTreeFile {
  id: string
  path: string
  fileName: string
  directory: string
  status: FileStatus
  staged: boolean
  additions: number
  deletions: number
  oldPath?: string
  isSubmodule?: boolean
}

export interface Remote {
  name: string
  fetchUrl: string
  pushUrl: string
}

export interface Repository {
  name: string
  path: string
  gitVersion: string
  currentBranch: string
  ahead: number
  behind: number
  remoteUrl: string
  detached?: boolean
  headSha?: string
  remotes?: Remote[]
  state?: RepoState
  canUndo?: boolean
  canRedo?: boolean
  undoLabel?: string | null
  redoLabel?: string | null
}

export interface RepositoryData {
  repository: Repository
  commits: Commit[]
  branches: Branch[]
  tags: Tag[]
  stashes: Stash[]
  worktrees: Worktree[]
  workingTree: WorkingTreeFile[]
  authors: Author[]
  /** Git `user.name` / `user.email` for the next commit. */
  commitAuthor: Author
}

