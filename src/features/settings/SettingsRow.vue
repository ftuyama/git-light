<script setup lang="ts">
import Checkbox from '@/components/ui/Checkbox.vue'
import { useId } from 'vue'

defineProps<{
  label: string
  description?: string
  modelValue: boolean
  /** Optional DOM id used to scroll to and highlight the row from settings search. */
  anchor?: string
}>()

defineEmits<{ 'update:modelValue': [boolean] }>()

const checkboxId = useId()
</script>

<template>
  <label
    :id="anchor"
    :for="checkboxId"
    class="flex cursor-pointer items-start justify-between gap-4 rounded-lg px-3 py-2.5 transition-colors hover:bg-[var(--color-hover)]"
  >
    <div class="flex min-w-0 items-start gap-2.5 pt-0.5">
      <slot name="leading" />
      <div class="min-w-0">
        <div class="text-[13px] font-medium text-[var(--color-fg)]">{{ label }}</div>
        <p v-if="description" class="mt-0.5 text-[12px] leading-snug text-[var(--color-fg-muted)]">
          {{ description }}
        </p>
      </div>
    </div>
    <Checkbox
      :id="checkboxId"
      :model-value="modelValue"
      :aria-label="label"
      @update:model-value="$emit('update:modelValue', $event)"
    />
  </label>
</template>
