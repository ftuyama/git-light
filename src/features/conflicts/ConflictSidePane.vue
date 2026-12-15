<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { Check, Copy } from '@lucide/vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import { highlightLine } from '@/lib/diff/highlight'
import { widestLine } from '@/lib/diff/widestLine'
import { translate } from '@/locales'
import { useToastStore } from '@/stores/toast'
import {
  isLineSelected,
  sideSelectionState,
  type ConflictDraft,
  type ConflictRow,
  type ConflictSide,
} from '@/lib/conflicts/model'

const props = defineProps<{
  side: ConflictSide
  label: string
  commit: string | null
  rows: ConflictRow[]
  draft: ConflictDraft
  activeBlock: number
  language: string
}>()

const toast = useToastStore()

const emit = defineEmits<{
  toggleLine: [blockIndex: number, side: ConflictSide, lineNumber: number]
  toggleSide: [side: ConflictSide]
  activate: [blockIndex: number]
  syncScroll: [side: ConflictSide, scrollTop: number]
}>()

const ROW_HEIGHT = 24
const scrollEl = ref<HTMLElement | null>(null)

const virtualizer = useVirtualizer(
  computed(() => ({
    count: props.rows.length,
    getScrollElement: () => scrollEl.value,
    estimateSize: () => ROW_HEIGHT,
    overscan: 20,
  })),
)
const virtualRows = computed(() =>
  virtualizer.value.getVirtualItems().flatMap((item) => {
    const row = props.rows[item.index]
    return row ? [{ key: row.key, row, index: item.index, start: item.start }] : []
  }),
)
const totalSize = computed(() => virtualizer.value.getTotalSize())

watch(
  () => props.rows.length,
  () => virtualizer.value.measure(),
)

const widest = computed(() =>
  widestLine(
    (function* () {
      for (const row of props.rows) {
        const cell = props.side === 'ours' ? row.left : row.right
        if (cell) yield cell.text
      }
    })(),
  ),
)

const sideLabel = computed(() => (props.side === 'ours' ? 'A' : 'B'))
const shortCommit = computed(() => props.commit?.slice(0, 7) ?? null)
const isOurs = computed(() => props.side === 'ours')
const sideSelection = computed(() => sideSelectionState(props.draft, props.side))
const headerCheckboxValue = computed<boolean | 'indeterminate'>(() => {
  if (sideSelection.value === 'all') return true
  if (sideSelection.value === 'partial') return 'indeterminate'
  return false
})
const hasSelectableLines = computed(() =>
  props.draft.blocks.some((block) => block.source[props.side].length > 0),
)

const accent = computed(() =>
  isOurs.value
    ? {
        border: 'border-[var(--color-info)]',
        text: 'text-[var(--color-info)]',
        badge: 'bg-[var(--color-info)]/15 text-[var(--color-info)] border-[var(--color-info)]/30',
        check: 'border-transparent bg-[var(--color-info)]',
        tint: 'bg-[var(--color-info)]/8',
        strong: 'bg-[var(--color-info)]/22',
      }
    : {
        border: 'border-[var(--color-warning)]',
        text: 'text-[var(--color-warning)]',
        badge:
          'bg-[var(--color-warning)]/15 text-[var(--color-warning)] border-[var(--color-warning)]/30',
        check: 'border-transparent bg-[var(--color-warning)]',
        tint: 'bg-[var(--color-warning)]/8',
        strong: 'bg-[var(--color-warning)]/22',
      },
)

function cellOf(row: ConflictRow) {
  return isOurs.value ? row.left : row.right
}

function firstRowOfConflict(row: ConflictRow, index: number): boolean {
  if (row.conflictIndex === null) return false
  return index === 0 || props.rows[index - 1].conflictIndex !== row.conflictIndex
}

function rowClasses(row: ConflictRow): string[] {
  const cell = cellOf(row)
  const classes: string[] = []
  if (row.conflictIndex !== null) {
    classes.push(accent.value.tint)
    if (row.conflictIndex === props.activeBlock) {
      classes.push(accent.value.border, accent.value.strong)
    } else {
      classes.push('border-s-transparent')
    }
    if (cell && isLineSelected(props.draft, row.conflictIndex, props.side, cell.lineNumber)) {
      classes.push(accent.value.strong)
    }
  } else {
    classes.push('border-s-transparent')
  }
  return classes
}

function onRowClick(row: ConflictRow): void {
  const cell = cellOf(row)
  if (!cell || row.conflictIndex === null) return
  emit('activate', row.conflictIndex)
  emit('toggleLine', row.conflictIndex, props.side, cell.lineNumber)
}

function onCheckbox(row: ConflictRow): void {
  const cell = cellOf(row)
  if (!cell || row.conflictIndex === null) return
  emit('activate', row.conflictIndex)
  emit('toggleLine', row.conflictIndex, props.side, cell.lineNumber)
}

function copyCommit(): void {
  if (!props.commit) return
  void navigator.clipboard?.writeText(props.commit)
  toast.push(translate('workingTree.commit.shaCopied'), 'info')
}

function onScroll(event: Event): void {
  emit('syncScroll', props.side, (event.target as HTMLElement).scrollTop)
}

