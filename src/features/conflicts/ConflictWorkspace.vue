<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Splitpanes, Pane, type SplitpanesResizedPayload } from 'splitpanes'
import {
  Check,
  ChevronDown,
  FileCode2,
  GitCompareArrows,
  GitMerge,
  Loader2,
  MoreHorizontal,
  RotateCcw,
  Save,
  SkipForward,
  TriangleAlert,
  X,
} from '@lucide/vue'
import Button from '@/components/ui/Button.vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import type { MenuItem } from '@/components/ui/menu'
import ConflictSidePane from './ConflictSidePane.vue'
import ConflictOutputEditor from './ConflictOutputEditor.vue'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { useConflictEditorStore } from '@/stores/conflictEditor'
import { usePromptStore } from '@/stores/prompt'
import type { ConflictSide } from '@/lib/conflicts/model'
import { guessLanguage } from '@shared/diff/guessLanguage'

const { t } = useI18n()
const repo = useRepositoryStore()
const diffStore = useRepoDiffStore()
const editor = useConflictEditorStore()
const prompt = usePromptStore()

const oursPane = ref<InstanceType<typeof ConflictSidePane> | null>(null)
const theirsPane = ref<InstanceType<typeof ConflictSidePane> | null>(null)
const outputRef = ref<InstanceType<typeof ConflictOutputEditor> | null>(null)
const topSize = ref(58)
const sideSplit = ref(50)
const showBase = ref(false)

const path = computed(() => diffStore.selectedFilePath)
const session = computed(() => editor.current)
const sessionReady = computed(
  () =>
    Boolean(session.value) &&
    session.value!.path === path.value &&
    !diffStore.conflictLoading,
)
const loading = computed(
  () => diffStore.conflictLoading || (!sessionReady.value && !loadFailed.value),
)
const loadFailed = computed(
  () => !diffStore.conflictLoading && !sessionReady.value && diffStore.conflict === null,
)

const conflictFiles = computed(() => repo.conflictedFiles)
const currentFileIndex = computed(() =>
  conflictFiles.value.findIndex((file) => file.path === path.value),
)

const operationKind = computed<'merge' | 'rebase' | 'cherry-pick' | 'revert' | 'bisect' | null>(
  () => {
    const state = repo.repository?.state
    if (!state) return null
    if (state.merging) return 'merge'
    if (state.rebasing) return 'rebase'
    if (state.cherryPicking) return 'cherry-pick'
    if (state.reverting) return 'revert'
    if (state.bisecting) return 'bisect'
    return null
  },
)

const continueLabel = computed(() => {
  if (operationKind.value === 'rebase') return t('shell.operation.continueRebase')
  if (operationKind.value === 'cherry-pick') return t('shell.operation.continueCherryPick')
  return t('conflicts.merge.continue')
})

const targetBranch = computed(
  () => repo.currentBranch?.name ?? repo.repository?.currentBranch ?? 'HEAD',
)
const operationSource = computed(() => repo.repository?.state?.operationSource ?? null)

const operationSummary = computed(() => {
  const target = targetBranch.value
  const from = operationSource.value
  switch (operationKind.value) {
    case 'merge':
      return from
        ? t('conflicts.panel.mergingInto', { source: from, target })
        : t('conflicts.panel.mergingFallback', { target })
    case 'rebase':
      return from
        ? t('conflicts.panel.rebasingSource', { source: from })
        : t('conflicts.panel.rebasingFallback')
    case 'cherry-pick':
      return from
        ? t('conflicts.panel.cherryPickingOnto', { source: from, target })
        : t('conflicts.panel.cherryPickingFallback', { target })
    case 'revert':
      return from
        ? t('conflicts.panel.revertingOnto', { source: from, target })
        : t('conflicts.panel.revertingFallback', { target })
    case 'bisect':
      return t('conflicts.panel.bisectHint')
    default:
      return ''
  }
})

