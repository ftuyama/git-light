<script setup lang="ts">
import { computed } from 'vue'
import {
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { Check, ChevronDown } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { MENU_CONTENT_CLASS, MENU_ITEM_CLASS } from '@/components/ui/menu'
import type { EditorFontOption } from '@/lib/editorFonts'

const props = defineProps<{
  modelValue: string
  options: readonly EditorFontOption[]
  /** Accessible name for the trigger, since the visible text is the value. */
  ariaLabel?: string
}>()

const emit = defineEmits<{ 'update:modelValue': [string] }>()
const { t } = useI18n()

/** Radio groups treat an empty string as "no value"; the model uses it for Default. */
const DEFAULT_VALUE = 'default'

/** Glyph sample rendered in each option's family; never translated. */
const PREVIEW_SAMPLE = 'Aa 0123'

const selectedValue = computed(() => props.modelValue || DEFAULT_VALUE)
const selected = computed(
  () => props.options.find((font) => font.value === props.modelValue) ?? props.options[0],
)

function label(font: EditorFontOption | undefined): string {
  if (!font || !font.value) return t('settings.editor.defaultFont')
  return font.label
}

/** Preview text renders in the option's family, falling back to the app mono stack. */
function fontFamily(value: string): string {
  return value ? `"${value}", var(--font-mono)` : 'var(--font-mono)'
}

function select(value: unknown): void {
  emit('update:modelValue', value === DEFAULT_VALUE ? '' : String(value))
}
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        class="focus-ring flex w-64 shrink-0 items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-app)] px-2 py-1 text-[13px] text-[var(--color-fg)]"
        :aria-label="ariaLabel"
      >
        <span class="truncate">{{ label(selected) }}</span>
        <ChevronDown :size="14" class="shrink-0 text-[var(--color-fg-subtle)]" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        :class="[MENU_CONTENT_CLASS, 'max-h-80 w-72 overflow-y-auto']"
        :style="{ zIndex: 200 }"
        align="end"
        :side-offset="6"
      >
        <DropdownMenuRadioGroup :model-value="selectedValue" @update:model-value="select">
          <DropdownMenuRadioItem
            v-for="font in options"
            :key="font.value || DEFAULT_VALUE"
            :class="MENU_ITEM_CLASS"
            :value="font.value || DEFAULT_VALUE"
          >
            <span class="min-w-0 flex-1 truncate" :style="{ fontFamily: fontFamily(font.value) }">
              {{ label(font) }}
            </span>
            <span
              class="shrink-0 text-[11px] text-[var(--color-fg-subtle)] group-data-[highlighted]:text-white/70"
              :style="{ fontFamily: fontFamily(font.value) }"
              aria-hidden="true"
            >
              {{ PREVIEW_SAMPLE }}
            </span>
            <DropdownMenuItemIndicator class="flex w-4 items-center justify-center">
              <Check :size="14" />
            </DropdownMenuItemIndicator>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>