function highlight(text: string): string {
  return highlightLine(text, props.language)
}

function scrollToConflict(blockIndex: number): void {
  const rowIndex = props.rows.findIndex((row) => row.conflictIndex === blockIndex)
  if (rowIndex < 0) return
  virtualizer.value.scrollToOffset(Math.max(0, rowIndex * ROW_HEIGHT - 56), {
    behavior: 'instant',
  })
}

function setScrollTop(scrollTop: number): void {
  const el = scrollEl.value
  if (el && Math.abs(el.scrollTop - scrollTop) > 0.5) el.scrollTop = scrollTop
}

defineExpose({ scrollToConflict, setScrollTop })
</script>

<template>
  <section
    class="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[var(--color-app)]"
    :data-conflict-pane="side"
  >
    <header
      class="flex h-9 shrink-0 items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-panel)] px-2.5"
    >
      <Checkbox
        :model-value="headerCheckboxValue"
        :disabled="!hasSelectableLines"
        :aria-label="
          $t('conflicts.merge.selectAllSide', {
            side: sideLabel,
          })
        "
        @update:model-value="emit('toggleSide', side)"
      />
      <span
        class="flex h-5 w-5 shrink-0 items-center justify-center rounded border text-[11px] font-bold"
        :class="accent.badge"
      >
        {{ sideLabel }}
      </span>
      <span class="truncate text-[12px] font-semibold text-[var(--color-fg)]">{{ label }}</span>
      <button
        v-if="commit"
        type="button"
        class="focus-ring ms-auto flex shrink-0 items-center gap-1 rounded bg-[var(--color-panel-raised)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--color-fg-subtle)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
        :title="`${$t('graph.commitMenu.copySha')} · ${commit}`"
        :aria-label="$t('graph.commitMenu.copySha')"
        @click="copyCommit"
      >
        <Copy :size="11" aria-hidden="true" />
        <span>{{ shortCommit }}</span>
      </button>
    </header>

    <div
      ref="scrollEl"
      class="conflict-scroll relative min-h-0 flex-1 overflow-auto font-mono text-[12px] leading-6"
      @scroll="onScroll"
    >
      <div
        class="relative min-w-max"
        :style="{ height: `${Math.max(totalSize + 40, rows.length ? 0 : 128)}px` }"
      >
        <div class="invisible flex h-6" aria-hidden="true">
          <div class="w-6 shrink-0" />
          <div class="w-10 shrink-0 pr-2" />
          <div class="whitespace-pre px-2">{{ widest }}</div>
        </div>
        <template v-for="entry in virtualRows" :key="entry.key">
          <div
            :data-conflict-row="
              firstRowOfConflict(entry.row, entry.index) ? entry.row.conflictIndex : undefined
            "
            class="absolute left-0 flex h-6 w-full items-stretch border-s-2"
            :class="rowClasses(entry.row)"
            :style="{ transform: `translateY(${entry.start}px)` }"
            @click="onRowClick(entry.row)"
          >
            <div class="flex w-6 shrink-0 items-center justify-center">
              <button
                v-if="cellOf(entry.row) && entry.row.conflictIndex !== null"
                type="button"
                role="checkbox"
                :aria-checked="
                  isLineSelected(
                    draft,
                    entry.row.conflictIndex!,
                    side,
                    cellOf(entry.row)!.lineNumber,
                  )
                "
                :aria-label="
                  $t('conflicts.merge.selectLine', {
                    line: cellOf(entry.row)!.lineNumber,
                  })
                "
                class="focus-ring flex h-3.5 w-3.5 items-center justify-center rounded-sm border transition-colors"
                :class="
                  isLineSelected(
                    draft,
                    entry.row.conflictIndex!,
                    side,
                    cellOf(entry.row)!.lineNumber,
                  )
                    ? accent.check
                    : 'border-[var(--color-border-strong)] bg-[var(--color-app)] hover:border-current'
                "
                @click.stop="onCheckbox(entry.row)"
              >
                <Check
                  v-if="
                    isLineSelected(
                      draft,
                      entry.row.conflictIndex!,
                      side,
                      cellOf(entry.row)!.lineNumber,
                    )
                  "
                  :size="11"
                  :stroke-width="3"
                  class="text-white"
                />
              </button>
            </div>
            <div
              class="w-10 shrink-0 select-none pr-2 text-right text-[11px] text-[var(--color-fg-subtle)] tabular-nums"
            >
              {{ cellOf(entry.row)?.lineNumber ?? '' }}
            </div>
            <div
              v-if="cellOf(entry.row)"
              class="conflict-code min-w-0 flex-1 px-2 whitespace-pre"
              :class="
                entry.row.conflictIndex !== null
                  ? 'cursor-pointer text-[var(--color-fg)]'
                  : 'text-[var(--color-fg-muted)]'
              "
              v-html="highlight(cellOf(entry.row)!.text)"
            />
            <div v-else class="flex-1" />
          </div>
        </template>
        <div
          v-if="rows.length === 0"
          class="flex h-32 items-center justify-center font-sans text-xs text-[var(--color-fg-subtle)]"
        >
          {{ $t('conflicts.merge.noConflicts') }}
        </div>
      </div>
    </div>
  </section>
</template>
