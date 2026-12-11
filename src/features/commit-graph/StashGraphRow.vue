<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArchiveRestore, ArrowDownToLine, EyeOff, Pencil, Trash2 } from '@lucide/vue'
import { storeToRefs } from 'pinia'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import type { MenuItem } from '@/components/ui/menu'
import { relativeTime } from '@/lib/format'
import type { Stash } from '@/types/git'
import type { CommitColumnWidthKey } from '@/lib/preferences'
import { useRepositoryStore } from '@/stores/repository'
import { useSelectionStore } from '@/stores/selection'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{
  stash: Stash
  color: string
  graphWidth: number
  nodeX: number
  nodeSize: number
  rowHeight: number
  selected: boolean
  fillColumn: CommitColumnWidthKey
}>()

const repo = useRepositoryStore()
const selection = useSelectionStore()
const ui = useUiStore()
const { t } = useI18n()
const { columnWidths } = storeToRefs(ui)

const stashRef = computed(() => `stash@{${props.stash.index}}`)
/** Short GitKraken-style label: `WIP on <branch>`. */
const shortMessage = computed(() =>
  props.stash.branch
    ? t('graph.stashRow.wipOn', { branch: props.stash.branch })
    : t('graph.stashRow.wip'),
)

/**
 * Stashes anchor above their base commit (`buildGraphRows`). When the base
 * is outside the loaded window — pagination, or a base orphaned by a later
 * amend/rebase — the row falls back to the top with no connector line.
 * Surface the base explicitly so a floating stash reads as explainable
 * instead of misplaced.
 */
const baseShort = computed(() =>
  props.stash.baseSha ? props.stash.baseSha.slice(0, 7) : null,
)
const isAnchored = computed(
  () =>
    props.stash.baseSha != null &&
    repo.graphView.commits.some((c) => c.sha === props.stash.baseSha),
)
const anchorHint = computed(() => {
  if (isAnchored.value) return null
  if (baseShort.value == null) return t('graph.stashRow.unknownBase')
  if (props.stash.baseSubject) {
    return t('graph.stashRow.hintWithSubject', {
      sha: baseShort.value,
      subject: props.stash.baseSubject,
    })
  }
  return t('graph.stashRow.hint', { sha: baseShort.value })
})
const anchorTitle = computed(() => {
  if (isAnchored.value) return null
  const base = baseShort.value ?? t('graph.stashRow.unknownBase')
  if (props.stash.baseSubject) {
    return t('graph.stashRow.titleWithSubject', {
      base,
      subject: props.stash.baseSubject,
    })
  }
  return t('graph.stashRow.title', { base })
})

/**
 * Band from the dotted stash box to the message bar, matching the commit rows.
 * It starts at the box's left edge so it passes fully behind the box, which the
 * graph overlay renders above the row.
 */
const nodeToBarConnectorStyle = computed((): Record<string, string> => {
  const leftEdge = props.nodeX - props.nodeSize / 2
  const width = Math.max(0, props.graphWidth - leftEdge)
  return {
    backgroundColor: props.color,
    left: `${leftEdge}px`,
    width: `${width}px`,
  }
})

const menu = computed<MenuItem[]>(() => [
  {
    label: t('graph.stashMenu.apply'),
    icon: ArrowDownToLine,
    onSelect: () => void repo.runAction({ kind: 'apply-stash', target: stashRef.value }),
  },
  {
    label: t('graph.stashMenu.pop'),
    icon: ArchiveRestore,
    onSelect: () => void repo.runAction({ kind: 'pop-stash', target: stashRef.value }),
  },
  {
    label: t('graph.stashMenu.delete'),
    icon: Trash2,
    danger: true,
    onSelect: () => void repo.runAction({ kind: 'drop-stash', target: stashRef.value }),
  },
  {
    label: t('graph.stashMenu.editMessage'),
    icon: Pencil,
    onSelect: () => void repo.renameStash(stashRef.value, props.stash.message),
  },
  { separator: true },
  {
    label: t('branches.stashes.hide'),
    icon: EyeOff,
    onSelect: () => {
      if (selection.selectedStash === props.stash.id) selection.selectStash(null)
      ui.toggleStashHidden(repo.repository?.path, props.stash.sha)
    },
  },
])
</script>

<template>
  <ContextMenu :items="menu">
    <div class="relative flex h-full items-center pe-3 ps-3 text-[13px]">
      <!-- Refs column stays empty: no branch/tag/stash badge. -->
      <div
        class="relative z-20 flex min-w-0 items-center gap-1 px-2"
        :style="{ width: `${columnWidths.refs}px` }"
        aria-hidden="true"
      />

      <!-- Graph column spacer; the dotted stash box is drawn in the graph overlay. -->
      <div
        class="relative z-0 flex shrink-0 items-center"
        :style="{ width: `${graphWidth}px`, height: `${rowHeight}px` }"
        aria-hidden="true"
      >
        <div
          class="pointer-events-none absolute top-1.5 bottom-1.5"
          :class="selected ? 'opacity-30' : 'opacity-8'"
          :style="nodeToBarConnectorStyle"
        />
      </div>

      <div
        class="relative flex h-full items-center gap-2 px-2"
        :class="fillColumn === 'commit' ? 'min-w-0 flex-auto' : 'shrink-0'"
        :style="{ width: `${columnWidths.commit}px` }"
      >
        <div
          class="absolute top-1.5 bottom-1.5 left-0 w-[3px] rounded-full"
          :style="{ backgroundColor: color }"
        />
        <span
          class="truncate"
          :class="
            selected
              ? 'font-medium text-[var(--color-fg)]'
              : 'text-[var(--color-fg)]/90'
          "
        >
          {{ shortMessage }}
        </span>
        <span
          v-if="anchorHint"
          class="shrink-0 truncate text-[11px] text-[var(--color-fg-subtle)]"
          :title="anchorTitle ?? undefined"
        >
          {{ anchorHint }}
        </span>
        <span
          v-if="stash.filesChanged > 0"
          class="shrink-0 text-[11px] text-[var(--color-fg-subtle)]"
        >
          {{ $t('common.count.files', { count: stash.filesChanged }, stash.filesChanged) }}
        </span>
      </div>

      <div
        v-if="ui.isColumnVisible('author')"
        class="relative flex items-center justify-end gap-2 px-2"
        :class="fillColumn === 'author' ? 'min-w-0 flex-auto' : 'shrink-0'"
        :style="{ width: `${columnWidths.author}px` }"
      />
      <span
        v-if="ui.isColumnVisible('sha')"
        class="relative truncate px-2 font-mono text-[11px] text-[var(--color-fg-subtle)]"
        :class="fillColumn === 'sha' ? 'min-w-0 flex-auto' : 'shrink-0'"
        :style="{ width: `${columnWidths.sha}px` }"
      >
        {{ stashRef }}
      </span>
      <span
        v-if="ui.isColumnVisible('when')"
        class="relative truncate px-2 text-end text-[11px] text-[var(--color-fg-subtle)]"
        :class="fillColumn === 'when' ? 'min-w-0 flex-auto' : 'shrink-0'"
        :style="{ width: `${columnWidths.when}px` }"
      >
        {{ relativeTime(stash.date) }}
      </span>
    </div>
  </ContextMenu>
</template>
