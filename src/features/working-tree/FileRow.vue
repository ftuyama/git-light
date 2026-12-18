<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Archive, ArchiveRestore, ExternalLink, FileCheck, FileX, GitMerge, Minus, Plus, RotateCcw } from '@lucide/vue'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import type { MenuItem } from '@/components/ui/menu'
import { cn } from '@/lib/utils'
import type { FileListView } from '@/lib/preferences'
import { STATUS_META } from './fileStatus'
import FileTypeIcon from './FileTypeIcon.vue'
import { useFileMenu } from './useFileMenu'
import type { WorkingTreeFile } from '@/types/git'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { useSelectionStore } from '@/stores/selection'

const props = withDefaults(
  defineProps<{
    file: WorkingTreeFile
    readonly?: boolean
    view?: FileListView
    /** Visible rows in display order, used for Shift-click range selection. */
    orderedFiles?: WorkingTreeFile[]
  }>(),
  { view: 'path' },
)
const repo = useRepositoryStore()
const diffStore = useRepoDiffStore()
const selection = useSelectionStore()
const { t } = useI18n()
const actions = useFileMenu(() => props.file)

const meta = computed(() => STATUS_META[props.file.status])
/** Row that owns the open diff (also drives scroll-into-view in the lists). */
const selected = computed(
  () => diffStore.selectedFilePath === props.file.path && diffStore.selectedFileStaged === props.file.staged,
)
const isSelected = computed(() =>
  props.readonly ? selected.value : diffStore.isFileSelected(props.file),
)
const batchActions = computed(() => {
  if (props.readonly || !isSelected.value) return null
  const files = diffStore.selectedFiles
  if (files.length < 2) return null
  return {
    count: files.length,
    stageable: files.filter((f) => !f.staged && f.status !== 'conflicted'),
    unstageable: files.filter((f) => f.staged),
    discardable: files.filter((f) => f.status !== 'conflicted'),
    stashable: files.filter((f) => f.status !== 'conflicted'),
  }
})
const hasDiffStats = computed(() => props.file.additions > 0 || props.file.deletions > 0)
const diffStatsTitle = computed(
  () => `+${props.file.additions} −${props.file.deletions}`,
)

const conflictCurrentLabel = computed(() => {
  const conflict = diffStore.conflict
  if (conflict?.path === props.file.path) {
    const raw = conflict.blocks[0]?.oursLabel
    if (raw && raw !== 'HEAD' && raw !== 'HEAD^{}') return raw
  }
  return repo.currentBranch?.name ?? repo.repository?.currentBranch ?? 'HEAD'
})

const conflictIncomingLabel = computed(() => {
  const conflict = diffStore.conflict
  if (conflict?.path === props.file.path) {
    const raw = conflict.blocks[0]?.theirsLabel
    if (raw) return raw
  }
  return repo.repository?.state?.operationSource ?? t('conflicts.merge.incoming')
})

