<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowLeft,
  ArrowRight,
  Combine,
  ChevronDown,
  ChevronUp,
  Eraser,
  MoreHorizontal,
} from '@lucide/vue'
import {
  EditorState,
  StateEffect,
  StateField,
  type Range,
} from '@codemirror/state'
import {
  Decoration,
  EditorView,
  WidgetType,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  rectangularSelection,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import {
  HighlightStyle,
  LanguageDescription,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { languages } from '@codemirror/language-data'
import { tags } from '@lezer/highlight'
import { translate } from '@/locales'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import type { MenuItem } from '@/components/ui/menu'
import {
  textOfLines,
  type BlockResolution,
  type ConflictSide,
  type DraftBlock,
  type EditorChange,
} from '@/lib/conflicts/model'

const props = defineProps<{
  path: string
  lines: string[]
  blocks: DraftBlock[]
  activeBlock: number
  language: string
  saving: boolean
}>()

const emit = defineEmits<{
  change: [change: EditorChange]
  activate: [blockIndex: number]
  previous: []
  next: []
  useOnly: [blockIndex: number, side: ConflictSide]
  useBoth: [blockIndex: number]
  clear: [blockIndex: number]
}>()

const { t } = useI18n()
const host = ref<HTMLDivElement | null>(null)
let view: EditorView | null = null
let syncing = false

interface EditorBlock {
  index: number
  startLine: number
  endLine: number
  resolution: BlockResolution
  /** Source side for each output line when the block was assembled from A/B. */
  lineSides: ConflictSide[]
  active: boolean
  label: string
}

const setBlocksEffect = StateEffect.define<EditorBlock[]>()

class SlotWidget extends WidgetType {
  constructor(
    readonly label: string,
    readonly index: number,
    readonly active: boolean,
    readonly activate: (index: number) => void,
  ) {
    super()
  }

  eq(other: SlotWidget): boolean {
    return other.label === this.label && other.active === this.active
  }

  toDOM(): HTMLElement {
    const button = document.createElement('button')
    button.type = 'button'
    button.contentEditable = 'false'
    button.textContent = this.label
    button.className = `cm-unresolved-slot${this.active ? ' cm-unresolved-slot-active' : ''}`
    button.addEventListener('mousedown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.activate(this.index)
    })
    return button
  }

  ignoreEvent(): boolean {
    return false
  }
}

function lineStartAt(state: EditorState, lineIndex: number): number {
  if (lineIndex <= 0) return 0
  if (lineIndex >= state.doc.lines) return state.doc.length
  return state.doc.line(lineIndex + 1).from
}

function buildBlockDecorations(state: EditorState, blocks: EditorBlock[]): DecorationSet {
  const ranges: Range<Decoration>[] = []
  for (const block of blocks) {
    const from = lineStartAt(state, block.startLine)
    const to = lineStartAt(state, block.endLine)
    if (from < to) {
      for (let lineIndex = block.startLine; lineIndex < block.endLine; lineIndex++) {
        if (lineIndex >= state.doc.lines) break
        const line = state.doc.line(lineIndex + 1)
        const unresolved = block.resolution === 'unresolved'
        const side = block.resolution === 'selected' ? block.lineSides[lineIndex - block.startLine] : null
        const tone = side ? `cm-conflict-${side}` : 'cm-conflict-neutral'
        ranges.push(
          Decoration.line({
            class: `cm-conflict-line ${tone}${block.active ? ' cm-conflict-active' : ''}${
              unresolved ? ' cm-unresolved-line' : ''
            }`,
          }).range(line.from),
        )
      }
      if (block.resolution === 'unresolved') {
        ranges.push(
          Decoration.widget({
            widget: new SlotWidget(block.label, block.index, block.active, (index) =>
              focusSlot(index, from),
            ),
            side: 1,
          }).range(from),
        )
      }
    } else if (block.resolution === 'unresolved') {
      ranges.push(
        Decoration.widget({
          widget: new SlotWidget(block.label, block.index, block.active, (index) =>
            focusSlot(index, from),
          ),
          side: 1,
        }).range(from),
      )
    }
  }
  return Decoration.set(ranges, true)
}

function focusSlot(index: number, pos: number): void {
  emit('activate', index)
  const target = view
  if (!target) return
  const anchor = Math.min(pos, target.state.doc.length)
  target.dispatch({
    selection: { anchor },
    effects: EditorView.scrollIntoView(anchor, { y: 'center' }),
  })
  target.focus()
}

const blocksField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    let next = decorations.map(transaction.changes)
    for (const effect of transaction.effects) {
      if (effect.is(setBlocksEffect)) {
        next = buildBlockDecorations(transaction.state, effect.value)
      }
    }
    return next
  },
  provide: (field) => EditorView.decorations.from(field),
})

const highlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.operatorKeyword], color: 'var(--hljs-keyword)' },
  { tag: [tags.string, tags.regexp, tags.special(tags.string)], color: 'var(--hljs-string)' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: 'var(--hljs-number)' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: 'var(--hljs-comment)', fontStyle: 'italic' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: 'var(--hljs-type)' },
  {
    tag: [tags.function(tags.variableName), tags.definition(tags.variableName), tags.labelName],
    color: 'var(--hljs-title)',
  },
  { tag: [tags.variableName, tags.propertyName, tags.attributeName], color: 'var(--hljs-variable)' },
  { tag: [tags.tagName, tags.angleBracket], color: 'var(--hljs-tag)' },
  { tag: [tags.meta, tags.annotation, tags.processingInstruction], color: 'var(--hljs-meta)' },
  { tag: [tags.operator, tags.punctuation, tags.bracket], color: 'var(--color-fg-muted)' },
])

const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'var(--color-app)',
    color: 'var(--color-fg)',
    fontSize: '12px',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)',
    lineHeight: '1.6',
    overflow: 'auto',
  },
  '.cm-content': { caretColor: 'var(--color-fg)', padding: '4px 0' },
  '.cm-gutters': {
    backgroundColor: 'var(--color-app)',
    color: 'var(--color-fg-subtle)',
    border: 'none',
    borderRight: '1px solid var(--color-border)',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 8px', minWidth: '38px' },
  '.cm-activeLine': { backgroundColor: 'var(--color-hover)' },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--color-hover)',
    color: 'var(--color-fg-muted)',
  },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: 'var(--color-accent-soft) !important',
  },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--color-fg)' },
  '.cm-matchingBracket': {
    backgroundColor: 'var(--color-accent-soft)',
    outline: '1px solid var(--color-accent)',
  },
  '.cm-conflict-neutral': {
    backgroundColor: 'color-mix(in srgb, var(--color-accent) 9%, transparent)',
  },
  '.cm-conflict-neutral.cm-conflict-active': {
    backgroundColor: 'color-mix(in srgb, var(--color-accent) 16%, transparent)',
  },
  '.cm-conflict-ours': {
    backgroundColor: 'color-mix(in srgb, var(--color-info) 12%, transparent)',
  },
  '.cm-conflict-ours.cm-conflict-active': {
    backgroundColor: 'color-mix(in srgb, var(--color-info) 24%, transparent)',
  },
  '.cm-conflict-theirs': {
    backgroundColor: 'color-mix(in srgb, var(--color-warning) 12%, transparent)',
  },
  '.cm-conflict-theirs.cm-conflict-active': {
    backgroundColor: 'color-mix(in srgb, var(--color-warning) 24%, transparent)',
  },
  '.cm-unresolved-slot': {
    display: 'inline-block',
    padding: '2px 10px',
    border: '1px dashed var(--color-accent)',
    borderRadius: '5px',
    background: 'var(--color-accent-soft)',
    color: 'var(--color-accent)',
    fontFamily: 'var(--font-sans, ui-sans-serif, system-ui, sans-serif)',
    fontSize: '11px',
    lineHeight: '1.6',
    cursor: 'pointer',
  },
  '.cm-unresolved-slot-active': {
    background: 'color-mix(in srgb, var(--color-accent) 22%, transparent)',
    borderStyle: 'solid',
  },
  '.cm-foldGutter .cm-gutterElement': { padding: '0 4px', cursor: 'pointer' },
})