const node = computed(() => session.value?.result ?? null)
const firstBlock = computed(() => node.value?.blocks[0] ?? null)
const activeBase = computed(
  () => session.value?.result.blocks[session.value.activeBlock]?.base ?? null,
)
const language = computed(() => guessLanguage(path.value ?? ''))

function sideLabel(side: ConflictSide): string {
  if (side === 'ours') {
    const raw = firstBlock.value?.oursLabel
    if (!raw || raw === 'HEAD' || raw === 'HEAD^{}') {
      return targetBranch.value
    }
    return raw
  }
  const raw = firstBlock.value?.theirsLabel
  if (raw) return raw
  return operationSource.value ?? t('conflicts.merge.incoming')
}

const oursTitle = computed(() => `${t('conflicts.merge.current')} · ${sideLabel('ours')}`)
const theirsTitle = computed(() => `${t('conflicts.merge.incoming')} · ${sideLabel('theirs')}`)
const oursCommit = computed(() => node.value?.oursCommit ?? null)
const theirsCommit = computed(() => node.value?.theirsCommit ?? null)

const hasUnsaved = computed(
  () =>
    Boolean(session.value?.draft.dirty) ||
    Object.values(editor.cached).some((entry) => entry.draft.dirty),
)

const canContinue = computed(() => conflictFiles.value.length === 0)
const busy = computed(() => Boolean(repo.busyAction) || editor.saving)

const saveDisabled = computed(() => !sessionReady.value || editor.saving)

const moreItems = computed<MenuItem[]>(() => {
  const items: MenuItem[] = []
  if (session.value) {
    items.push(
      {
        label: t('conflicts.merge.showBase'),
        icon: GitCompareArrows,
        checked: showBase.value,
        disabled: !activeBase.value,
        onSelect: () => {
          showBase.value = !showBase.value
        },
      },
      { separator: true },
      {
        label: t('conflicts.merge.takeCurrentFile'),
        icon: GitMerge,
        onSelect: () => void takeWholeFile('ours'),
      },
      {
        label: t('conflicts.merge.takeIncomingFile'),
        icon: GitMerge,
        onSelect: () => void takeWholeFile('theirs'),
      },
    )
  }
  if (operationKind.value === 'rebase') {
    items.push({ separator: true }, {
      label: t('conflicts.merge.skipRebase'),
      icon: SkipForward,
      onSelect: () => void repo.skipRebaseOperation(),
    })
  }
  if (items.length) items.push({ separator: true })
  items.push({
    label: t('conflicts.merge.abort'),
    icon: RotateCcw,
    danger: true,
    onSelect: () => void abortOperation(),
  })
  return items
})

const fileItems = computed<MenuItem[]>(() =>
  conflictFiles.value.map((file) => ({
    label: file.path,
    checked: file.path === path.value,
    onSelect: () => switchFile(file.path),
  })),
)

watch(
  () => [diffStore.selectedFilePath, diffStore.conflict, diffStore.conflictLoading] as const,
  ([selectedPath, conflict, isLoading]) => {
    if (!selectedPath || !conflict || isLoading) return
    if (conflict.path !== selectedPath) return
    editor.syncConflict(conflict)
  },
  { immediate: true },
)

watch(
  () => [sessionReady.value, session.value?.path, session.value?.activeBlock] as const,
  async ([ready]) => {
    if (!ready) return
    await nextTick()
    scrollToActive()
  },
  { immediate: true },
)

watch(
  () => [sessionReady.value, diffStore.conflictEditorFocusRequest] as const,
  async ([ready, request]) => {
    if (!ready || !request) return
    await nextTick()
    outputRef.value?.focus()
    scrollToActive()
    diffStore.conflictEditorFocusRequest = 0
  },
  { immediate: true },
)

function scrollToActive(): void {
  const current = session.value
  if (!current) return
  const index = current.activeBlock
  oursPane.value?.scrollToConflict(index)
  theirsPane.value?.scrollToConflict(index)
  outputRef.value?.scrollToBlock(index)
}

