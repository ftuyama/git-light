<script setup lang="ts">
import { type Component, computed } from 'vue'
import { Loader2 } from '@lucide/vue'
import Tooltip from './Tooltip.vue'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    icon: Component
    label: string
    caption?: string
    /** Numeric badge rendered under the icon (collapsed sidebar rail). */
    count?: number
    shortcut?: string
    disabled?: boolean
    active?: boolean
    busy?: boolean
    danger?: boolean
    /** Slightly shorter caption button for dense toolbars. */
    compact?: boolean
    tooltipSide?: 'top' | 'right' | 'bottom' | 'left'
  }>(),
  { tooltipSide: 'bottom', compact: false },
)

const emit = defineEmits<{ click: [MouseEvent] }>()

const classes = computed(() =>
  cn(
    'app-no-drag focus-ring relative flex items-center justify-center rounded-md text-[var(--color-fg-muted)] transition-all duration-150 active:scale-[0.94]',
    props.caption
      ? props.compact
        ? 'h-9 min-w-8 flex-col gap-0.5 px-1'
        : 'h-10 min-w-9 flex-col gap-0.5 px-1'
      : props.count != null
        ? 'h-10 min-w-9 flex-col gap-0.5 px-1'
        : 'h-8 w-8',
    'hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]',
    props.active && 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]',
    props.danger && 'hover:bg-[var(--color-danger)]/15 hover:text-[var(--color-danger)]',
    props.disabled && 'pointer-events-none opacity-35',
  ),
)
</script>

<template>
  <Tooltip :label="label" :shortcut="shortcut" :side="tooltipSide">
    <button
      type="button"
      :class="classes"
      :disabled="disabled"
      :aria-label="label"
      :aria-pressed="active"
      @click="emit('click', $event)"
    >
      <span
        v-if="caption"
        aria-hidden="true"
        class="max-w-[52px] truncate text-[9px] leading-none font-medium tracking-wide"
      >
        {{ caption }}
      </span>
      <component
        :is="busy ? Loader2 : icon"
        :size="16"
        :class="busy ? 'animate-spin' : ''"
        aria-hidden="true"
      />
      <span
        v-if="count != null"
        aria-hidden="true"
        class="max-w-[40px] truncate font-mono text-[11px] leading-none text-[var(--color-accent)]"
      >
        {{ count }}
      </span>
    </button>
  </Tooltip>
</template>
