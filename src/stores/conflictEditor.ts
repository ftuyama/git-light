import { defineStore } from 'pinia'
import type { ConflictResult } from '@shared/git/models'
import {
  applyEditorChange,
  buildConflictDraft,
  buildConflictLayout,
  clearBlock,
  sourceLines,
  textOfLines,
  toggleBlockLine,
  toggleBlockSide,
  unresolvedCount,
  useBothBlockSides,
  useOnlyBlockSide,
  type ConflictDraft,
  type ConflictLayout,
  type ConflictSide,
  type EditorChange,
} from '@/lib/conflicts/model'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoDiffStore } from '@/stores/repoDiff'

export interface ConflictSource {
  ours: string[]
  theirs: string[]
}

export interface ConflictSession {
  path: string
  signature: string
  result: ConflictResult
  layout: ConflictLayout
  source: ConflictSource
  draft: ConflictDraft
  activeBlock: number
  externalChange: boolean
  pendingResult: ConflictResult | null
}

interface CachedDraft {
  signature: string
  draft: ConflictDraft
}

function signatureOf(result: ConflictResult): string {
  return `${result.worktree ?? ''}\u0000${result.versions.ours ?? ''}\u0000${
    result.versions.theirs ?? ''
  }`
}

function createSession(result: ConflictResult, cached?: CachedDraft): ConflictSession {
  const signature = signatureOf(result)
  const layout = buildConflictLayout(result)
  const source: ConflictSource = {
    ours: sourceLines(result.versions.ours),
    theirs: sourceLines(result.versions.theirs),
  }
  const draft =
    cached && cached.signature === signature ? cached.draft : buildConflictDraft(result, layout)
  return {
    path: result.path,
    signature,
    result,
    layout,
    source,
    draft,
    activeBlock: 0,
    externalChange: false,
    pendingResult: null,
  }
}

const emptyState = () => ({
  current: null as ConflictSession | null,
  cached: {} as Record<string, CachedDraft>,
  saving: false,
})

export const useConflictEditorStore = defineStore('conflictEditor', {
  state: emptyState,

  getters: {
    blockCount: (state) => state.current?.layout.regions.length ?? 0,
    unresolved(state): number {
      return state.current ? unresolvedCount(state.current.draft) : 0
    },
    canSave(): boolean {
      const session = this.current
      return Boolean(session && !this.saving && unresolvedCount(session.draft) === 0)
    },
  },

  actions: {
    /** Called whenever the conflict loader delivers a file. */
    syncConflict(result: ConflictResult): void {
      const session = this.current
      if (session?.path === result.path) {
        if (session.signature === signatureOf(result)) return
        if (session.draft.dirty) {
          session.externalChange = true
          session.pendingResult = result
          return
        }
        this.current = createSession(result)
        return
      }
      if (session) {
        this.cached[session.path] = { signature: session.signature, draft: session.draft }
      }
      const cached = this.cached[result.path]
      this.current = createSession(result, cached)
    },

    reloadExternal(): void {
      const session = this.current
      if (!session?.pendingResult) return
      delete this.cached[session.path]
      this.current = createSession(session.pendingResult)
    },

    dismissExternal(): void {
      const session = this.current
      if (!session) return
      session.externalChange = false
      session.pendingResult = null
    },

    setActiveBlock(index: number): void {
      const session = this.current
      if (!session) return
      const count = session.result.blocks.length
      if (count === 0) return
      session.activeBlock = Math.max(0, Math.min(count - 1, index))
    },

    stepBlock(delta: number): void {
      const session = this.current
      if (!session || !session.result.blocks.length) return
      const count = session.result.blocks.length
      session.activeBlock = (session.activeBlock + delta + count) % count
    },

    toggleSide(blockIndex: number, side: ConflictSide): void {
      const session = this.current
      if (!session) return
      session.draft = toggleBlockSide(session.draft, blockIndex, side, { source: session.source })
      session.activeBlock = blockIndex
    },

    toggleLine(blockIndex: number, side: ConflictSide, lineNumber: number): void {
      const session = this.current
      if (!session) return
      session.draft = toggleBlockLine(session.draft, blockIndex, side, lineNumber, {
        source: session.source,
      })
      session.activeBlock = blockIndex
    },

    useOnlySide(blockIndex: number, side: ConflictSide): void {
      const session = this.current
      if (!session) return
      session.draft = useOnlyBlockSide(session.draft, blockIndex, side, { source: session.source })
      session.activeBlock = blockIndex
    },

    useBothSides(blockIndex: number): void {
      const session = this.current
      if (!session) return
      session.draft = useBothBlockSides(session.draft, blockIndex, { source: session.source })
      session.activeBlock = blockIndex
    },

    clear(blockIndex: number): void {
      const session = this.current
      if (!session) return
      session.draft = clearBlock(session.draft, blockIndex, { source: session.source })
      session.activeBlock = blockIndex
    },

    onEditorChange(change: EditorChange): void {
      const session = this.current
      if (!session) return
      session.draft = applyEditorChange(session.draft, change)
    },

    discardAndReset(): void {
      this.$reset()
    },

    async save(): Promise<boolean> {
      const session = this.current
      if (!session || this.saving) return false
      if (unresolvedCount(session.draft) > 0) return false
      this.saving = true
      const repo = useRepositoryStore()
      const diffStore = useRepoDiffStore()
      const ok = await repo.saveConflictResolution(session.path, textOfLines(session.draft.lines))
      this.saving = false
      if (!ok) return false

      delete this.cached[session.path]
      this.current = null

      const next = repo.workingTree.find(
        (file) => file.status === 'conflicted' && file.path !== session.path,
      )
      if (next) {
        diffStore.selectFile(next.path)
      } else {
        this.cached = {}
        diffStore.selectFile(null)
      }
      return true
    },

    /** Stages one whole side for the current file and moves on. */
    async takeWholeFile(side: ConflictSide): Promise<void> {
      const session = this.current
      if (!session || this.saving) return
      this.saving = true
      const repo = useRepositoryStore()
      const diffStore = useRepoDiffStore()
      if (side === 'ours') await repo.resolveConflictOurs(session.path)
      else await repo.resolveConflictTheirs(session.path)
      this.saving = false
      const stillConflicted = repo.workingTree.some(
        (file) => file.path === session.path && file.status === 'conflicted',
      )
      if (stillConflicted) return
      delete this.cached[session.path]
      this.current = null
      const next = repo.workingTree.find(
        (file) => file.status === 'conflicted' && file.path !== session.path,
      )
      if (next) diffStore.selectFile(next.path)
      else {
        this.cached = {}
        diffStore.selectFile(null)
      }
    },
  },
})
