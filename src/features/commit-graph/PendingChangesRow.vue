<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { TriangleAlert } from '@lucide/vue'
import { storeToRefs } from 'pinia'
import BranchNameChipInput from './BranchNameChipInput.vue'
import { useBranchInputFocus } from './composables/useBranchInputFocus'
import { ROW_LEFT_PADDING } from './composables/useCommitGraphColumns'
import type { CommitColumnWidthKey } from '@/lib/preferences'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { PENDING_BRANCH_ROW, useSelectionStore } from '@/stores/selection'
import { useUiStore } from '@/stores/ui'
import {
  groupFileStatuses,
  STATUS_META,
  type FileStatusGroup,
} from '@/features/working-tree/fileStatus'

const props = defineProps<{
  graphWidth: number
  nodeX: number
  nodeSize: number
  rowHeight: number
  selected: boolean
  fillColumn: CommitColumnWidthKey
}>()

const repo = useRepositoryStore()
const diffStore = useRepoDiffStore()
const selection = useSelectionStore()
const { t } = useI18n()
const ui = useUiStore()
const { columnWidths } = storeToRefs(ui)
const { branchCreation } = storeToRefs(selection)
const { commitMessage } = storeToRefs(repo)

const MESSAGE_PLACEHOLDER = '// WIP'

const conflictMessage = computed(() => {
  const count = repo.conflictedFiles.length
  if (!count) return ''
  const state = repo.repository?.state
  const target = repo.currentBranch?.name ?? repo.repository?.currentBranch ?? 'HEAD'
  const key = state?.merging
    ? 'graph.conflictBanner.merge'
    : state?.rebasing
      ? 'graph.conflictBanner.rebase'
      : state?.cherryPicking
        ? 'graph.conflictBanner.cherryPick'
        : state?.reverting
          ? 'graph.conflictBanner.revert'
          : 'graph.conflictBanner.pending'
  return t(key, { count, target })
})

function openFirstConflict(): void {
  const first = repo.conflictedFiles[0]
  if (first) diffStore.selectFile(first.path, { staged: first.staged })
}

const changedCount = computed(() => repo.workingTree.length)

const messageWidth = computed(() => {
  const len = commitMessage.value.length || MESSAGE_PLACEHOLDER.length
  return `${len + 1}ch`
})

const statusBreakdown = computed<FileStatusGroup[]>(() => {
  const groups = groupFileStatuses(repo.workingTree)
  if (!groups.length && changedCount.value) {
    groups.push({ status: 'modified', count: changedCount.value })
  }
  return groups
})

const isCreatingBranch = computed(
  () => branchCreation.value?.display === PENDING_BRANCH_ROW,
)

const branchInputRef = useTemplateRef('branchInputRef')

useBranchInputFocus(isCreatingBranch, branchInputRef)

// Use the rendered layout (with stash lanes inserted) so the chip and
// connector keep the same color as the node/edges drawn by the overlay.
const headNode = computed(
  () => repo.graphDisplayLayout.layout.nodes[repo.graphView.headIndex] ?? null,
)
const chipColor = computed(() => headNode.value?.color ?? 'var(--color-fg-muted)')

const REFS_RIGHT_PADDING = 8

const connectorStyle = computed((): Record<string, string> | null => {
  if (!headNode.value) return null
  const toNode =
    REFS_RIGHT_PADDING + props.nodeX - props.nodeSize / 2 - ROW_LEFT_PADDING
  const width = Math.max(
    0,
    Math.min(toNode, props.graphWidth + REFS_RIGHT_PADDING - ROW_LEFT_PADDING),
  )
  return {
    backgroundColor: headNode.value.color,
    width: `${width}px`,
  }
})

/**
 * Band from the dashed WIP node to the message column, matching the commit
 * rows. It starts at the node's left edge so it passes fully behind the
 * avatar; the node overlay renders above it.
 */
const nodeToBarConnectorStyle = computed((): Record<string, string> | null => {
  if (!headNode.value) return null
  const leftEdge = props.nodeX - props.nodeSize / 2
  const width = Math.max(0, props.graphWidth - leftEdge)
  return {
    backgroundColor: headNode.value.color,
    left: `${leftEdge}px`,
    width: `${width}px`,
  }
})