const menu = computed<MenuItem[]>(() => {
  const historyItem = actions.historyItem.value
  const blameItem = actions.blameItem.value
  const openFileItem = actions.openFileItem.value

  if (props.readonly) {
    const items: MenuItem[] = [
      openFileItem,
      actions.revealItem.value,
      actions.copyPathItem.value,
      { label: t('workingTree.fileMenu.viewDiff'), icon: ExternalLink, onSelect: () => diffStore.selectFile(props.file.path, { staged: props.file.staged }) },
      historyItem,
      blameItem,
    ]
    if (selection.selectedSha) {
      items.push({
        label: t('workingTree.fileMenu.restoreVersion'),
        icon: RotateCcw,
        danger: true,
        onSelect: () =>
          void repo.runAction({
            kind: 'restore-file',
            target: props.file.path,
            meta: { sha: selection.selectedSha },
          }),
      })
    }
    if (selection.selectedStash && !selection.selectedSha) {
      items.push({
        label: t('workingTree.fileMenu.applyStashedFile'),
        icon: ArchiveRestore,
        onSelect: () =>
          void repo.applyStashFile(selection.selectedStash!, props.file.path),
      })
    }
    return items
  }
  if (props.file.status === 'conflicted') {
    return [
      {
        label: t('workingTree.fileMenu.openInMergeTool'),
        icon: GitMerge,
        onSelect: () => void repo.runAction({ kind: 'open-merge-tool', target: props.file.path }),
      },
      {
        label: t('workingTree.fileMenu.useOurs', { branch: conflictCurrentLabel.value }),
        icon: GitMerge,
        onSelect: () => void repo.resolveConflictOurs(props.file.path),
      },
      {
        label: t('workingTree.fileMenu.useTheirs', { branch: conflictIncomingLabel.value }),
        icon: GitMerge,
        onSelect: () => void repo.resolveConflictTheirs(props.file.path),
      },
      {
        label: t('workingTree.fileMenu.markResolved'),
        icon: FileCheck,
        onSelect: () => void repo.markConflictResolved(props.file.path),
      },
      { separator: true },
      actions.ignoreItem.value,
      historyItem,
      blameItem,
      { separator: true },
      actions.openInExternalEditorItem.value,
      actions.openInDefaultProgramItem.value,
      actions.revealItem.value,
      actions.copyPathItem.value,
      { separator: true },
      actions.createPatchItem.value,
      actions.editFileItem.value,
      { separator: true },
      actions.deleteFileItem.value,
    ]
  }
  const batch = batchActions.value
  if (batch) {
    const items: MenuItem[] = []
    if (batch.stageable.length) {
      items.push({
        label: t('workingTree.actions.stageSelected', { count: batch.stageable.length }),
        icon: Plus,
        onSelect: () => void repo.stageSelectedFiles(),
      })
    }
    if (batch.unstageable.length) {
      items.push({
        label: t('workingTree.actions.unstageSelected', { count: batch.unstageable.length }),
        icon: Minus,
        onSelect: () => void repo.unstageSelectedFiles(),
      })
    }
    if (batch.discardable.length) {
      items.push({
        label: t('workingTree.actions.discardSelected', { count: batch.discardable.length }),
        icon: FileX,
        danger: true,
        onSelect: () => void repo.discardSelectedFiles(),
      })
    }
    if (batch.stashable.length) {
      items.push({
        label: t('workingTree.actions.stashSelected', { count: batch.stashable.length }),
        icon: Archive,
        onSelect: () => void repo.stashSelectedFiles(),
      })
    }
    items.push({ separator: true })
    items.push(
      actions.revealItem.value,
      actions.copyPathItem.value,
      {
        label: t('workingTree.fileMenu.viewDiff'),
        icon: ExternalLink,
        onSelect: () => diffStore.selectFile(props.file.path, { staged: props.file.staged }),
      },
      historyItem,
    )
    return items
  }
  return [
    {
      label: t(props.file.staged ? 'workingTree.fileMenu.unstage' : 'workingTree.fileMenu.stage'),
      icon: props.file.staged ? Minus : Plus,
      onSelect: () => repo.toggleStaged(props.file.id),
    },
    {
      label: t('workingTree.fileMenu.discard'),
      icon: FileX,
      danger: true,
      onSelect: () => void repo.runAction({ kind: 'discard-file', target: props.file.path }),
    },
    { separator: true },
    actions.ignoreItem.value,
    {
      label: t('workingTree.fileMenu.stashFile'),
      icon: Archive,
      onSelect: stashFile,
    },
    { separator: true },
    historyItem,
    blameItem,
    { separator: true },
    openFileItem,
    actions.revealItem.value,
    actions.copyPathItem.value,
    {
      label: t('workingTree.fileMenu.viewDiff'),
      icon: ExternalLink,
      onSelect: () => diffStore.selectFile(props.file.path, { staged: props.file.staged }),
    },
    { separator: true },
    actions.createPatchItem.value,
    actions.deleteFileItem.value,
  ]
})

/** Warm the conflict payload while the pointer travels to the row. */
function onRowPointerEnter(): void {
  if (props.readonly || props.file.status !== 'conflicted') return
  void diffStore.prefetchConflict(props.file.path)
}

