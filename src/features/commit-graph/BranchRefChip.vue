<script setup lang="ts">
import { computed, onUnmounted } from 'vue'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import RefChip from './RefChip.vue'
import { branchChipMenuItems } from './branchChipMenuItems'
import { branchFromRef } from '@/features/branch-sidebar/branchRefUtils'
import type { Ref } from '@/types/git'
import { useRepositoryStore } from '@/stores/repository'
import { useSelectionStore } from '@/stores/selection'
import { useBranchDragStore, readBranchDragPayload } from '@/stores/branchDrag'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{
  refData: Ref
  color: string
  /** Commit SHA of the row the chip sits on (the branch tip for tip chips). */
  commitSha?: string
  hasLocal?: boolean
  hasRemote?: boolean
  /** Remote behind the remote icon when the chip merges local and remote refs. */
  remoteName?: string
  muted?: boolean
}>()

const repo = useRepositoryStore()
const selection = useSelectionStore()
const ui = useUiStore()
const branchDrag = useBranchDragStore()

const isBranchRef = computed(
  () => props.refData.type === 'localBranch' || props.refData.type === 'remoteBranch',
)

const branch = computed(() =>
  isBranchRef.value ? branchFromRef(props.refData, repo.branches) : undefined,
)

const dragEnabled = computed(
  () => Boolean(branch.value) && !repo.branchSwitching && !repo.busyAction && !repo.inProgressOperation,
)
const isDropTarget = computed(() => {
  const id = branch.value?.id
  return id != null && branchDrag.draggingId != null && branchDrag.draggingId !== id
})

const menu = computed(() => {
  const target = branch.value
  if (!target) return null
  return branchChipMenuItems(repo, target, {
    commitSha: props.commitSha,
    advanced: ui.isAdvanced,
    hiddenFromGraph: ui.isBranchHidden(repo.repository?.path, target.id),
    onToggleHidden: () => ui.toggleBranchHidden(repo.repository?.path, target.id),
    soloed: ui.isRefSoloed(repo.repository?.path, `branch:${target.id}`),
    onToggleSolo: () => ui.toggleSoloRef(repo.repository?.path, `branch:${target.id}`),
    selectedCommitCount: selection.selectedShas.length,
  })
})

/**
 * Pointer-driven drag. HTML5 drag-and-drop does not start reliably inside the
 * Tauri WKWebView, so a chip drag is tracked with pointer events and resolved
 * against `data-branch-drop-id` targets (other chips and sidebar rows).
 */
const pointerDrag = {
  branchId: null as string | null,
  startX: 0,
  startY: 0,
  active: false,
}

function dropTargetIdAt(x: number, y: number): string | null {
  const element = document.elementFromPoint(x, y)
  const target = element instanceof Element
    ? element.closest<HTMLElement>('[data-branch-drop-id]')
    : null
  return target?.dataset.branchDropId ?? null
}

function suppressNextClick(): void {
  const stop = (event: MouseEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    window.removeEventListener('click', stop, true)
  }
  window.addEventListener('click', stop, true)
  window.setTimeout(() => window.removeEventListener('click', stop, true), 400)
}

function onPointerDown(event: PointerEvent): void {
  if (!dragEnabled.value || !branch.value || event.button !== 0) return
  if (event.pointerType === 'touch' || event.pointerType === 'pen') return
  pointerDrag.branchId = branch.value.id
  pointerDrag.startX = event.clientX
  pointerDrag.startY = event.clientY
  pointerDrag.active = false
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerCancel)
}

function onPointerMove(event: PointerEvent): void {
  const branchId = pointerDrag.branchId
  if (!branchId) return
  if (!pointerDrag.active) {
    if (Math.hypot(event.clientX - pointerDrag.startX, event.clientY - pointerDrag.startY) < 5) {
      return
    }
    pointerDrag.active = true
    branchDrag.startDrag(branchId)
    document.body.style.cursor = 'grabbing'
  }
  event.preventDefault()
  const targetId = dropTargetIdAt(event.clientX, event.clientY)
  branchDrag.setDropTarget(targetId && targetId !== branchId ? targetId : null)
}

function finishPointerDrag(event: PointerEvent, cancelled: boolean): void {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerCancel)
  const sourceId = pointerDrag.branchId
  const wasActive = pointerDrag.active
  pointerDrag.branchId = null
  pointerDrag.active = false
  document.body.style.cursor = ''
  if (!wasActive || !sourceId) return

  const targetId = cancelled ? null : dropTargetIdAt(event.clientX, event.clientY)
  branchDrag.clearDrag()
  suppressNextClick()
  if (!targetId || targetId === sourceId) return

  const source = repo.branches.find((entry) => entry.id === sourceId)
  const target = repo.branches.find((entry) => entry.id === targetId)
  if (!source || !target) return
  branchDrag.pendingIntegrate = { source, target, x: event.clientX, y: event.clientY }
}

function onPointerUp(event: PointerEvent): void {
  finishPointerDrag(event, false)
}

function onPointerCancel(event: PointerEvent): void {
  finishPointerDrag(event, true)
}

function onDragOver(event: DragEvent): void {
  if (!isDropTarget.value) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  branchDrag.setDropTarget(branch.value!.id)
}

function onDragLeave(): void {
  if (branch.value && branchDrag.dropTargetId === branch.value.id) {
    branchDrag.setDropTarget(null)
  }
}

/** Drops coming from the left sidebar still use native drag and drop. */
function onDrop(event: DragEvent): void {
  event.preventDefault()
  const sourceId = event.dataTransfer ? readBranchDragPayload(event.dataTransfer) : null
  branchDrag.clearDrag()
  const target = branch.value
  if (!sourceId || !target || sourceId === target.id) return
  const source = repo.branches.find((entry) => entry.id === sourceId)
  if (!source) return
  branchDrag.pendingIntegrate = { source, target, x: event.clientX, y: event.clientY }
}

onUnmounted(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerCancel)
})
</script>

<template>
  <ContextMenu v-if="menu" :items="menu">
    <div
      class="w-fit min-w-0 max-w-full"
      :class="[
        isDropTarget ? 'rounded-md ring-2 ring-[var(--color-accent)]' : '',
        dragEnabled ? 'cursor-grab active:cursor-grabbing' : '',
      ]"
      :data-branch-drop-id="branch?.id"
      :title="dragEnabled ? $t('branches.row.dragHint') : undefined"
      @contextmenu.stop
      @pointerdown="onPointerDown"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <RefChip
        :ref-data="refData"
        :color="color"
        :has-local="hasLocal"
        :has-remote="hasRemote"
        :remote-name="remoteName"
        :muted="muted"
      />
    </div>
  </ContextMenu>
  <RefChip
    v-else
    :ref-data="refData"
    :color="color"
    :has-local="hasLocal"
    :has-remote="hasRemote"
    :remote-name="remoteName"
    :muted="muted"
  />
</template>
