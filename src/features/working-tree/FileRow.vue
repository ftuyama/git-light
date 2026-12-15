<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Archive, ArchiveRestore, Copy, ExternalLink, EyeOff, FileCode, FileDiff, FileX, FolderOpen, GitMerge, History, Minus, Plus, RotateCcw, Trash2, UserRound } from '@lucide/vue'
import { save } from '@tauri-apps/plugin-dialog'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import type { MenuItem } from '@/components/ui/menu'
import { cn } from '@/lib/utils'
import type { FileListView } from '@/lib/preferences'
import { STATUS_META } from './fileStatus'
import FileTypeIcon from './FileTypeIcon.vue'
import type { WorkingTreeFile } from '@/types/git'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { useSelectionStore } from '@/stores/selection'
import { useToastStore } from '@/stores/toast'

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
const toast = useToastStore()
const { t } = useI18n()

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

const menu = computed<MenuItem[]>(() => {
  const historyItem: MenuItem = {
    label: t('workingTree.fileMenu.viewHistory'),
    icon: History,
    onSelect: () => void diffStore.openFileHistory(props.file.path),
  }
  const blameItem: MenuItem = {
    label: t('workingTree.fileMenu.fileBlame'),
    icon: UserRound,
    onSelect: () => diffStore.openFileBlame(props.file.path, { staged: props.file.staged }),
  }
  const openFileItem: MenuItem = {
    label: t('workingTree.fileMenu.openFile'),
    icon: FileCode,
    onSelect: openFile,
  }

  if (props.readonly) {
    const items: MenuItem[] = [
      openFileItem,
      { label: t('workingTree.fileMenu.revealInFinder'), icon: FolderOpen, onSelect: reveal },
      { label: t('workingTree.fileMenu.copyPath'), icon: Copy, onSelect: copyPath },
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
        label: t('workingTree.fileMenu.useOurs'),
        icon: GitMerge,
        onSelect: () => void repo.resolveConflictOurs(props.file.path),
      },
      {
        label: t('workingTree.fileMenu.useTheirs'),
        icon: GitMerge,
        onSelect: () => void repo.resolveConflictTheirs(props.file.path),
      },
      {
        label: t('workingTree.fileMenu.markResolved'),
        onSelect: () => void repo.markConflictResolved(props.file.path),
      },
      { separator: true },
      openFileItem,
      { label: t('workingTree.fileMenu.revealInFinder'), icon: FolderOpen, onSelect: reveal },
      { label: t('workingTree.fileMenu.copyPath'), icon: Copy, onSelect: copyPath },
      {
        label: t('workingTree.fileMenu.resolveConflict'),
        icon: ExternalLink,
        onSelect: () => diffStore.selectFile(props.file.path, { staged: props.file.staged }),
      },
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
      { label: t('workingTree.fileMenu.revealInFinder'), icon: FolderOpen, onSelect: reveal },
      { label: t('workingTree.fileMenu.copyPath'), icon: Copy, onSelect: copyPath },
      {
        label: t('workingTree.fileMenu.viewDiff'),
        icon: ExternalLink,
        onSelect: () => diffStore.selectFile(props.file.path, { staged: props.file.staged }),
      },
      historyItem,
    )
    return items
  }
  const ignoreItems: MenuItem[] = [
    {
      label: t('workingTree.fileMenu.ignoreFile', { name: props.file.fileName }),
      onSelect: () => ignorePath('file'),
    },
  ]
  if (props.file.status !== 'untracked') {
    ignoreItems.push({
      label: t('workingTree.fileMenu.ignoreAndStopTracking'),
      onSelect: () => ignorePath('file', true),
    })
  }
  if (props.file.directory) {
    ignoreItems.push({
      label: t('workingTree.fileMenu.ignoreFolder', { folder: props.file.directory }),
      onSelect: () => ignorePath('folder'),
    })
  }
  if (extension.value) {
    ignoreItems.push({
      label: t('workingTree.fileMenu.ignoreExtension', { extension: `.${extension.value}` }),
      onSelect: () => ignorePath('extension'),
    })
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
    {
      label: t('workingTree.fileMenu.ignore'),
      icon: EyeOff,
      children: ignoreItems,
    },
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
    { label: t('workingTree.fileMenu.revealInFinder'), icon: FolderOpen, onSelect: reveal },
    { label: t('workingTree.fileMenu.copyPath'), icon: Copy, onSelect: copyPath },
    {
      label: t('workingTree.fileMenu.viewDiff'),
      icon: ExternalLink,
      onSelect: () => diffStore.selectFile(props.file.path, { staged: props.file.staged }),
    },
    { separator: true },
    {
      label: t('workingTree.fileMenu.createPatch'),
      icon: FileDiff,
      onSelect: createPatch,
    },
    {
      label: t('workingTree.fileMenu.deleteFile'),
      icon: Trash2,
      danger: true,
      onSelect: deleteFile,
    },
  ]
})

const extension = computed(() => {
  const dot = props.file.fileName.lastIndexOf('.')
  return dot > 0 ? props.file.fileName.slice(dot + 1) : ''
})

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
  diffStore.selectFile(props.file.path, { staged: props.file.staged })
}

function reveal(): void {
  if (!repo.repository) return
  void repo.runAction({
    kind: 'reveal-in-finder',
    target: `${repo.repository.path}/${props.file.path}`,
  })
}

function copyPath(): void {
  void navigator.clipboard?.writeText(props.file.path)
  toast.push(t('workingTree.fileMenu.pathCopied'), 'info')
}

function openFile(): void {
  void repo.runAction({ kind: 'open-file', target: props.file.path })
}

function ignorePath(scope: 'file' | 'folder' | 'extension', stopTracking = false): void {
  void repo.runAction({
    kind: 'ignore-file',
    target: props.file.path,
    meta: { scope, ...(stopTracking ? { stopTracking: true } : {}) },
  })
}

function stashFile(): void {
  void repo.runAction({ kind: 'stash-file', target: props.file.path })
}

async function createPatch(): Promise<void> {
  const destination = await save({
    defaultPath: `${props.file.fileName}.patch`,
    filters: [{ name: 'Patch', extensions: ['patch'] }],
  })
  if (!destination) return
  await repo.runAction({
    kind: 'create-patch',
    target: props.file.path,
    meta: { savePath: destination },
  })
}

function deleteFile(): void {
  void repo.runAction({ kind: 'delete-file', target: props.file.path })
}
</script>

<template>
  <ContextMenu :items="menu">
    <div
      class="group/file flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 transition-colors outline-none hover:bg-[var(--color-hover)]"
      :class="cn(isSelected && 'bg-[var(--color-accent-soft)]')"
      tabindex="-1"
      :data-file-row-id="file.id"
      :data-file-selected="selected ? 'true' : undefined"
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
        class="focus-ring ms-auto shrink-0 rounded p-1 opacity-0 transition-opacity group-hover/file:opacity-100"
        :class="cn(
          isSelected && 'opacity-100',
          file.staged
            ? 'text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)]'
            : 'text-[var(--color-success)] hover:bg-[var(--color-success)]/10',
        )"
        :title="file.staged ? $t('workingTree.fileMenu.unstageFile') : $t('workingTree.fileMenu.stageFile')"
        :aria-label="file.staged ? $t('workingTree.fileMenu.unstageFile') : $t('workingTree.fileMenu.stageFile')"
        @click.stop="repo.toggleStaged(file.id)"
      >
        <component :is="file.staged ? Minus : Plus" :size="13" />
      </button>
    </div>
  </ContextMenu>
</template>