function syncSideScroll(side: ConflictSide, scrollTop: number): void {
  const other = side === 'ours' ? theirsPane.value : oursPane.value
  other?.setScrollTop(scrollTop)
}

function onTopResized(payload: SplitpanesResizedPayload): void {
  const size = payload.panes[0]?.size
  if (size != null) topSize.value = size
}

function onSideResized(payload: SplitpanesResizedPayload): void {
  const size = payload.panes[0]?.size
  if (size != null) sideSplit.value = size
}

function switchFile(nextPath: string): void {
  if (nextPath === path.value) return
  diffStore.selectFile(nextPath)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing) return
  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
    event.preventDefault()
    void save()
    return
  }
  if (
    event.key === 'Escape' &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.shiftKey
  ) {
    // Let nested editors/overlays consume Escape first.
    if (event.defaultPrevented || prompt.open) return
    if (document.querySelector('[role="dialog"], [role="menu"]')) return
    event.preventDefault()
    void close()
    return
  }
  if (event.altKey && !event.metaKey && !event.ctrlKey) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      editor.stepBlock(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      editor.stepBlock(-1)
    }
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

async function save(): Promise<void> {
  if (saveDisabled.value) return
  if (editor.unresolved > 0) {
    const choice = await prompt.confirmChoice({
      title: t('conflicts.merge.unresolvedPrompt'),
      message: t('conflicts.merge.unresolvedPrompt'),
      yesLabel: t('conflicts.merge.saveOutput'),
      noLabel: t('conflicts.merge.createConflictChunks'),
      cancelLabel: t('common.actions.cancel'),
      alternateDanger: true,
    })
    if (choice === 'yes') await editor.save()
    else if (choice === 'no') editor.createConflictChunks()
    return
  }
  await editor.save()
}

async function close(): Promise<void> {
  if (hasUnsaved.value) {
    const ok = await prompt.confirm({
      title: t('conflicts.merge.discardTitle'),
      message: t('conflicts.merge.discardMessage', { path: path.value ?? '' }),
      confirmLabel: t('conflicts.merge.discardConfirm'),
      danger: true,
    })
    if (!ok) return
  }
  editor.discardAndReset()
  diffStore.selectFile(null)
}

async function takeWholeFile(side: ConflictSide): Promise<void> {
  if (session.value?.draft.dirty) {
    const ok = await prompt.confirm({
      title: t('conflicts.merge.discardTitle'),
      message: t('conflicts.merge.discardMessage', { path: path.value ?? '' }),
      confirmLabel: t('conflicts.merge.discardConfirm'),
      danger: true,
    })
    if (!ok) return
  }
  await editor.takeWholeFile(side)
}

async function abortOperation(): Promise<void> {
  if (hasUnsaved.value) {
    const ok = await prompt.confirm({
      title: t('conflicts.merge.discardTitle'),
      message: t('conflicts.merge.discardMessage', { path: path.value ?? '' }),
      confirmLabel: t('conflicts.merge.abort'),
      danger: true,
    })
    if (!ok) return
  }
  editor.discardAndReset()
  await repo.abortOperation()
  diffStore.selectFile(null)
}
</script>

