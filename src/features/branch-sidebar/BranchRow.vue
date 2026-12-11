<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { ArrowDown, ArrowUp, Check, Cloud, Eye, EyeOff, GitBranch, MoreVertical } from '@lucide/vue'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import RemoteProviderIcon from '@/components/icons/RemoteProviderIcon.vue'
import { remoteProviderFor } from '@/lib/git/remoteProvider'
import { branchChipMenuItems } from '@/features/commit-graph/branchChipMenuItems'
import { highlightBranchName } from './branchNameHighlight'
import { branchColor, compactCount } from '@/lib/utils'
import type { Branch } from '@/types/git'
import { useRepositoryStore } from '@/stores/repository'
import { useSelectionStore } from '@/stores/selection'
import { useUiStore } from '@/stores/ui'
import { useBranchDragStore } from '@/stores/branchDrag'
import {
  readBranchDragPayload,
  setBranchDragPayload,
} from './useBranchDragDrop'

const props = defineProps<{ branch: Branch; depth?: number; query?: string }>()
const repo = useRepositoryStore()
const selection = useSelectionStore()
const ui = useUiStore()
const branchDrag = useBranchDragStore()
const { selectedBranchId, selectedShas } = storeToRefs(selection)

const dragEnabled = computed(
  () => !repo.branchSwitching && !repo.busyAction && !repo.inProgressOperation,
)
const isDragging = computed(() => branchDrag.draggingId === props.branch.id)
const isDropTarget = computed(() => branchDrag.dropTargetId === props.branch.id)
const canAcceptDrop = computed(
  () =>
    dragEnabled.value &&
    branchDrag.draggingId != null &&
    branchDrag.draggingId !== props.branch.id,
)

function findBranch(branchId: string): Branch | undefined {
  return repo.branches.find((branch) => branch.id === branchId)
}

function onDragStart(event: DragEvent): void {
  if (!dragEnabled.value || !event.dataTransfer) return
  setBranchDragPayload(event.dataTransfer, props.branch.id)
  branchDrag.startDrag(props.branch.id)
}

function onDragEnd(): void {
  branchDrag.clearDrag()
}

function onDragOver(event: DragEvent): void {
  if (!canAcceptDrop.value) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  branchDrag.setDropTarget(props.branch.id)
}

function onDragLeave(): void {
  if (branchDrag.dropTargetId === props.branch.id) {
    branchDrag.setDropTarget(null)
  }
}

function onClick(): void {
  if (isRemote.value) return
  selection.selectBranch(props.branch.id, props.branch.tipSha)
}

function onDrop(event: DragEvent): void {
  event.preventDefault()
  const sourceId = event.dataTransfer ? readBranchDragPayload(event.dataTransfer) : null
  branchDrag.clearDrag()
  if (!sourceId || sourceId === props.branch.id) return

  const source = findBranch(sourceId)
  if (!source) return

  branchDrag.pendingIntegrate = { source, target: props.branch, x: event.clientX, y: event.clientY }
}

const dotColor = computed(
  () => repo.branchColors.get(props.branch.id) ?? branchColor(props.branch.name),
)
const indent = computed(() => `${(props.depth ?? 0) * 14 + 24}px`)
const isRemote = computed(() => props.branch.kind === 'remote')
const remoteProvider = computed(() =>
  isRemote.value && props.branch.remote
    ? remoteProviderFor(repo.repository, props.branch.remote)
    : null,
)
const isSidebarSelected = computed(() => selectedBranchId.value === props.branch.id)
const displayName = computed(() => {
  if (isRemote.value || !props.depth) return props.branch.name
  return props.branch.name.split('/').slice(1).join('/')
})
const nameSegments = computed(() => highlightBranchName(displayName.value, props.query ?? ''))

const isHiddenFromGraph = computed(() =>
  ui.isBranchHidden(repo.repository?.path, props.branch.id),
)
const isSoloed = computed(() =>
  ui.isRefSoloed(repo.repository?.path, `branch:${props.branch.id}`),
)

function toggleHiddenFromGraph(): void {
  ui.toggleBranchHidden(repo.repository?.path, props.branch.id)
}

function toggleSolo(): void {
  ui.toggleSoloRef(repo.repository?.path, `branch:${props.branch.id}`)
}

const menu = computed(() =>
  branchChipMenuItems(repo, props.branch, {
    advanced: true,
    sync: true,
    history: true,
    hiddenFromGraph: isHiddenFromGraph.value,
    onToggleHidden: toggleHiddenFromGraph,
    soloed: isSoloed.value,
    onToggleSolo: toggleSolo,
    selectedCommitCount: selectedShas.value.length,
  }),
)
</script>