function editorBlocks(): EditorBlock[] {
  return props.blocks.map((block) => ({
    index: block.index,
    startLine: block.startLine,
    endLine: block.endLine,
    resolution: block.resolution,
    lineSides:
      block.resolution === 'selected'
        ? block.runs.flatMap((run) => run.lines.map(() => run.side))
        : [],
    active: block.index === props.activeBlock,
    label: translate('conflicts.merge.unresolvedSlot', { index: block.index + 1 }),
  }))
}

function pushBlocks(): void {
  view?.dispatch({ effects: setBlocksEffect.of(editorBlocks()) })
}

function findChange(oldText: string, newText: string): EditorChange | null {
  if (oldText === newText) return null
  let prefix = 0
  const maxPrefix = Math.min(oldText.length, newText.length)
  while (prefix < maxPrefix && oldText[prefix] === newText[prefix]) prefix++
  let suffix = 0
  while (
    suffix < oldText.length - prefix &&
    suffix < newText.length - prefix &&
    oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]
  ) {
    suffix++
  }
  return {
    from: prefix,
    to: oldText.length - suffix,
    insert: newText.slice(prefix, newText.length - suffix),
  }
}

const text = computed(() => textOfLines(props.lines))
const blocksKey = computed(
  () =>
    `${props.activeBlock}|${props.language}|` +
    props.blocks
      .map(
        (b) =>
          `${b.index}:${b.startLine}:${b.endLine}:${b.resolution}:` +
          b.runs.map((r) => `${r.side}[${r.lines.join('.')}]`).join('/'),
      )
      .join(','),
)

function syncDocument(nextText: string): void {
  if (!view) return
  const current = view.state.doc.toString()
  if (current === nextText) return
  const change = findChange(current, nextText)
  if (!change) return
  syncing = true
  view.dispatch({
    changes: { from: change.from, to: change.to, insert: change.insert },
  })
  syncing = false
}

function blockAtLine(lineIndex: number): number | null {
  for (const block of props.blocks) {
    if (block.startLine === block.endLine) {
      if (lineIndex === block.startLine) return block.index
    } else if (lineIndex >= block.startLine && lineIndex < block.endLine) {
      return block.index
    }
  }
  return null
}

function onUpdate(update: ViewUpdate): void {
  if (syncing) return
  if (update.docChanged) {
    const change = findChange(
      update.startState.doc.toString(),
      update.state.doc.toString(),
    )
    if (change) emit('change', change)
    return
  }
  if (update.selectionSet) {
    const head = update.state.selection.main.head
    const lineIndex = update.state.doc.lineAt(head).number - 1
    const index = blockAtLine(lineIndex)
    if (index !== null && index !== props.activeBlock) emit('activate', index)
  }
}

async function loadLanguage(): Promise<void> {
  if (!view) return
  const description = LanguageDescription.matchFilename(languages, props.path)
  if (!description) return
  try {
    const support = await description.load()
    if (view) view.dispatch({ effects: StateEffect.appendConfig.of(support) })
  } catch {
    // Unknown or unavailable grammar: plain text is still fully editable.
  }
}

