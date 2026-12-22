<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, toRef, watch } from 'vue'
import type { DiffResult } from '@shared/git/models'
import { useDiffStaging } from '@/composables/useDiffStaging'
import {
  buildSplitRows,
  type SplitLineRow,
  type SplitRow,
  type SplitSide,
} from '@/lib/diff/buildSplitRows'
import { changeBlockStarts } from '@/lib/diff/changeBlockStarts'
import { buildFullSplitRows } from '@/lib/diff/buildFileRows'
import { widestLine } from '@/lib/diff/widestLine'
import { collectSplitLineIndices } from '@/lib/diff/pairedLineIndices'
import { lineBgClass, lineTextClass } from '@/lib/diff/diffLineStyles'
import { buildScrollMarkers } from '@/lib/diff/diffScrollMarkers'
import { highlightLine, escapeHtmlLine } from '@/lib/diff/highlight'
import { renderInlineDiff, shouldInlineHighlight } from '@/lib/diff/wordDiff'
import {
  estimateWrappedRowHeight,
} from '@/lib/diff/estimateWrappedRowHeight'
import { editorCharWidth, editorLineHeight } from '@/lib/editorAppearance'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import { useUiStore } from '@/stores/ui'
import { useDiffLineVirtualizer } from './composables/useDiffLineVirtualizer'
import DiffStageButton from './DiffStageButton.vue'
import DiffDiscardButton from './DiffDiscardButton.vue'
import DiffScrollRail from './DiffScrollRail.vue'
import { useDiffLineMenu, type DiffLineMenuTarget } from './useDiffLineMenu'

const props = defineProps<{
  diff: DiffResult
  /** Render the whole new-side file instead of the hunks. */
  full?: boolean
}>()

const ui = useUiStore()
const wordWrap = computed(() => ui.editorWordWrap)
const rowHeightPx = computed(() => editorLineHeight(ui.editorFontSize))
const charWidth = computed(() => editorCharWidth(ui.editorFontSize))
const codeColumnWidth = ref(400)
/** Width of one side's visible panel (half the scroller viewport). */
const paneWidth = ref(400)
/** Outer width of the scroller, used to size the shared horizontal scrollbar. */
const viewportWidth = ref(400)

/** One shared grid row renders both sides, so vertical pairing is fixed by construction. */
const SIDES = ['left', 'right'] as const

const rows = computed(() => {
  if (props.full && props.diff.content != null) {
    const full = buildFullSplitRows(props.diff)
    if (full) return full
  }
  return buildSplitRows(props.diff.hunks)
})
/** Widest line per side, used to give every row the same width. */
const widest = computed(() => {
  const left: string[] = []
  const right: string[] = []
  for (const row of rows.value) {
    if (row.kind !== 'line') continue
    if (row.left.type !== 'empty') left.push(row.left.content)
    if (row.right.type !== 'empty') right.push(row.right.content)
  }
  const tabWidth = ui.editorTabSize
  return { left: widestLine(left, tabWidth), right: widestLine(right, tabWidth) }
})
const rowCount = computed(() => rows.value.length)

const rowHeightForIndex = computed(() => {
  const width = codeColumnWidth.value
  const height = rowHeightPx.value
  const advance = charWidth.value
  return (index: number) => {
    const row = rows.value[index]
    if (!row) return height
    if (!wordWrap.value) return height
    if (row.kind === 'hunk') return estimateWrappedRowHeight(row.header, width, height, advance)
    const left = row.left.type === 'empty' ? '' : row.left.content
    const right = row.right.type === 'empty' ? '' : row.right.content
    return Math.max(
      estimateWrappedRowHeight(left, width, height, advance),
      estimateWrappedRowHeight(right, width, height, advance),
    )
  }
})

const getRowHeightRef = computed(() => rowHeightForIndex.value)

const diffVirtualizer = useDiffLineVirtualizer(rowCount, { getRowHeight: getRowHeightRef })
const { scrollEl: scroller, virtualItems, totalSize } = diffVirtualizer

const visibleRows = computed(() => {
  const list = rows.value
  const measure = rowHeightForIndex.value
  return virtualItems.value.flatMap((item) => {
    const row = list[item.index]
    if (!row) return []
    return [{ index: item.index, start: item.start, height: measure(item.index), row }]
  })
})

