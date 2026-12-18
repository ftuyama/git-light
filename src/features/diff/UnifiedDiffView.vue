<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, toRef, watch } from 'vue'
import type { DiffResult } from '@shared/git/models'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import { useDiffStaging } from '@/composables/useDiffStaging'
import { buildUnifiedLines, type UnifiedLine } from '@/lib/diff/buildUnifiedLines'
import { changeBlockStarts } from '@/lib/diff/changeBlockStarts'
import { buildFullUnifiedLines } from '@/lib/diff/buildFileRows'
import { widestLine } from '@/lib/diff/widestLine'
import { pairedLineIndices } from '@/lib/diff/pairedLineIndices'
import { lineClass } from '@/lib/diff/diffLineStyles'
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

const lines = computed(() => {
  if (props.full && props.diff.content != null) {
    const full = buildFullUnifiedLines(props.diff)
    if (full) return full
  }
  return buildUnifiedLines(props.diff.hunks)
})
/** Content width used to give every row the same background block. */
const widest = computed(() =>
  widestLine(lines.value.map((line) => line.content), ui.editorTabSize),
)
const lineCount = computed(() => lines.value.length)

const rowHeightForIndex = computed(() => {
  const width = codeColumnWidth.value
  const height = rowHeightPx.value
  const advance = charWidth.value
  return (index: number) => {
    if (!wordWrap.value) return height
    const content = lines.value[index]?.content ?? ''
    return estimateWrappedRowHeight(content, width, height, advance)
  }
})

const getRowHeightRef = computed(() => rowHeightForIndex.value)

const diffVirtualizer = useDiffLineVirtualizer(lineCount, { getRowHeight: getRowHeightRef })
const { virtualItems, totalSize, scrollEl } = diffVirtualizer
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

const lineNumberDigits = computed(() => {
  let max = 1
  for (const line of lines.value) {
    if (line.oldLine != null) max = Math.max(max, String(line.oldLine).length)
    if (line.newLine != null) max = Math.max(max, String(line.newLine).length)
  }
  return max
})
const lineNumberWidth = computed(() => `calc(${lineNumberDigits.value}ch + 8px)`)
const oldLineGutterWidth = computed(() => {
  if (!ui.editorShowLineNumbers) return canPartialStage.value ? '18px' : '0px'
  return canPartialStage.value
    ? `calc(${lineNumberDigits.value}ch + 8px + 18px)`
    : lineNumberWidth.value
})

function gutterWidthPx(): number {
  if (!ui.editorShowLineNumbers) return canPartialStage.value ? 18 : 0
  const numberColumns = 2 * (lineNumberDigits.value * charWidth.value + 8)
  return (canPartialStage.value ? 18 : 0) + numberColumns
}

/** Rows of context shown above the first change after auto-scrolling to it. */
const FIRST_CHANGE_CONTEXT_ROWS = 3

