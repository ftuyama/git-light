import { defineStore } from 'pinia'
import type { RebaseCommitEntry, RebaseTodoAction, RebaseTodoLine } from '@shared/git/rebase'
import { localizedGitErrorMessage } from '@/lib/git/errorMessage'
import { gitService } from '@/lib/git'
import { translate } from '@/locales'
import { useRepositoryStore } from '@/stores/repository'
import { useSelectionStore } from '@/stores/selection'
import { useToastStore } from '@/stores/toast'

export interface RebasePlanEntry extends RebaseCommitEntry {
  action: RebaseTodoAction
  message: string
}

interface InteractiveRebaseState {
  isOpen: boolean
  /** Rebase plan or cherry-pick plan; both share the same planner UI. */
  mode: 'rebase' | 'cherry-pick'
  base: string
  baseShortSha: string | null
  entries: RebasePlanEntry[]
  loading: boolean
  starting: boolean
  dragIndex: number | null
}

export const REBASE_ACTIONS: RebaseTodoAction[] = ['pick', 'reword', 'edit', 'squash', 'fixup', 'drop']
export const CHERRY_PICK_ACTIONS: RebaseTodoAction[] = ['pick', 'reword', 'squash', 'drop']

/** Catalog keys for the todo actions; `REBASE_ACTIONS` keeps the git order. */
export const REBASE_ACTION_LABEL_KEYS: Record<RebaseTodoAction, string> = {
  pick: 'rebase.actions.pick',
  reword: 'rebase.actions.reword',
  edit: 'rebase.actions.edit',
  squash: 'rebase.actions.squash',
  fixup: 'rebase.actions.fixup',
  drop: 'rebase.actions.drop',
}

/** Selected commits as plan rows, oldest first so the plan reads in apply order. */
function planEntriesFor(
  repo: ReturnType<typeof useRepositoryStore>,
  shas: string[],
): RebaseCommitEntry[] {
  const bySha = new Map(repo.commits.map((commit, index) => [commit.sha, { commit, index }]))
  return [...new Set(shas)]
    .map((sha) => bySha.get(sha))
    .filter((entry): entry is NonNullable<typeof entry> => entry != null)
    .sort((a, b) => b.index - a.index)
    .map(({ commit }) => ({
      sha: commit.sha,
      shortSha: commit.shortSha,
      subject: commit.subject,
      authorName: commit.author.name,
      date: commit.date.toISOString(),
    }))
}