/** Hidden sizers measure the real pixel width of each side's widest line. */
const leftSizer = ref<HTMLElement | null>(null)
const rightSizer = ref<HTMLElement | null>(null)
const columnWidth = ref(0)

function updateColumnWidths(): void {
  const left = leftSizer.value?.offsetWidth ?? 0
  const right = rightSizer.value?.offsetWidth ?? 0
  columnWidth.value = Math.max(left, right)
}

/** Shared horizontal offset: both panels are clipped to half the viewport. */
const viewEl = ref<HTMLElement | null>(null)
const hScroll = ref<HTMLElement | null>(null)
const hasHorizontalOverflow = computed(
  () => !wordWrap.value && columnWidth.value > paneWidth.value + 1,
)

const columnContentStyle = computed(() => {
  if (wordWrap.value || columnWidth.value <= 0) return undefined
  return {
    width: `calc(${columnWidth.value}px - ${lineGutterWidth.value})`,
    transform: 'translateX(var(--diff-h-scroll, 0px))',
  }
})

const horizontalSpacerWidth = computed(() => {
  // scrollLeft maps to a content offset of half its value, so the track needs
  // twice the hidden width plus the scrollbar's own viewport.
  const hidden = Math.max(0, columnWidth.value - paneWidth.value)
  return `${viewportWidth.value + hidden * 2}px`
})

function applyHorizontalScroll(): void {
  const scrollerEl = hScroll.value
  const view = viewEl.value
  if (!view) return
  const offset = scrollerEl && hasHorizontalOverflow.value ? scrollerEl.scrollLeft / 2 : 0
  view.style.setProperty('--diff-h-scroll', `-${offset}px`)
}

function onHorizontalScroll(): void {
  applyHorizontalScroll()
}

function onScrollerWheel(event: WheelEvent): void {
  if (!hasHorizontalOverflow.value || !hScroll.value) return
  const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY)
  const delta = horizontal ? event.deltaX : event.shiftKey ? event.deltaY : 0
  if (delta === 0) return
  event.preventDefault()
  hScroll.value.scrollLeft += delta * 2
}

const markers = computed(() =>
  buildScrollMarkers(
    rows.value.map((row): { hasDel: boolean; hasAdd: boolean } =>
      row.kind === 'line'
        ? { hasDel: row.left.type === 'del', hasAdd: row.right.type === 'add' }
        : { hasDel: false, hasAdd: false },
    ),
    (index) => rowHeightForIndex.value(index),
  ),
)

/** Rows of context shown above the first change after auto-scrolling to it. */
const FIRST_CHANGE_CONTEXT_ROWS = 3

function firstChangeIndex(): number {
  return rows.value.findIndex(
    (row) => row.kind === 'line' && (row.left.type === 'del' || row.right.type === 'add'),
  )
}

/**
 * Whole-file diffs open at the top of the file, but the change can be hundreds
 * of lines down. Jump near it so selecting a file always shows what changed.
 * The hunk view already starts on the first hunk, so it resets to the top.
 */
let scrollFrame: number | undefined

function scrollToFirstChange(): void {
  if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame)
  void nextTick(() => {
    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = undefined
      if (hScroll.value) hScroll.value.scrollLeft = 0
      applyHorizontalScroll()
      const index = props.full ? firstChangeIndex() : 0
      if (index < 0) return
      const target = props.full ? Math.max(0, index - FIRST_CHANGE_CONTEXT_ROWS) : 0
      diffVirtualizer.virtualizer.value.scrollToIndex(target, { align: 'start' })
    })
  })
}

onMounted(scrollToFirstChange)
// Jump only when the target changes; refreshing the same file keeps the scroll.
watch([() => props.diff.path, () => props.full], scrollToFirstChange)

const diffRef = toRef(props, 'diff')
const {
  canStage,
  canPartialStage,
  canDiscard,
  stageHunk,
  unstageHunk,
  discardHunk,
  stageLines,
  unstageLines,
  discardLines,
} = useDiffStaging(diffRef)
const lineMenu = useDiffLineMenu({
  canStage,
  canPartialStage,
  canDiscard,
  stageLines,
  unstageLines,
  discardLines,
})

const GUTTER_SIGN_WIDTH_PX = 12
const GUTTER_NUMBER_EXTRA_PX = 16
const GUTTER_STAGE_WIDTH_PX = 18