function firstChangeIndex(): number {
  return lines.value.findIndex((line) => line.type === 'add' || line.type === 'del')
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

/** A del/add pair worth an intra-line highlight, keyed by both line keys. */
interface InlinePair {
  oldKey: string
  newKey: string
  oldText: string
  newText: string
}

/**
 * GitHub-style intra-line highlight: pair each del with its add counterpart
 * (1:1 by offset within a del→add block) and render HTML only for the visible
 * rows. The diff is virtualized, so eagerly word-diffing every hunk blocked
 * the main thread on large files.
 */
const inlinePairs = computed(() => {
  const map = new Map<string, InlinePair>()
  props.diff.hunks.forEach((hunk, hunkIndex) => {
    const lines = hunk.lines
    let i = 0
    while (i < lines.length) {
      if (lines[i].type !== 'del') {
        i++
        continue
      }
      const dels: { content: string; lineIndex: number }[] = []
      while (i < lines.length && lines[i].type === 'del') {
        dels.push({ content: lines[i].content, lineIndex: i })
        i++
      }
      const adds: { content: string; lineIndex: number }[] = []
      while (i < lines.length && lines[i].type === 'add') {
        adds.push({ content: lines[i].content, lineIndex: i })
        i++
      }
      const pairs = Math.min(dels.length, adds.length)
      for (let k = 0; k < pairs; k++) {
        const oldText = dels[k].content
        const newText = adds[k].content
        if (!shouldInlineHighlight(oldText, newText)) continue
        const oldKey = `${hunkIndex}:${dels[k].lineIndex}`
        const newKey = `${hunkIndex}:${adds[k].lineIndex}`
        const pair: InlinePair = { oldKey, newKey, oldText, newText }
        map.set(oldKey, pair)
        map.set(newKey, pair)
      }
    }
  })
  return map
})

/** Rendered pair HTML, filled on first paint of a row and dropped per diff. */
const inlineHtmlCache = new Map<string, string>()

watch(
  () => props.diff,
  () => inlineHtmlCache.clear(),
)

function inlineHtmlFor(key: string): string | null {
  const cached = inlineHtmlCache.get(key)
  if (cached != null) return cached
  const pair = inlinePairs.value.get(key)
  if (!pair) return null
  const { oldHtml, newHtml } = renderInlineDiff(
    pair.oldText,
    pair.newText,
    props.diff.language,
  )
  inlineHtmlCache.set(pair.oldKey, oldHtml)
  inlineHtmlCache.set(pair.newKey, newHtml)
  return inlineHtmlCache.get(key) ?? null
}

function lineHtml(hunkIndex: number, lineIndex: number | undefined, type: string, content: string): string {
  if ((type === 'add' || type === 'del') && lineIndex != null) {
    const inline = inlineHtmlFor(`${hunkIndex}:${lineIndex}`)
    if (inline != null) return inline
  }
  return ui.editorSyntaxHighlighting ? highlightLine(content, props.diff.language) : escapeHtmlLine(content)
}

let resizeObserver: ResizeObserver | undefined

function updateCodeColumnWidth(): void {
  const el = scrollEl.value
  if (!el) return
  codeColumnWidth.value = Math.max(1, el.clientWidth - 32 - gutterWidthPx())
}

onMounted(() => {
  updateCodeColumnWidth()
  if (scrollEl.value) {
    resizeObserver = new ResizeObserver(() => updateCodeColumnWidth())
    resizeObserver.observe(scrollEl.value)
  }
})

onUnmounted(() => {
  resizeObserver?.disconnect()
  if (scrollFrame !== undefined) cancelAnimationFrame(scrollFrame)
})

watch([wordWrap, lineNumberDigits], () => updateCodeColumnWidth())

watch([wordWrap, codeColumnWidth, rowHeightPx], () => {
  diffVirtualizer.virtualizer.value.measure()
})

function rowHeight(index: number): number {
  return rowHeightForIndex.value(index)
}

function gutterClass(type: string): string {
  if (type === 'hunk') return 'text-[var(--color-info)]'
  if (type === 'add') return 'text-[var(--color-success)]'
  if (type === 'del') return 'text-[var(--color-danger)]'
  return 'text-[var(--color-fg-subtle)]'
}

function prefixClass(type: string): string {
  if (type === 'add') return 'text-[var(--color-success)]'
  if (type === 'del') return 'text-[var(--color-danger)]'
  return ''
}

function prefix(type: string): string {
  switch (type) {
    case 'add':
      return '+'
    case 'del':
      return '−'
    default:
      return ' '
  }
}

function onHunkAction(hunkIndex: number): void {
  void (canStage.value ? stageHunk(hunkIndex) : unstageHunk(hunkIndex))
}

function onDiscardHunk(hunkIndex: number): void {
  void discardHunk(hunkIndex)
}

function onLineAction(hunkIndex: number, lineIndex: number): void {
  const hunk = props.diff.hunks[hunkIndex]
  if (!hunk) return
  const indices = pairedLineIndices(hunk, lineIndex)
  void (canStage.value ? stageLines(hunkIndex, indices) : unstageLines(hunkIndex, indices))
}

function showLineButton(line: UnifiedLine): boolean {
  return (
    canPartialStage.value &&
    line.hunkIndex >= 0 &&
    line.lineIndex != null &&
    (line.type === 'add' || line.type === 'del')
  )
}

function lineMenuTarget(line: UnifiedLine): DiffLineMenuTarget {
  const hunk = line.hunkIndex >= 0 ? props.diff.hunks[line.hunkIndex] : undefined
  const lineIndices =
    hunk && line.lineIndex != null && (line.type === 'add' || line.type === 'del')
      ? pairedLineIndices(hunk, line.lineIndex)
      : []
  return {
    type: line.type,
    content: line.content,
    hunkIndex: line.hunkIndex,
    lineIndices,
  }
}

/** Start row of every change block, used by the panel's change navigator. */
const changeStarts = computed(() =>
  changeBlockStarts(lines.value.map((line) => line.type === 'add' || line.type === 'del')),
)

/**
 * Step to the previous/next change block relative to what is on screen.
 * Stateless so a manual scroll never desyncs the arrows from the viewport.
 */
function navigateChange(direction: 1 | -1): void {
  const starts = changeStarts.value
  if (starts.length === 0) return
  const top = virtualItems.value.find((item) => item.end > (scrollEl.value?.scrollTop ?? 0))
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
  <div ref="scrollEl" class="diff-view min-h-0 flex-1 overflow-auto select-text">
    <div
      class="relative w-full"
      :class="wordWrap ? '' : 'min-w-max'"
      :style="{ height: `${totalSize}px` }"
    >
      <!-- Invisible sizer: keeps every row as wide as the widest line so the
           add/del background spans a consistent block instead of each text. -->
      <div
        v-if="!wordWrap"
        class="diff-row invisible flex"
        aria-hidden="true"
      >
        <span
          v-if="canPartialStage || ui.editorShowLineNumbers"
          class="shrink-0"
          :style="{ width: oldLineGutterWidth }"
        />
        <span
          v-if="ui.editorShowLineNumbers"
          class="shrink-0"
          :style="{ width: lineNumberWidth }"
        />
        <span class="w-4 shrink-0" />
        <span class="whitespace-pre px-1">{{ widest }}</span>
      </div>
      <ContextMenu
        v-for="item in virtualItems"
        :key="lines[item.index].key"
        :items="lineMenu(lineMenuTarget(lines[item.index]))"
      >
        <div
          class="diff-row group/diff-row absolute left-0 flex"
          :class="[lineClass(lines[item.index].type), wordWrap ? 'right-0' : 'w-full']"
          :style="{ height: `${rowHeight(item.index)}px`, transform: `translateY(${item.start}px)` }"
        >
          <span
            v-if="canPartialStage || ui.editorShowLineNumbers"
            class="flex shrink-0 items-center justify-end"
            :style="{ width: oldLineGutterWidth }"
          >
            <span v-if="canPartialStage" class="flex w-[18px] shrink-0 items-center justify-center">
              <DiffStageButton
                v-if="showLineButton(lines[item.index])"
                :mode="canStage ? 'stage' : 'unstage'"
                scope="line"
                @action="onLineAction(lines[item.index].hunkIndex, lines[item.index].lineIndex!)"
              />
            </span>
            <span
              v-if="ui.editorShowLineNumbers"
              class="diff-gutter pe-2 text-end tabular-nums select-none"
              :class="gutterClass(lines[item.index].type)"
            >{{ lines[item.index].oldLine ?? '' }}</span>
          </span>
          <span
            v-if="ui.editorShowLineNumbers"
            class="diff-gutter shrink-0 pe-2 text-end tabular-nums select-none"
            :class="gutterClass(lines[item.index].type)"
            :style="{ width: lineNumberWidth }"
          >{{ lines[item.index].newLine ?? '' }}</span>
          <span class="diff-prefix w-4 shrink-0 select-none opacity-70" :class="prefixClass(lines[item.index].type)">{{ prefix(lines[item.index].type) }}</span>
          <code
            v-if="lines[item.index].type === 'hunk'"
            class="diff-code min-w-0 flex-1 px-1"
            :class="wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'"
          >{{ lines[item.index].content }}</code>
          <code
            v-else
            class="diff-code hljs min-w-0 flex-1 px-1"
            :class="wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'"
            v-html="lineHtml(lines[item.index].hunkIndex, lines[item.index].lineIndex, lines[item.index].type, lines[item.index].content)"
          />
          <div
            v-if="lines[item.index].type === 'hunk' && (canPartialStage || canDiscard)"
            class="flex shrink-0 items-center gap-1"
          >
            <DiffDiscardButton
              v-if="canDiscard"
              scope="hunk"
              @action="onDiscardHunk(lines[item.index].hunkIndex)"
            />
            <DiffStageButton
              v-if="canPartialStage"
              :mode="canStage ? 'stage' : 'unstage'"
              scope="hunk"
              @action="onHunkAction(lines[item.index].hunkIndex)"
            />
          </div>
        </div>
      </ContextMenu>
    </div>
  </div>
</template>