/** Focus the row so arrow keys can walk the list without leaving it. */
function onRowClick(event: MouseEvent): void {
  if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
  if (!props.readonly && (event.metaKey || event.ctrlKey)) {
    diffStore.toggleFileSelection(props.file.path, props.file.staged)
    return
  }
  if (!props.readonly && event.shiftKey && props.orderedFiles) {
    diffStore.selectFileRange(props.file.path, props.file.staged, props.orderedFiles)
    return
  }
  diffStore.selectFile(props.file.path, { staged: props.file.staged })
}

/** Right-clicking outside the current selection selects the row before its menu opens. */
function onRowContextMenu(): void {
  if (props.readonly || isSelected.value) return
  // Selecting a conflicted row replaces the layout with the conflict workspace,
  // which would unmount this menu before the user can pick an action.
  if (props.file.status === 'conflicted') return
  diffStore.selectFile(props.file.path, { staged: props.file.staged })
}

function stashFile(): void {
  void repo.runAction({ kind: 'stash-file', target: props.file.path })
}
</script>

<template>
  <ContextMenu :items="menu">
    <div
      class="group/file relative flex h-7 cursor-pointer items-center gap-2 px-2 transition-colors outline-none hover:bg-[var(--color-hover)]"
      :class="cn(isSelected ? 'rounded-none bg-[var(--color-accent-soft)]' : 'rounded-md')"
      tabindex="-1"
      :data-file-row-id="file.id"
      :data-file-selected="selected ? 'true' : undefined"
      @pointerenter="onRowPointerEnter"
      @click="onRowClick"
      @contextmenu="onRowContextMenu"
    >
      <span
        class="flex size-4 shrink-0 items-center justify-center"
        :style="{ color: meta.color }"
        :title="meta.label"
      >
        <component
          v-if="meta.icon"
          :is="meta.icon"
          :size="meta.iconSize ?? 10"
          :stroke-width="2.5"
        />
        <template v-else>{{ meta.letter }}</template>
      </span>
      <FileTypeIcon :path="file.path" />
      <span
        v-if="view === 'path'"
        class="min-w-0 flex-1 truncate text-[13px] text-[var(--color-fg)]"
      >
        {{ file.path }}
      </span>
      <template v-else>
        <span class="truncate text-[13px] text-[var(--color-fg)]">{{ file.fileName }}</span>
        <span class="min-w-0 flex-1 truncate text-[11px] text-[var(--color-fg-subtle)]">
          {{ file.directory }}
        </span>
      </template>
      <span
        v-if="hasDiffStats"
        class="shrink-0 font-mono text-[11px] leading-none"
        :title="diffStatsTitle"
      >
        <span v-if="file.additions > 0" class="text-[var(--color-success)]"
          >+{{ file.additions }}</span
        ><span v-if="file.additions > 0 && file.deletions > 0" class="text-[var(--color-fg-subtle)]">
          {{ ' ' }}</span
        ><span v-if="file.deletions > 0" class="text-[var(--color-danger)]"
          >−{{ file.deletions }}</span
        >
      </span>
      <button
        v-if="!readonly && file.status !== 'conflicted'"
        type="button"
        class="focus-ring absolute end-1 top-1/2 z-10 shrink-0 -translate-y-1/2 rounded px-1.5 py-0.5 text-[11px] font-medium opacity-0 transition-opacity group-hover/file:opacity-100 focus-visible:opacity-100"
        :class="
          file.staged
            ? 'bg-[var(--color-hover)] text-[var(--color-fg-muted)] hover:bg-[var(--color-active)]'
            : 'bg-[var(--color-success)] text-[var(--color-app)] hover:bg-[var(--color-success)]/90'
        "
        :title="file.staged ? $t('workingTree.fileMenu.unstageFile') : $t('workingTree.fileMenu.stageFile')"
        :aria-label="file.staged ? $t('workingTree.fileMenu.unstageFile') : $t('workingTree.fileMenu.stageFile')"
        @click.stop="repo.toggleStaged(file.id)"
      >
        {{ file.staged ? $t('workingTree.actions.unstage') : $t('workingTree.actions.stage') }}
      </button>
    </div>
  </ContextMenu>
</template>
