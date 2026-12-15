<script setup lang="ts">
import { computed } from 'vue'
import { Check, Copy } from '@lucide/vue'
import Checkbox from '@/components/ui/Checkbox.vue'
import { highlightLine } from '@/lib/diff/highlight'
import { translate } from '@/locales'
import { useToastStore } from '@/stores/toast'
import {
  isLineSelected,
  isSideFullySelected,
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
  toggleSide: [blockIndex: number, side: ConflictSide]
  activate: [blockIndex: number]
  syncScroll: [side: ConflictSide, scrollTop: number]
}>()

const sideLabel = computed(() => (props.side === 'ours' ? 'A' : 'B'))
const shortCommit = computed(() => props.commit?.slice(0, 7) ?? null)
const isOurs = computed(() => props.side === 'ours')
const activeRegion = computed(() => {
  const sessionSource = props.draft.blocks[props.activeBlock]
  return sessionSource ? sessionSource.source[props.side] : []
})
const activeFullySelected = computed(() =>
  isSideFullySelected(props.draft, props.activeBlock, props.side),
)
const hasActiveBlock = computed(() => props.activeBlock < props.draft.blocks.length)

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
        :model-value="activeFullySelected"
        :disabled="!hasActiveBlock || activeRegion.length === 0"
        :aria-label="
          $t('conflicts.merge.selectAllSide', {
            side: sideLabel,
          })
        "
        @update:model-value="emit('toggleSide', activeBlock, side)"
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
      class="conflict-scroll relative min-h-0 flex-1 overflow-auto font-mono text-[12px] leading-6"
      @scroll="onScroll"
    >
      <div class="min-w-max pb-10">
        <div
          v-for="(row, index) in rows"
          :key="row.key"
          :data-conflict-row="firstRowOfConflict(row, index) ? row.conflictIndex : undefined"
          class="flex h-6 items-stretch border-s-2"
          :class="rowClasses(row)"
          @click="onRowClick(row)"
        >
          <div class="flex w-6 shrink-0 items-center justify-center">
            <button
              v-if="cellOf(row) && row.conflictIndex !== null"
              type="button"
              role="checkbox"
              :aria-checked="
                isLineSelected(draft, row.conflictIndex!, side, cellOf(row)!.lineNumber)
              "
              :aria-label="
                $t('conflicts.merge.selectLine', { line: cellOf(row)!.lineNumber })
              "
              class="focus-ring flex h-3.5 w-3.5 items-center justify-center rounded-sm border transition-colors"
              :class="
                isLineSelected(draft, row.conflictIndex!, side, cellOf(row)!.lineNumber)
                  ? accent.check
                  : 'border-[var(--color-border-strong)] bg-[var(--color-app)] hover:border-current'
              "
              @click.stop="onCheckbox(row)"
            >
              <Check
                v-if="isLineSelected(draft, row.conflictIndex!, side, cellOf(row)!.lineNumber)"
                :size="11"
                :stroke-width="3"
                class="text-white"
              />
            </button>
          </div>
          <div
            class="w-10 shrink-0 select-none pr-2 text-right text-[11px] text-[var(--color-fg-subtle)] tabular-nums"
          >
            {{ cellOf(row)?.lineNumber ?? '' }}
          </div>
          <div
            v-if="cellOf(row)"
            class="conflict-code min-w-0 flex-1 px-2 whitespace-pre"
            :class="
              row.conflictIndex !== null
                ? 'cursor-pointer text-[var(--color-fg)]'
                : 'text-[var(--color-fg-muted)]'
            "
            v-html="highlight(cellOf(row)!.text)"
          />
          <div v-else class="flex-1" />
        </div>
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