function onBranchNameSubmit(name: string): void {
  void repo.submitBranchCreation(name)
}

function onBranchNameCancel(): void {
  selection.cancelBranchCreation()
}
</script>

<template>
  <div
    class="relative flex h-full items-center pe-3 ps-3 text-[13px]"
    :class="selected ? 'text-[var(--color-fg)]' : 'text-[var(--color-fg)]/90'"
  >
    <div
      class="group/refs relative z-20 flex min-w-0 items-center gap-1 px-2"
      :style="{ width: `${columnWidths.refs}px` }"
    >
      <div v-if="isCreatingBranch" class="relative min-w-0 flex-1">
        <BranchNameChipInput
          ref="branchInputRef"
          class="min-w-0 overflow-hidden"
          :color="chipColor"
          @submit="onBranchNameSubmit"
          @cancel="onBranchNameCancel"
        />
        <div
          v-if="connectorStyle"
          class="pointer-events-none absolute top-1/2 z-10 h-[2px] -translate-y-1/2 opacity-90"
          :style="{ left: '100%', ...connectorStyle }"
        />
      </div>
    </div>

    <div
      class="relative z-0 flex shrink-0 items-center"
      :style="{ width: `${graphWidth}px`, height: `${rowHeight}px` }"
      aria-hidden="true"
    >
      <div
        v-if="nodeToBarConnectorStyle"
        class="pointer-events-none absolute top-1.5 bottom-1.5"
        :class="selected ? 'opacity-30' : 'opacity-8'"
        :style="nodeToBarConnectorStyle"
      />
    </div>

    <div
      class="relative flex h-full items-center gap-2"
      :class="[
        fillColumn === 'commit' ? 'min-w-0 flex-auto' : 'shrink-0',
        conflictMessage ? 'px-0' : 'px-2',
      ]"
      :style="{ width: `${columnWidths.commit}px` }"
    >
      <div
        class="absolute top-1.5 bottom-1.5 left-0 z-10 w-[3px] rounded-full"
        :style="{ backgroundColor: chipColor }"
      />
      <button
        v-if="conflictMessage"
        type="button"
        class="focus-ring flex h-full w-full min-w-0 items-center gap-2 bg-[var(--color-warning)]/12 px-3 text-start text-[13px] text-[var(--color-fg)] transition-colors hover:bg-[var(--color-warning)]/16"
        :title="conflictMessage"
        @click.stop="openFirstConflict"
      >
        <TriangleAlert :size="14" class="shrink-0 text-[var(--color-warning)]" />
        <span class="truncate">{{ conflictMessage }}</span>
      </button>
      <template v-else>
        <input
          v-model="commitMessage"
          type="text"
          :placeholder="MESSAGE_PLACEHOLDER"
          spellcheck="false"
          :aria-label="$t('graph.pendingRow.messagePlaceholder')"
          :style="{ width: messageWidth }"
          class="w-auto min-w-[4ch] max-w-full shrink truncate bg-transparent font-mono text-[13px] text-[var(--color-fg-muted)] placeholder:text-[var(--color-fg-subtle)]/60 focus:outline-none"
        />
        <span class="flex shrink-0 items-center gap-2 text-[11px] text-[var(--color-fg-subtle)]">
          <span
            v-for="group in statusBreakdown"
            :key="group.status"
            class="flex items-center gap-1"
            :title="$t(`graph.pendingRow.status.${group.status}`)"
          >
            <component
              :is="STATUS_META[group.status].icon"
              v-if="STATUS_META[group.status].icon"
              :size="STATUS_META[group.status].iconSize ?? 12"
              :style="{ color: STATUS_META[group.status].color }"
            />
            <span v-else class="font-mono" :style="{ color: STATUS_META[group.status].color }">
              {{ STATUS_META[group.status].letter }}
            </span>
            <span>{{ group.count }}</span>
          </span>
        </span>
      </template>
    </div>
  </div>
</template>
