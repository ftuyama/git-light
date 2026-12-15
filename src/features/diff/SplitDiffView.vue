<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, toRef, watch } from 'vue'
import type { DiffResult } from '@shared/git/models'
import { useDiffStaging } from '@/composables/useDiffStaging'
import { buildSplitRows, type SplitHunkRow, type SplitLineRow } from '@/lib/diff/buildSplitRows'
import { changeBlockStarts } from '@/lib/diff/changeBlockStarts'
import { buildFullSplitRows } from '@/lib/diff/buildFileRows'
import { widestLine } from '@/lib/diff/widestLine'
import { collectSplitLineIndices } from '@/lib/diff/pairedLineIndices'
import { lineBgClass, lineTextClass } from '@/lib/diff/diffLineStyles'
import { highlightLine, escapeHtmlLine } from '@/lib/diff/highlight'
import { renderInlineDiff, shouldInlineHighlight } from '@/lib/diff/wordDiff'
import {
  estimateWrappedRowHeight,
} from '@/lib/diff/estimateWrappedRowHeight'
import { editorCharWidth, editorLineHeight } from '@/lib/editorAppearance'
import { useUiStore } from '@/stores/ui'
import { useDiffLineVirtualizer } from './composables/useDiffLineVirtualizer'
import DiffStageButton from './DiffStageButton.vue'
import DiffDiscardButton from './DiffDiscardButton.vue'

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