const lineNumberDigits = computed(() => {
  let max = 1
  for (const row of rows.value) {
    if (row.kind !== 'line') continue
    for (const side of [row.left, row.right]) {
      if (side.lineNum != null) max = Math.max(max, String(side.lineNum).length)
    }
  }
  return max
})
const lineGutterWidth = computed(() => {
  let px = GUTTER_SIGN_WIDTH_PX
  if (ui.editorShowLineNumbers) px += GUTTER_NUMBER_EXTRA_PX
  if (canPartialStage.value) px += GUTTER_STAGE_WIDTH_PX
  return ui.editorShowLineNumbers
    ? `calc(${lineNumberDigits.value}ch + ${px}px)`
    : `${px}px`
})
const gutterWidthPx = computed(() => {
  let px = GUTTER_SIGN_WIDTH_PX
  if (ui.editorShowLineNumbers) {
    px += lineNumberDigits.value * charWidth.value + GUTTER_NUMBER_EXTRA_PX
  }
  if (canPartialStage.value) px += GUTTER_STAGE_WIDTH_PX
  return px
})

/**
 * Pairs worth an intra-line highlight. Pairing is cheap; rendering is deferred
 * to the visible rows (see `cellHtml`) because the list is virtualized and
 * eagerly word-diffing a large file blocked the main thread.
 */
const splitInlinePairs = computed(() => {
  const map = new Map<string, { oldText: string; newText: string }>()
  for (const row of rows.value) {
    if (row.kind !== 'line') continue
    if (row.left.type === 'del' && row.right.type === 'add') {
      if (!shouldInlineHighlight(row.left.content, row.right.content)) continue
      map.set(row.key, { oldText: row.left.content, newText: row.right.content })
    }
  }
  return map
})

/** Rendered pair HTML by `rowKey:side`, filled on first paint and per diff. */
const splitInlineCache = new Map<string, string>()

watch(
  () => props.diff,
  () => splitInlineCache.clear(),
)

function cellHtml(
  rowKey: string,
  side: 'left' | 'right',
  type: string,
  content: string,
): string {
  if ((type === 'add' || type === 'del') && content) {
    const key = `${rowKey}:${side}`
    const cached = splitInlineCache.get(key)
    if (cached != null) return cached
    const pair = splitInlinePairs.value.get(rowKey)
    if (pair) {
      const { oldHtml, newHtml } = renderInlineDiff(
        pair.oldText,
        pair.newText,
        props.diff.language,
      )
      splitInlineCache.set(`${rowKey}:left`, oldHtml)
      splitInlineCache.set(`${rowKey}:right`, newHtml)
      return splitInlineCache.get(key) ?? plainOrHighlighted(content)
    }
  }
  return plainOrHighlighted(content)
}

function plainOrHighlighted(content: string): string {
  return ui.editorSyntaxHighlighting ? highlightLine(content, props.diff.language) : escapeHtmlLine(content)
}

function sideClass(type: 'context' | 'add' | 'del' | 'empty'): string {
  return [lineBgClass(type), lineTextClass(type)].filter(Boolean).join(' ')
}

function gutterTextClass(type: string): string {
  if (type === 'add') return 'text-[var(--color-success)]'
  if (type === 'del') return 'text-[var(--color-danger)]'
  return 'text-[var(--color-fg-subtle)]'
}

function gutterSign(type: string): string {
  if (type === 'add') return '+'
  if (type === 'del') return '-'
  return ''
}

function onHunkAction(hunkIndex: number): void {
  void (canStage.value ? stageHunk(hunkIndex) : unstageHunk(hunkIndex))
}

function onDiscardHunk(hunkIndex: number): void {
  void discardHunk(hunkIndex)
}

function onLineAction(hunkIndex: number, leftLineIndex?: number, rightLineIndex?: number): void {
  const indices = collectSplitLineIndices(leftLineIndex, rightLineIndex)
  if (indices.length === 0) return
  void (canStage.value ? stageLines(hunkIndex, indices) : unstageLines(hunkIndex, indices))
}

function lineMenuTarget(row: SplitRow, side: 'left' | 'right'): DiffLineMenuTarget {
  if (row.kind !== 'line') {
    return { type: 'hunk', content: row.header, hunkIndex: row.hunkIndex, lineIndices: [] }
  }
  const line = sideOf(row, side)
  return {
    type: line.type,
    content: line.content,
    hunkIndex: row.hunkIndex,
    lineIndices: collectSplitLineIndices(row.leftLineIndex, row.rightLineIndex),
  }
}

