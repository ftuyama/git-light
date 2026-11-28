<script setup lang="ts">
import type { Component } from 'vue'
import { computed, ref, watch } from 'vue'
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxPortal,
  ComboboxRoot,
  ComboboxTrigger,
  ComboboxViewport,
} from 'reka-ui'
import { Search } from '@lucide/vue'
import { fuzzyScore } from '@/lib/commands'
import { MENU_CONTENT_CLASS, MENU_ITEM_CLASS } from './menu'

export interface PickerOption {
  value: string
  label: string
  icon?: Component
  /** Called when the row is hovered, e.g. to warm data before the click. */
  onHover?: () => void
}

const props = withDefaults(
  defineProps<{
    options: PickerOption[]
    modelValue?: string
    /** Placeholder for the search field inside the popover. */
    placeholder?: string
    /** Shown when no option matches the search. */
    emptyLabel: string
    align?: 'start' | 'center' | 'end'
    alignOffset?: number
    contentWidth?: string
    disabled?: boolean
  }>(),
  {
    align: 'start',
    alignOffset: 0,
    contentWidth: 'w-64',
    disabled: false,
  },
)

const emit = defineEmits<{ select: [value: string] }>()

const open = ref(false)
const query = ref('')

watch(open, (isOpen) => {
  if (!isOpen) query.value = ''
})

const filtered = computed<PickerOption[]>(() => {
  const text = query.value.trim()
  if (!text) return props.options

  const scored: { option: PickerOption; score: number }[] = []
  for (const option of props.options) {
    const score = fuzzyScore(text, option.label)
    if (score !== null) scored.push({ option, score })
  }
  scored.sort((a, b) => a.score - b.score || a.option.label.localeCompare(b.option.label))
  return scored.map((entry) => entry.option)
})

function onSelect(value: unknown): void {
  if (typeof value !== 'string' || value === props.modelValue) return
  emit('select', value)
}

/** The field is a search box, never an echo of the current selection. */
function emptyDisplayValue(): string {
  return ''
}
</script>

<template>
  <ComboboxRoot
    v-model:open="open"
    :model-value="modelValue"
    :ignore-filter="true"
    :disabled="disabled"
    @update:model-value="onSelect"
  >
    <ComboboxAnchor as-child>
      <ComboboxTrigger as-child>
        <slot />
      </ComboboxTrigger>
    </ComboboxAnchor>
    <ComboboxPortal>
      <ComboboxContent
        position="popper"
        :align="align"
        :side-offset="6"
        :align-offset="alignOffset"
        :class="[MENU_CONTENT_CLASS, contentWidth]"
      >
        <div
          class="mb-1 flex h-8 items-center gap-2 rounded-md border border-transparent bg-[var(--color-panel)] px-2.5 transition-colors focus-within:border-[var(--color-accent-strong)]"
        >
          <Search :size="14" class="shrink-0 text-[var(--color-fg-subtle)]" />
          <ComboboxInput
            v-model="query"
            :display-value="emptyDisplayValue"
            :placeholder="placeholder || $t('common.actions.search')"
            class="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--color-fg)] placeholder:text-[var(--color-fg-subtle)] focus:outline-none"
            spellcheck="false"
          />
        </div>
        <ComboboxViewport class="max-h-[320px]">
          <div
            v-if="filtered.length === 0"
            class="px-2 py-3 text-center text-xs text-[var(--color-fg-subtle)]"
          >
            {{ emptyLabel }}
          </div>
          <ComboboxItem
            v-for="option in filtered"
            :key="option.value"
            :value="option.value"
            :text-value="option.label"
            :class="MENU_ITEM_CLASS"
            @pointerenter="option.onHover?.()"
          >
            <component v-if="option.icon" :is="option.icon" :size="15" class="shrink-0" />
            <span class="flex-1 truncate">{{ option.label }}</span>
          </ComboboxItem>
        </ComboboxViewport>
        <slot name="footer" :close="() => (open = false)" />
      </ComboboxContent>
    </ComboboxPortal>
  </ComboboxRoot>
</template>