export const useInteractiveRebaseStore = defineStore('interactiveRebase', {
  state: (): InteractiveRebaseState => ({
    isOpen: false,
    mode: 'rebase',
    base: 'HEAD~5',
    baseShortSha: null,
    entries: [],
    loading: false,
    starting: false,
    dragIndex: null,
  }),

  getters: {
  },

  actions: {
    open(fromCommitSha?: string): void {
      const repo = useRepositoryStore()
      if (!repo.hasOpenRepo) return

      this.mode = 'rebase'
      if (fromCommitSha) {
        const commit = repo.commits.find((c) => c.sha === fromCommitSha || c.shortSha === fromCommitSha)
        if (commit?.parents[0]) {
          this.base = commit.parents[0]
        } else {
          this.base = `${fromCommitSha}^`
        }
      } else {
        const selectedSha = useSelectionStore().selectedSha
        const selected = selectedSha
          ? repo.commits.find((c) => c.sha === selectedSha)
          : undefined
        if (selected?.parents[0]) {
          this.base = selected.parents[0]
        } else {
          this.base = 'HEAD~5'
        }
      }

      this.baseShortSha = null
      this.entries = []
      this.isOpen = true
      void this.loadCommits()
    },

    /** Open the planner ending at an explicit base ref (e.g. a branch name). */
    openAtBase(base: string): void {
      const repo = useRepositoryStore()
      if (!repo.hasOpenRepo) return

      this.mode = 'rebase'
      this.base = base
      this.baseShortSha = null
      this.entries = []
      this.isOpen = true
      void this.loadCommits()
    },

    /** Build a cherry-pick plan from the selected commits (oldest first). */
    openCherryPick(shas: string[]): void {
      const repo = useRepositoryStore()
      if (!repo.hasOpenRepo) return
      const entries = planEntriesFor(repo, shas)
      if (entries.length === 0) return

      this.mode = 'cherry-pick'
      this.base = ''
      this.baseShortSha = null
      this.entries = entries.map((entry) => ({
        ...entry,
        action: 'pick',
        message: entry.subject,
      }))
      this.isOpen = true
      this.loading = false
    },

    /** Squash the selected commits by pre-filling an interactive rebase plan. */
    openSquash(shas: string[]): void {
      const repo = useRepositoryStore()
      if (!repo.hasOpenRepo) return
      const entries = planEntriesFor(repo, shas)
      if (entries.length < 2) return
      const indexes = [...new Set(shas)]
        .map((sha) => repo.commits.findIndex((commit) => commit.sha === sha))
        .filter((index) => index >= 0)
        .sort((a, b) => a - b)
      const newest = repo.commits[indexes[0] ?? -1]
      if (!newest || newest.sha !== repo.repository?.headSha) {
        useToastStore().push(translate('graph.toast.rebaseFromHead'), 'error')
        return
      }
      for (let i = 0; i < indexes.length - 1; i++) {
        if (repo.commits[indexes[i]].parents[0] !== repo.commits[indexes[i + 1]].sha) {
          useToastStore().push(translate('graph.toast.linearRangeRequired'), 'error')
          return
        }
      }
      const oldest = repo.commits[indexes[indexes.length - 1]]
      const base = oldest?.parents[0]
      if (!base) {
        useToastStore().push(translate('rebase.toast.rootCommit'), 'error')
        return
      }

      this.mode = 'rebase'
      this.base = base
      this.baseShortSha = base.slice(0, 7)
      this.entries = entries.map((entry, index) => ({
        ...entry,
        action: index === 0 ? 'pick' : 'squash',
        message: entry.subject,
      }))
      this.isOpen = true
      this.loading = false
    },

    close(): void {
      if (this.starting) return
      this.isOpen = false
      this.entries = []
      this.dragIndex = null
    },

    async loadCommits(): Promise<void> {
      const base = this.base.trim()
      if (!base) {
        useToastStore().push(translate('rebase.toast.baseRequired'), 'error')
        return
      }

      this.loading = true
      try {
        const result = await gitService.getRebaseCommits({ base })
        this.base = result.base
        this.baseShortSha = result.baseShortSha
        this.entries = result.commits.map((commit) => ({
          ...commit,
          action: 'pick' as const,
          message: commit.subject,
        }))
      } catch (error) {
        this.entries = []
        useToastStore().push(localizedGitErrorMessage(error), 'error')
      } finally {
        this.loading = false
      }
    },

    setBase(value: string): void {
      this.base = value
    },

    setAction(index: number, action: RebaseTodoAction): void {
      const entry = this.entries[index]
      if (!entry) return
      entry.action = action
      if (action === 'reword' && !entry.message) {
        entry.message = entry.subject
      }
    },

    setMessage(index: number, message: string): void {
      const entry = this.entries[index]
      if (!entry) return
      entry.message = message
    },

    moveEntry(from: number, to: number): void {
      if (from === to || from < 0 || to < 0 || from >= this.entries.length || to >= this.entries.length) {
        return
      }
      const [item] = this.entries.splice(from, 1)
      this.entries.splice(to, 0, item)
    },

    setDragIndex(index: number | null): void {
      this.dragIndex = index
    },

    async start(): Promise<void> {
      if (this.entries.length === 0) return

      const repo = useRepositoryStore()
      const lines: RebaseTodoLine[] = this.entries.map((entry) => ({
        sha: entry.sha,
        subject: entry.subject,
        action: entry.action,
        ...(entry.action === 'reword' ? { message: entry.message || entry.subject } : {}),
      }))

      this.starting = true
      try {
        const ok =
          this.mode === 'cherry-pick'
            ? await repo.runAction({
                kind: 'cherry-pick',
                target: this.entries[0]?.sha,
                meta: { entries: lines },
              })
            : await repo.runAction({
                kind: 'interactive-rebase',
                target: this.base,
                meta: { entries: lines },
              })
        if (ok) {
          this.isOpen = false
          this.entries = []
        }
      } finally {
        this.starting = false
      }
    },
  },
})