<template>
  <section
    class="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--color-app)]"
    data-conflict-workspace
  >
    <header
      class="flex shrink-0 items-center gap-3 border-b border-[var(--color-border)] bg-[var(--color-panel)] px-3 py-2"
    >
      <TriangleAlert :size="15" class="shrink-0 text-[var(--color-warning)]" />
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-2">
          <FileCode2 :size="14" class="shrink-0 text-[var(--color-fg-subtle)]" />
          <span class="truncate text-[13px] font-semibold text-[var(--color-fg)]">
            {{ path }}
          </span>
          <span
            v-if="session"
            class="shrink-0 rounded bg-[var(--color-warning)]/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-warning)]"
          >
            {{ $t('common.count.conflicts', session.result.blocks.length) }}
          </span>
          <span
            v-if="hasUnsaved"
            class="shrink-0 rounded bg-[var(--color-accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-accent)]"
          >
            {{ $t('conflicts.merge.unsaved') }}
          </span>
          <DropdownMenu v-if="conflictFiles.length > 1" :items="fileItems" align="start">
            <button
              type="button"
              class="focus-ring flex h-6 shrink-0 items-center gap-1 rounded-md border border-[var(--color-border)] px-2 text-[11px] text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
              :title="$t('conflicts.merge.fileList')"
            >
              {{
                $t('conflicts.merge.fileOf', {
                  current: currentFileIndex + 1,
                  total: conflictFiles.length,
                })
              }}
              <ChevronDown :size="12" />
            </button>
          </DropdownMenu>
        </div>
        <p
          v-if="operationSummary"
          class="mt-0.5 truncate ps-[22px] text-[11px] text-[var(--color-fg-subtle)]"
        >
          {{ operationSummary }}
        </p>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <Button
          v-if="operationKind && operationKind !== 'bisect'"
          size="sm"
          variant="primary"
          :disabled="!canContinue || busy"
          :title="!canContinue ? $t('conflicts.panel.resolveToContinue') : undefined"
          @click="repo.continueOperation()"
        >
          <SkipForward :size="13" /> {{ continueLabel }}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          :busy="editor.saving"
          :disabled="saveDisabled"
          @click="save"
        >
          <Save v-if="!editor.saving" :size="13" /> {{ $t('conflicts.merge.save') }}
        </Button>
        <DropdownMenu :items="moreItems" align="end">
          <button
            type="button"
            class="focus-ring flex h-7 w-7 items-center justify-center rounded-md text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
            :aria-label="$t('conflicts.merge.actions')"
            :title="$t('conflicts.merge.actions')"
          >
            <MoreHorizontal :size="16" />
          </button>
        </DropdownMenu>
        <button
          type="button"
          class="focus-ring flex h-7 w-7 items-center justify-center rounded-md text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
          :aria-label="$t('conflicts.merge.close')"
          :title="$t('conflicts.merge.close')"
          @click="close"
        >
          <X :size="16" />
        </button>
      </div>
    </header>

    <div
      v-if="session?.externalChange"
      class="flex shrink-0 items-center gap-2 border-b border-[var(--color-warning)]/30 bg-[var(--color-warning)]/10 px-3 py-2 text-[11px] text-[var(--color-warning)]"
    >
      <TriangleAlert :size="13" class="shrink-0" />
      <span class="font-medium">{{ $t('conflicts.merge.externalTitle') }}</span>
      <span class="text-[var(--color-fg-muted)]">{{ $t('conflicts.merge.externalMessage') }}</span>
      <span class="flex-1" />
      <Button size="sm" variant="secondary" @click="editor.reloadExternal()">
        {{ $t('conflicts.merge.reload') }}
      </Button>
      <Button size="sm" variant="ghost" @click="editor.dismissExternal()">
        {{ $t('conflicts.merge.dismiss') }}
      </Button>
    </div>

    <div
      v-if="loading"
      class="flex flex-1 items-center justify-center text-xs text-[var(--color-fg-subtle)]"
    >
      <Loader2 :size="16" class="me-2 animate-spin" /> {{ $t('conflicts.loading') }}
    </div>

    <div
      v-else-if="!session"
      class="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-xs text-[var(--color-fg-subtle)]"
    >
      <TriangleAlert :size="18" class="text-[var(--color-warning)]" />
      {{ $t('conflicts.loadError') }}
    </div>

    <div
      v-else-if="session.result.binary"
      class="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center"
    >
      <TriangleAlert :size="24" class="text-[var(--color-warning)]" />
      <p class="max-w-md text-xs leading-5 text-[var(--color-fg-muted)]">
        {{ $t('conflicts.merge.binaryHint') }}
      </p>
      <div class="flex items-center gap-2">
        <Button size="sm" variant="secondary" :disabled="busy" @click="takeWholeFile('ours')">
          {{ $t('conflicts.useOurs') }}
        </Button>
        <Button size="sm" variant="secondary" :disabled="busy" @click="takeWholeFile('theirs')">
          {{ $t('conflicts.useTheirs') }}
        </Button>
      </div>
    </div>

    <template v-else>
    <div
      v-if="session.result.blocks.length && showBase && activeBase"
      class="max-h-32 shrink-0 overflow-auto border-b border-[var(--color-border)] bg-[var(--color-panel)] px-3 py-2"
    >
      <div class="mb-1 text-[10px] font-semibold tracking-wide text-[var(--color-fg-subtle)] uppercase">
        {{ $t('conflicts.base') }}
      </div>
      <pre class="font-mono text-[11px] leading-5 whitespace-pre text-[var(--color-fg-muted)]">{{ activeBase }}</pre>
    </div>

    <Splitpanes
      v-if="session.result.blocks.length"
      class="conflict-workspace-split min-h-0 flex-1"
      horizontal
      @resized="onTopResized"
    >
      <Pane :size="topSize" min-size="20">
        <Splitpanes class="h-full min-h-0" @resized="onSideResized">
          <Pane :size="sideSplit" min-size="20">
            <ConflictSidePane
              ref="oursPane"
              side="ours"
              :label="oursTitle"
              :commit="oursCommit"
              :rows="session.layout.rows"
              :draft="session.draft"
              :active-block="session.activeBlock"
              :language="language"
              @toggle-line="editor.toggleLine"
              @toggle-side="editor.toggleSide"
              @activate="editor.setActiveBlock"
              @sync-scroll="syncSideScroll"
            />
          </Pane>
          <Pane :size="100 - sideSplit" min-size="20">
            <ConflictSidePane
              ref="theirsPane"
              side="theirs"
              :label="theirsTitle"
              :commit="theirsCommit"
              :rows="session.layout.rows"
              :draft="session.draft"
              :active-block="session.activeBlock"
              :language="language"
              @toggle-line="editor.toggleLine"
              @toggle-side="editor.toggleSide"
              @activate="editor.setActiveBlock"
              @sync-scroll="syncSideScroll"
            />
          </Pane>
        </Splitpanes>
      </Pane>
      <Pane :size="100 - topSize" min-size="20">
        <ConflictOutputEditor
          ref="outputRef"
          :key="session.path"
          :path="session.path"
          :lines="session.draft.lines"
          :blocks="session.draft.blocks"
          :active-block="session.activeBlock"
          :language="language"
          :saving="editor.saving"
          @change="editor.onEditorChange"
          @activate="editor.setActiveBlock"
          @previous="editor.stepBlock(-1)"
          @next="editor.stepBlock(1)"
          @use-only="editor.useOnlySide"
          @use-both="editor.useBothSides"
          @clear="editor.clear"
        />
      </Pane>
    </Splitpanes>

    <div v-else class="flex min-h-0 flex-1 flex-col">
      <div
        class="flex shrink-0 items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-panel)] px-3 py-2 text-[11px] text-[var(--color-fg-muted)]"
      >
        <Check :size="13" class="text-[var(--color-success)]" />
        {{ $t('conflicts.merge.noMarkersHint') }}
      </div>
      <div class="flex min-h-0 flex-1">
        <ConflictOutputEditor
          ref="outputRef"
          :key="session.path"
          :path="session.path"
          :lines="session.draft.lines"
          :blocks="session.draft.blocks"
          :active-block="0"
          :language="language"
          :saving="editor.saving"
          @change="editor.onEditorChange"
        />
      </div>
    </div>
    </template>
  </section>
</template>