let resizeObserver: ResizeObserver | undefined

function updateCodeColumnWidth(): void {
  const el = scroller.value
  if (!el) return
  viewportWidth.value = el.offsetWidth
  const half = Math.floor(el.clientWidth / 2)
  paneWidth.value = half
  codeColumnWidth.value = Math.max(1, half - 20 - gutterWidthPx.value)
}

watch([hasHorizontalOverflow, columnWidth], async () => {
  await nextTick()
  const el = hScroll.value
  if (el) {
    if (!hasHorizontalOverflow.value) {
      el.scrollLeft = 0
    } else {
      const max = Math.max(0, el.scrollWidth - el.clientWidth)
      if (el.scrollLeft > max) el.scrollLeft = max
    }
  }
  applyHorizontalScroll()
})

watch(
  [leftSizer, rightSizer, widest, wordWrap],
  () => {
    resizeObserver?.disconnect()
    if (scroller.value) resizeObserver?.observe(scroller.value)
    if (leftSizer.value) resizeObserver?.observe(leftSizer.value)
    if (rightSizer.value) resizeObserver?.observe(rightSizer.value)
    updateColumnWidths()
  },
  { flush: 'post' },
)

onMounted(() => {
  updateCodeColumnWidth()
  updateColumnWidths()
  resizeObserver = new ResizeObserver(() => {
    updateCodeColumnWidth()
    updateColumnWidths()
  })
  if (scroller.value) resizeObserver.observe(scroller.value)
  if (leftSizer.value) resizeObserver.observe(leftSizer.value)
  if (rightSizer.value) resizeObserver.observe(rightSizer.value)
})

onUnmounted(() => {
  resizeObserver?.disconnect()
  if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame)
})

watch([wordWrap, gutterWidthPx], () => updateCodeColumnWidth())

watch([wordWrap, codeColumnWidth, rowHeightPx], () => {
  diffVirtualizer.virtualizer.value.measure()
})

function isStageableLineRow(row: SplitLineRow): boolean {
  return row.left.type === 'del' || row.right.type === 'add'
}

function showLineButton(row: SplitLineRow, side: 'left' | 'right'): boolean {
  if (!canPartialStage.value || !isStageableLineRow(row)) return false
  if (side === 'left') return row.left.type === 'del' && row.right.type === 'empty'
  return row.right.type === 'add'
}

function sideOf(row: SplitRow, side: 'left' | 'right'): SplitSide {
  return row.kind === 'line' ? row[side] : { lineNum: null, type: 'empty', content: '' }
}

/** Start row of every change block, used by the panel's change navigator. */
const changeStarts = computed(() =>
  changeBlockStarts(
    rows.value.map(
      (row) => row.kind === 'line' && (row.left.type === 'del' || row.right.type === 'add'),
    ),
  ),
)

/**
 * Step to the previous/next change block relative to what is on screen.
 * Stateless so a manual scroll never desyncs the arrows from the viewport.
 */
function navigateChange(direction: 1 | -1): void {
  const starts = changeStarts.value
  if (starts.length === 0) return
  const top = virtualItems.value.find((item) => item.end > (scroller.value?.scrollTop ?? 0))
  const current = top?.index ?? 0
  const target =
    direction > 0
      ? starts.find((index) => index > current)
      : [...starts].reverse().find((index) => index < current)
  if (target === undefined) return
  diffVirtualizer.virtualizer.value.scrollToIndex(target, { align: 'start' })
}

defineExpose({ navigateChange })
</script>

