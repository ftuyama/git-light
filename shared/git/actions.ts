/**
 * The full set of mutating/side-effecting operations the UI can request. The
 * renderer dispatches these as `GitAction`s; the main-process action router
 * maps each to concrete git commands. `meta` carries operation-specific
 * parameters (commit message, merge mode, etc.).
 */
export type GitActionKind =
  // Remote
  | 'fetch'
  | 'fetch-all'
  | 'pull'
  | 'push'
  | 'force-push'
  | 'push-tags'
  | 'prune'
  | 'remote-add'
  | 'sync'
  // Stash
  | 'stash'
  | 'stash-files'
  | 'apply-stash'
  | 'apply-stash-file'
  | 'pop-stash'
  | 'drop-stash'
  | 'rename-stash'
  // History rewrite / integration
  | 'cherry-pick'
  | 'cherry-pick-continue'
  | 'cherry-pick-abort'
  | 'merge'
  | 'merge-continue'
  | 'merge-abort'
  | 'rebase'
  | 'interactive-rebase'
  | 'rebase-from-here'
  | 'rebase-range'
  | 'rebase-continue'
  | 'rebase-abort'
  | 'rebase-skip'
  | 'reset-soft'
  | 'reset-mixed'
  | 'reset-hard'
  | 'revert'
  | 'revert-continue'
  | 'revert-abort'
  | 'undo'
  | 'redo'
  // Repository / misc
  | 'refresh'
  | 'open-terminal'
  | 'reveal-in-finder'
  | 'open-remote'
  | 'copy-sha'
  | 'open-on-github'
  // Branches
  | 'checkout'
  | 'checkout-commit'
  | 'create-branch'
  | 'delete-branch'
  | 'delete-remote-branch'
  | 'rename-branch'
  | 'set-upstream'
  | 'compare-branches'
  // Tags
  | 'tag'
  | 'create-tag'
  | 'delete-tag'
  | 'checkout-tag'
  // Working tree
  | 'stage'
  | 'unstage'
  | 'stage-all'
  | 'unstage-all'
  | 'discard-file'
  | 'discard-all'
  | 'discard-patch'
  | 'delete-file'
  | 'ignore-file'
  | 'stash-file'
  | 'create-patch'
  | 'open-file'
  | 'open-in-editor'
  | 'open-merge-tool'
  | 'open-diff-tool'
  | 'restore-file'
  | 'stage-patch'
  | 'unstage-patch'
  // Worktrees
  | 'worktree-add'
  | 'worktree-remove'
  // Git LFS
  | 'lfs-track'
  | 'lfs-untrack'
  | 'lfs-prune'
  // Bisect
  | 'bisect-start'
  | 'bisect-good'
  | 'bisect-bad'
  | 'bisect-skip'
  | 'bisect-reset'
  // Merge conflicts
  | 'resolve-conflict-ours'
  | 'resolve-conflict-theirs'
  | 'save-conflict-resolution'
  | 'mark-conflict'
  | 'mark-conflict-resolved'
  | 'mark-conflicts-resolved'
  // Commit
  | 'commit'
  | 'amend'
  | 'commit-and-push'
  | 'commit-and-force-push'

export interface GitAction {
  kind: GitActionKind
  /** Primary target: branch name, SHA, tag, file path, stash ref, etc. */
  target?: string
  meta?: Record<string, unknown>
}

export interface ActionResult {
  ok: boolean
  message: string
  /** Successful action that changed nothing; render as neutral information. */
  noop?: boolean
  errorCode?: import('./errors').GitErrorCode
  /** Paths git named in the failure, e.g. files blocking a checkout. */
  files?: string[]
  commands?: import('./models').ExecutedGitCommand[]
}