<template>
  <ContextMenu :items="menu">
    <div
      class="app-no-drag group/branch focus-ring relative flex h-7 items-center gap-2 rounded-md pe-1.5 text-[13px] transition-colors hover:bg-[var(--color-hover)] [-webkit-user-drag:element]"
      :class="[
        branch.isCurrent ? 'bg-[var(--color-accent-soft)]' : '',
        isHiddenFromGraph ? 'opacity-60' : '',
        isSidebarSelected && !branch.isCurrent ? 'bg-[var(--color-accent-soft)]/50 ring-1 ring-[var(--color-accent)] ring-inset' : '',
        isDragging ? 'opacity-40' : '',
        isDropTarget ? 'ring-2 ring-[var(--color-accent)] ring-inset' : '',
        dragEnabled ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
      ]"
      :aria-selected="isSidebarSelected"
      :style="{ paddingLeft: indent }"
      :draggable="dragEnabled"
      :data-branch-drop-id="branch.id"
      :title="dragEnabled ? $t('branches.row.dragHint') : undefined"
      @dragstart="onDragStart"
      @dragend="onDragEnd"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
      @click="onClick"
      @dblclick="isRemote ? repo.checkoutRemoteBranch(branch) : repo.checkoutBranch(branch.name)"
    >
      <button
        v-if="!branch.isCurrent"
        type="button"
        draggable="false"
        class="focus-ring absolute top-1/2 left-1 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded transition-opacity"
        :class="
          isHiddenFromGraph
            ? 'text-[var(--color-fg-muted)] opacity-100 hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]'
            : 'text-[var(--color-fg-subtle)] opacity-0 group-hover/branch:opacity-100 hover:text-[var(--color-fg)]'
        "
        :aria-label="isHiddenFromGraph ? $t('branches.row.show') : $t('branches.row.hide')"
        :title="isHiddenFromGraph ? $t('branches.row.show') : $t('branches.row.hide')"
        @click.stop="toggleHiddenFromGraph"
        @dblclick.stop
        @dragstart.stop.prevent
      >
        <EyeOff v-if="isHiddenFromGraph" :size="12" />
        <Eye v-else :size="12" />
      </button>
      <span
        v-else
        class="absolute top-1/2 left-1 flex h-5 w-5 -translate-y-1/2 items-center justify-center text-[var(--color-accent)]"
        aria-hidden="true"
      >
        <Check :size="13" />
      </span>

      <RemoteProviderIcon
        v-if="isRemote && remoteProvider"
        :provider="remoteProvider"
        :size="12"
        class="shrink-0 text-[var(--color-fg-subtle)]"
      />
      <Cloud v-else-if="isRemote" :size="12" class="shrink-0 text-[var(--color-fg-subtle)]" />
      <GitBranch v-else :size="12" class="shrink-0" :style="{ color: dotColor }" />
      <span
        class="flex-1 truncate"
        :class="branch.isCurrent ? 'font-semibold text-[var(--color-fg)]' : 'text-[var(--color-fg-muted)]'"
      >
        <template v-for="(segment, index) in nameSegments" :key="index">
          <mark v-if="segment.match" class="branch-search-match">{{ segment.text }}</mark>
          <template v-else>{{ segment.text }}</template>
        </template>
      </span>

      <span
        v-if="branch.ahead || branch.behind"
        class="flex shrink-0 items-center gap-1 font-mono text-[10px] text-[var(--color-fg-subtle)]"
      >
        <span v-if="branch.ahead" class="flex items-center"><ArrowUp :size="10" />{{ compactCount(branch.ahead) }}</span>
        <span v-if="branch.behind" class="flex items-center"><ArrowDown :size="10" />{{ compactCount(branch.behind) }}</span>
      </span>

      <DropdownMenu :items="menu" align="start" side="right">
        <button
          type="button"
          draggable="false"
          class="focus-ring flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--color-fg-subtle)] opacity-0 transition-opacity group-hover/branch:opacity-100 hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)] focus-visible:opacity-100 data-[state=open]:opacity-100"
          :aria-label="$t('branches.row.actions')"
          :title="$t('branches.row.actions')"
          @click.stop
          @dblclick.stop
          @dragstart.stop.prevent
        >
          <MoreVertical :size="14" />
        </button>
      </DropdownMenu>
    </div>
  </ContextMenu>
</template>

<style scoped>
.branch-search-match {
  border-radius: 2px;
  background-color: var(--color-accent-soft);
  color: var(--color-accent);
  padding: 0 1px;
}
</style>