<template>
  <div ref="viewEl" class="diff-view flex min-h-0 flex-1 overflow-hidden select-text">
    <div class="flex min-h-0 min-w-0 flex-1 flex-col">
      <div
        ref="scroller"
        class="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        @wheel="onScrollerWheel"
      >
      <div
        class="relative w-full"
        :style="{ height: `${totalSize}px` }"
      >
        <!-- Invisible sizer: measures the widest line on each side so both
             columns get the same width and add/del backgrounds form a block. -->
        <div
          v-if="!wordWrap"
          class="diff-row pointer-events-none invisible absolute top-0 left-0 flex"
          aria-hidden="true"
        >
          <div ref="leftSizer" class="flex shrink-0">
            <span class="shrink-0" :style="{ width: lineGutterWidth }" />
            <span class="whitespace-pre ps-1 pe-12">{{ widest.left }}</span>
          </div>
          <div ref="rightSizer" class="flex shrink-0">
            <span class="shrink-0" :style="{ width: lineGutterWidth }" />
            <span class="whitespace-pre ps-1 pe-12">{{ widest.right }}</span>
          </div>
        </div>
        <template v-for="item in visibleRows" :key="item.row.key">
          <div
            v-if="item.row.kind === 'hunk'"
            class="diff-row group/diff-row absolute top-0 left-0 flex w-full items-center overflow-hidden bg-[var(--color-info)]/10 px-2 font-medium text-[var(--color-info)]"
            :style="{ height: `${item.height}px`, transform: `translateY(${item.start}px)` }"
          >
            <span
              class="min-w-0 flex-1 py-px"
              :class="wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'"
            >{{ item.row.header }}</span>
            <div
              v-if="canPartialStage || canDiscard"
              class="flex shrink-0 items-center gap-1"
            >
              <DiffDiscardButton
                v-if="canDiscard"
                scope="hunk"
                @action="onDiscardHunk(item.row.hunkIndex)"
              />
              <DiffStageButton
                v-if="canPartialStage"
                :mode="canStage ? 'stage' : 'unstage'"
                scope="hunk"
                @action="onHunkAction(item.row.hunkIndex)"
              />
            </div>
          </div>
          <div
            v-else
            class="diff-row group/diff-row absolute top-0 left-0 grid w-full grid-cols-2"
            :style="{ height: `${item.height}px`, transform: `translateY(${item.start}px)` }"
          >
            <ContextMenu
              v-for="side in SIDES"
              :key="side"
              :items="lineMenu(lineMenuTarget(item.row, side))"
            >
              <div
                class="relative flex min-w-0 overflow-hidden"
                :class="[
                  sideClass(sideOf(item.row, side).type),
                  side === 'left' ? 'border-e border-[var(--color-border)]' : '',
                ]"
              >
                <span
                  class="flex shrink-0 items-center border-e border-[var(--color-border)]"
                  :style="{ width: lineGutterWidth }"
                >
                  <span v-if="canPartialStage" class="flex w-[18px] shrink-0 items-center justify-center">
                    <DiffStageButton
                      v-if="item.row.kind === 'line' && showLineButton(item.row, side)"
                      :mode="canStage ? 'stage' : 'unstage'"
                      scope="line"
                      @action="onLineAction(
                        item.row.hunkIndex,
                        item.row.leftLineIndex,
                        item.row.rightLineIndex,
                      )"
                    />
                  </span>
                  <span
                    v-if="ui.editorShowLineNumbers"
                    class="diff-gutter min-w-0 flex-1 pe-1 text-end tabular-nums select-none"
                    :class="gutterTextClass(sideOf(item.row, side).type)"
                  >
                    {{ sideOf(item.row, side).lineNum ?? '' }}
                  </span>
                  <span
                    class="flex w-3 shrink-0 items-center justify-center text-[var(--color-fg-subtle)] select-none"
                  >{{ gutterSign(sideOf(item.row, side).type) }}</span>
                </span>
                <div class="flex min-w-0 flex-1 overflow-hidden">
                  <div
                    class="flex"
                    :class="wordWrap ? 'w-full' : 'shrink-0'"
                    :style="columnContentStyle"
                  >
                    <code
                      v-if="sideOf(item.row, side).type === 'empty'"
                      class="diff-code min-w-0 flex-1 px-1"
                    >&nbsp;</code>
                    <code
                      v-else
                      class="diff-code hljs min-w-0 flex-1 px-1"
                      :class="wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'"
                      v-html="cellHtml(item.row.key, side, sideOf(item.row, side).type, sideOf(item.row, side).content)"
                    />
                  </div>
                </div>
              </div>
            </ContextMenu>
          </div>
        </template>
      </div>
      </div>

      <div
        v-show="hasHorizontalOverflow"
        ref="hScroll"
        class="diff-hscroll h-3 shrink-0 overflow-x-auto overflow-y-hidden"
        @scroll="onHorizontalScroll"
      >
        <div class="h-px" :style="{ width: horizontalSpacerWidth }" />
      </div>
    </div>

    <DiffScrollRail :scroller="scroller" :markers="markers" :content-height="totalSize" />
  </div>
</template>
