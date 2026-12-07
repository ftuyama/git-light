<script setup lang="ts">
import { Check } from '@lucide/vue'
import { SYNTAX_THEMES, type SyntaxThemeId } from '@/lib/syntaxThemes'
import { useUiStore } from '@/stores/ui'

const props = defineProps<{
  modelValue: SyntaxThemeId
}>()

const ui = useUiStore()

type PreviewToken =
  | 'keyword'
  | 'string'
  | 'number'
  | 'comment'
  | 'title'
  | 'type'
  | 'variable'

interface PreviewSegment {
  text: string
  token?: PreviewToken
}

/** Snippet shown on every card so palettes can be compared token by token. */
const PREVIEW_LINES: PreviewSegment[][] = [
  [{ text: '// retry a failed payment', token: 'comment' }],
  [
    { text: 'export ', token: 'keyword' },
    { text: 'async ', token: 'keyword' },
    { text: 'function ', token: 'keyword' },
    { text: 'retry', token: 'title' },
    { text: '<' },
    { text: 'T', token: 'type' },
    { text: '>(' },
    { text: 'fn', token: 'variable' },
    { text: ': () => ' },
    { text: 'T', token: 'type' },
    { text: ') {' },
  ],
  [
    { text: '  let ', token: 'keyword' },
    { text: 'delay', token: 'variable' },
    { text: ' = ' },
    { text: '250', token: 'number' },
    { text: ' // ms', token: 'comment' },
  ],
  [
    { text: '  const ', token: 'keyword' },
    { text: 'id', token: 'variable' },
    { text: ' = ' },
    { text: "'pmt_123'", token: 'string' },
  ],
  [
    { text: '  return ', token: 'keyword' },
    { text: 'await ', token: 'keyword' },
    { text: 'fn', token: 'variable' },
    { text: '({ ' },
    { text: 'id', token: 'variable' },
    { text: ', ' },
    { text: 'delay', token: 'variable' },
    { text: ' })' },
  ],
  [{ text: '}' }],
]
</script>

<template>
  <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
    <button
      v-for="theme in SYNTAX_THEMES"
      :key="theme.id"
      type="button"
      class="focus-ring flex flex-col gap-2 rounded-lg border px-3 py-2.5 text-start transition-colors"
      :class="
        props.modelValue === theme.id
          ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
          : 'border-[var(--color-border)] hover:border-[var(--color-border-strong)] hover:bg-[var(--color-hover)]'
      "
      :aria-pressed="props.modelValue === theme.id"
      @click="ui.setSyntaxTheme(theme.id)"
    >
      <span class="flex items-center gap-2">
        <span class="text-[13px] font-medium text-[var(--color-fg)]">{{ $t(theme.labelKey) }}</span>
        <Check
          v-if="props.modelValue === theme.id"
          :size="14"
          class="shrink-0 text-[var(--color-accent)]"
        />
      </span>
      <!-- Previews the palette on itself: `data-syntax` scopes the `--hljs-*` overrides. -->
      <code
        class="block rounded border border-[var(--color-border)] bg-[var(--color-app)] px-2 py-1.5 font-mono text-[11px] leading-[1.45] whitespace-pre"
        :data-syntax="theme.id === 'app' ? undefined : theme.id"
      ><span
          v-for="(line, lineIndex) in PREVIEW_LINES"
          :key="lineIndex"
          class="block"
        ><span
            v-for="(segment, segmentIndex) in line"
            :key="segmentIndex"
            :style="segment.token ? { color: `var(--hljs-${segment.token})` } : undefined"
          >{{ segment.text }}</span></span></code>
    </button>
  </div>
</template>