onMounted(() => {
  if (!host.value) return
  const state = EditorState.create({
    doc: text.value,
    extensions: [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightSpecialChars(),
      history(),
      foldGutter(),
      drawSelection(),
      dropCursor(),
      EditorState.allowMultipleSelections.of(true),
      indentOnInput(),
      bracketMatching(),
      rectangularSelection(),
      crosshairCursor(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      keymap.of([
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
        ...foldKeymap,
        indentWithTab,
      ]),
      syntaxHighlighting(highlightStyle),
      editorTheme,
      blocksField,
      EditorView.updateListener.of(onUpdate),
    ],
  })
  view = new EditorView({ state, parent: host.value })
  pushBlocks()
  void loadLanguage()
})

onBeforeUnmount(() => {
  view?.destroy()
  view = null
})

watch(text, (next) => syncDocument(next))
watch(blocksKey, () => pushBlocks())

function scrollToBlock(index: number): void {
  const sessionBlock = props.blocks[index]
  if (!view || !sessionBlock) return
  const pos = lineStartAt(view.state, sessionBlock.startLine)
  view.dispatch({
    effects: EditorView.scrollIntoView(pos, { y: 'center' }),
  })
}

function focus(): void {
  view?.focus()
}

defineExpose({ scrollToBlock, focus })

const actionItems = computed<MenuItem[]>(() => {
  const index = props.activeBlock
  if (!props.blocks[index]) return []
  return [
    {
      label: t('conflicts.merge.useAOnly'),
      icon: ArrowLeft,
      onSelect: () => emit('useOnly', index, 'ours'),
    },
    {
      label: t('conflicts.merge.useBOnly'),
      icon: ArrowRight,
      onSelect: () => emit('useOnly', index, 'theirs'),
    },
    {
      label: t('conflicts.merge.useBoth'),
      icon: Combine,
      onSelect: () => emit('useBoth', index),
    },
    { separator: true },
    {
      label: t('conflicts.merge.clear'),
      icon: Eraser,
      onSelect: () => emit('clear', index),
    },
  ]
})
</script>

<template>
  <section class="flex h-full min-h-0 flex-1 flex-col bg-[var(--color-app)]">
    <header
      class="grid h-9 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-[var(--color-border)] bg-[var(--color-panel)] px-3"
    >
      <div class="flex min-w-0 items-center gap-2">
        <span class="text-[12px] font-semibold text-[var(--color-fg)]">
          {{ $t('conflicts.merge.output') }}
        </span>
        <span
          v-if="blocks.some((b) => b.resolution === 'unresolved')"
          class="shrink-0 rounded bg-[var(--color-warning)]/15 px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-warning)]"
        >
          {{ $t('common.count.conflicts', blocks.filter((b) => b.resolution === 'unresolved').length) }}
        </span>
      </div>

      <div v-if="blocks.length" class="flex items-center justify-center gap-1">
        <span class="text-[11px] text-[var(--color-fg-muted)] tabular-nums">
          {{ $t('conflicts.merge.conflictOf', { current: activeBlock + 1, total: blocks.length }) }}
        </span>
        <button
          type="button"
          class="focus-ring flex h-6 w-6 items-center justify-center rounded text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
          :title="$t('conflicts.merge.previousConflict')"
          :aria-label="$t('conflicts.merge.previousConflict')"
          @click="emit('previous')"
        >
          <ChevronUp :size="15" />
        </button>
        <button
          type="button"
          class="focus-ring flex h-6 w-6 items-center justify-center rounded text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
          :title="$t('conflicts.merge.nextConflict')"
          :aria-label="$t('conflicts.merge.nextConflict')"
          @click="emit('next')"
        >
          <ChevronDown :size="15" />
        </button>
      </div>
      <div v-else />

      <div class="flex items-center justify-end">
        <DropdownMenu v-if="blocks.length" :items="actionItems" align="end">
          <button
            type="button"
            class="focus-ring flex h-6 w-6 items-center justify-center rounded text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
            :title="$t('conflicts.merge.actions')"
            :aria-label="$t('conflicts.merge.actions')"
          >
            <MoreHorizontal :size="15" />
          </button>
        </DropdownMenu>
      </div>
    </header>
    <div ref="host" class="conflict-output-editor min-h-0 flex-1 overflow-hidden" />
  </section>
</template>
