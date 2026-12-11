<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import type { CommitColumnWidthKey } from '@/lib/preferences'
import type { Worktree } from '@/types/git'
import { STATUS_META } from '@/features/working-tree/fileStatus'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{
  worktree: Worktree
  graphWidth: number
  nodeX: number
  nodeSize: number
  nodeColor: string
  rowHeight: number
  fillColumn: CommitColumnWidthKey
}>()

const { t } = useI18n()
const ui = useUiStore()
const { columnWidths } = storeToRefs(ui)

/**
 * Band from the dashed WIP node to the status text, matching the commit rows.
 * It starts at the node's left edge so it passes fully behind the dashed
 * circle, which the graph overlay renders above the row.
 */
const nodeToBarConnectorStyle = computed((): Record<string, string> => {
  const leftEdge = props.nodeX - props.nodeSize / 2
  const width = Math.max(0, props.graphWidth - leftEdge)
  return {
    backgroundColor: props.nodeColor,
    left: `${leftEdge}px`,
    width: `${width}px`,
  }
})
</script>

<template>
  <div class="relative flex h-full items-center pe-3 ps-3 text-[13px] text-[var(--color-fg)]/90">
    <div
      class="relative z-20 flex min-w-0 items-center gap-1 px-2"
      :style="{ width: `${columnWidths.refs}px` }"
    />

    <div
      class="relative z-0 flex shrink-0 items-center"
      :style="{ width: `${graphWidth}px`, height: `${rowHeight}px` }"
      aria-hidden="true"
    >
      <div
        class="pointer-events-none absolute top-1.5 bottom-1.5 opacity-8"
        :style="nodeToBarConnectorStyle"
      />
    </div>

    <div
      class="relative flex h-full min-w-0 items-center gap-2 px-2"
      :class="fillColumn === 'commit' ? 'min-w-0 flex-auto' : 'shrink-0'"
      :style="{ width: `${columnWidths.commit}px` }"
    >
      <div
        class="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full"
        :style="{ backgroundColor: nodeColor }"
      />
      <span class="shrink-0 font-mono text-[var(--color-fg-muted)]">
        // {{ t('graph.stashRow.wip') }}
      </span>
      <span
        class="shrink-0 font-mono text-[11px]"
        :style="{ color: STATUS_META.added.color }"
      >
        +{{ worktree.changes }}
      </span>
      <span
        class="truncate text-[11px] text-[var(--color-fg-subtle)] italic"
        :title="`${worktree.branch} · ${worktree.path}`"
      >
        {{ t('graph.pendingRow.worktreeOn', { branch: worktree.branch }) }}
      </span>
    </div>
  </div>
</template>