const rows = computed(() => {
  if (props.full && props.diff.content != null) {
    const full = buildFullSplitRows(props.diff)
    if (full) return full
  }
  return buildSplitRows(props.diff.hunks)
})
/** Per-pane content width used to give every row the same background block. */
const widest = computed(() => {
  const left: string[] = []
  const right: string[] = []
  for (const row of rows.value) {
    if (row.kind !== 'line') continue
    if (row.left.type !== 'empty') left.push(row.left.content)
    if (row.right.type !== 'empty') right.push(row.right.content)
  }
  return { left: widestLine(left), right: widestLine(right) }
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
const { scrollEl: leftPane, virtualItems, totalSize } = diffVirtualizer
const rightPane = ref<HTMLElement | null>(null)
let syncing = false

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
const { canStage, canPartialStage, canDiscard, stageHunk, unstageHunk, discardHunk, stageLines, unstageLines } =
  useDiffStaging(diffRef)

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

function syncScroll(source: HTMLElement, target: HTMLElement | null): void {
  if (!target || syncing) return
  syncing = true
  target.scrollTop = source.scrollTop
  requestAnimationFrame(() => {
    syncing = false
  })
}

function onLeftScroll(event: Event): void {
  syncScroll(event.target as HTMLElement, rightPane.value)
}

function onRightScroll(event: Event): void {
  syncScroll(event.target as HTMLElement, leftPane.value)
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

function hunkAt(index: number): SplitHunkRow | null {
  const row = rows.value[index]
  return row?.kind === 'hunk' ? row : null
}

function lineAt(index: number): SplitLineRow | null {
  const row = rows.value[index]
  return row?.kind === 'line' ? row : null
}

function isStageableLineRow(row: SplitLineRow): boolean {
  return row.left.type === 'del' || row.right.type === 'add'
}

let resizeObserver: ResizeObserver | undefined

function updateCodeColumnWidth(): void {
  const el = leftPane.value ?? rightPane.value
  if (!el) return
  codeColumnWidth.value = Math.max(1, el.clientWidth - 60)
}

onMounted(() => {
  updateCodeColumnWidth()
  if (leftPane.value) {
    resizeObserver = new ResizeObserver(() => updateCodeColumnWidth())
    resizeObserver.observe(leftPane.value)
  }
  if (rightPane.value) {
    resizeObserver ??= new ResizeObserver(() => updateCodeColumnWidth())
    resizeObserver.observe(rightPane.value)
  }
})

onUnmounted(() => {
  resizeObserver?.disconnect()
  if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame)
})

watch(wordWrap, () => updateCodeColumnWidth())

watch([wordWrap, codeColumnWidth, rowHeightPx], () => {
  diffVirtualizer.virtualizer.value.measure()
})

function rowHeight(index: number): number {
  return rowHeightForIndex.value(index)
}

function showLineButtonOnLeft(row: SplitLineRow): boolean {
  return canPartialStage.value && isStageableLineRow(row) && row.left.type === 'del' && row.right.type === 'empty'
}

function showLineButtonOnRight(row: SplitLineRow): boolean {
  return canPartialStage.value && isStageableLineRow(row) && row.right.type === 'add'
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
  const top = virtualItems.value.find((item) => item.end > (leftPane.value?.scrollTop ?? 0))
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
  <div class="diff-view grid min-h-0 flex-1 grid-cols-2 overflow-hidden select-text">
    <div
      ref="leftPane"
      class="min-h-0 overflow-auto border-e border-[var(--color-border)]"
      @scroll="onLeftScroll"
    >
      <div
        class="relative w-full"
        :class="wordWrap ? '' : 'min-w-max'"
        :style="{ height: `${totalSize}px` }"
      >
        <!-- Invisible sizer: same width for every row, so add/del backgrounds
             form a block that reaches the widest line (GitKraken-style). -->
        <div
          v-if="!wordWrap"
          class="diff-row invisible flex"
          aria-hidden="true"
        >
          <span v-if="ui.editorShowLineNumbers" class="w-10 shrink-0 pe-2" />
          <span class="whitespace-pre px-1">{{ widest.left }}</span>
          <DiffStageButton
            v-if="canPartialStage"
            :mode="canStage ? 'stage' : 'unstage'"
            scope="line"
          />
        </div>
        <template v-for="item in virtualItems" :key="`left-${rows[item.index].key}`">
          <div
            v-if="hunkAt(item.index)"
            class="diff-row group/diff-row absolute left-0 flex items-center bg-[var(--color-info)]/10 px-2 font-medium text-[var(--color-info)]"
            :class="wordWrap ? 'right-0' : 'w-full'"
            :style="{ height: `${rowHeight(item.index)}px`, transform: `translateY(${item.start}px)` }"
          >
            <span
              class="min-w-0 flex-1 py-px"
              :class="wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'"
            >{{ hunkAt(item.index)!.header }}</span>
            <div
              v-if="canPartialStage || canDiscard"
              class="flex shrink-0 items-center gap-1"
            >
              <DiffDiscardButton
                v-if="canDiscard"
                scope="hunk"
                @action="onDiscardHunk(hunkAt(item.index)!.hunkIndex)"
              />
              <DiffStageButton
                v-if="canPartialStage"
                :mode="canStage ? 'stage' : 'unstage'"
                scope="hunk"
                @action="onHunkAction(hunkAt(item.index)!.hunkIndex)"
              />
            </div>
          </div>
          <div
            v-else-if="lineAt(item.index)"
            class="diff-row group/diff-row absolute left-0 flex"
            :class="[sideClass(lineAt(item.index)!.left.type), wordWrap ? 'right-0' : 'w-full']"
            :style="{ height: `${rowHeight(item.index)}px`, transform: `translateY(${item.start}px)` }"
          >
            <span
              v-if="ui.editorShowLineNumbers"
              class="diff-gutter w-10 shrink-0 pe-2 text-end tabular-nums select-none"
              :class="gutterTextClass(lineAt(item.index)!.left.type)"
            >
              {{ lineAt(item.index)!.left.lineNum ?? '' }}
            </span>
            <code
              v-if="lineAt(item.index)!.left.type === 'empty'"
              class="diff-code min-w-0 flex-1 px-1"
            >&nbsp;</code>
            <code
              v-else
              class="diff-code hljs min-w-0 flex-1 px-1"
              :class="wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'"
              v-html="cellHtml(lineAt(item.index)!.key, 'left', lineAt(item.index)!.left.type, lineAt(item.index)!.left.content)"
            />
            <DiffStageButton
              v-if="showLineButtonOnLeft(lineAt(item.index)!)"
              :mode="canStage ? 'stage' : 'unstage'"
              scope="line"
              @action="onLineAction(
                lineAt(item.index)!.hunkIndex,
                lineAt(item.index)!.leftLineIndex,
                lineAt(item.index)!.rightLineIndex,
              )"
            />
          </div>
        </template>
      </div>
    </div>

    <div
      ref="rightPane"
      class="min-h-0 overflow-auto"
      @scroll="onRightScroll"
    >
      <div
        class="relative w-full"
        :class="wordWrap ? '' : 'min-w-max'"
        :style="{ height: `${totalSize}px` }"
      >
        <div
          v-if="!wordWrap"
          class="diff-row invisible flex"
          aria-hidden="true"
        >
          <span v-if="ui.editorShowLineNumbers" class="w-10 shrink-0 pe-2" />
          <span class="whitespace-pre px-1">{{ widest.right }}</span>
          <DiffStageButton
            v-if="canPartialStage"
            :mode="canStage ? 'stage' : 'unstage'"
            scope="line"
          />
        </div>
        <template v-for="item in virtualItems" :key="`right-${rows[item.index].key}`">
          <div
            v-if="hunkAt(item.index)"
            class="diff-row group/diff-row absolute left-0 flex items-center bg-[var(--color-info)]/10 px-2 font-medium text-[var(--color-info)]"
            :class="wordWrap ? 'right-0' : 'w-full'"
            :style="{ height: `${rowHeight(item.index)}px`, transform: `translateY(${item.start}px)` }"
          >
            <span
              class="min-w-0 flex-1 py-px"
              :class="wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'"
            >{{ hunkAt(item.index)!.header }}</span>
            <div
              v-if="canPartialStage || canDiscard"
              class="flex shrink-0 items-center gap-1"
            >
              <DiffDiscardButton
                v-if="canDiscard"
                scope="hunk"
                @action="onDiscardHunk(hunkAt(item.index)!.hunkIndex)"
              />
              <DiffStageButton
                v-if="canPartialStage"
                :mode="canStage ? 'stage' : 'unstage'"
                scope="hunk"
                @action="onHunkAction(hunkAt(item.index)!.hunkIndex)"
              />
            </div>
          </div>
          <div
            v-else-if="lineAt(item.index)"
            class="diff-row group/diff-row absolute left-0 flex"
            :class="[sideClass(lineAt(item.index)!.right.type), wordWrap ? 'right-0' : 'w-full']"
            :style="{ height: `${rowHeight(item.index)}px`, transform: `translateY(${item.start}px)` }"
          >
            <span
              v-if="ui.editorShowLineNumbers"
              class="diff-gutter w-10 shrink-0 pe-2 text-end tabular-nums select-none"
              :class="gutterTextClass(lineAt(item.index)!.right.type)"
            >
              {{ lineAt(item.index)!.right.lineNum ?? '' }}
            </span>
            <code
              v-if="lineAt(item.index)!.right.type === 'empty'"
              class="diff-code min-w-0 flex-1 px-1"
            >&nbsp;</code>
            <code
              v-else
              class="diff-code hljs min-w-0 flex-1 px-1"
              :class="wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'"
              v-html="cellHtml(lineAt(item.index)!.key, 'right', lineAt(item.index)!.right.type, lineAt(item.index)!.right.content)"
            />
            <DiffStageButton
              v-if="showLineButtonOnRight(lineAt(item.index)!)"
              :mode="canStage ? 'stage' : 'unstage'"
              scope="line"
              @action="onLineAction(
                lineAt(item.index)!.hunkIndex,
                lineAt(item.index)!.leftLineIndex,
                lineAt(item.index)!.rightLineIndex,
              )"
            />
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
