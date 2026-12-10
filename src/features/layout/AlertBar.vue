<script setup lang="ts">
import { storeToRefs } from 'pinia'
import { TriangleAlert, X } from '@lucide/vue'
import { useToastStore } from '@/stores/toast'

const toast = useToastStore()
const { alert } = storeToRefs(toast)
</script>

<template>
  <Transition
    enter-active-class="transition duration-150 ease-out"
    enter-from-class="translate-y-2 opacity-0"
    leave-active-class="transition duration-100 ease-in"
    leave-to-class="translate-y-2 opacity-0"
  >
    <div
      v-if="alert"
      role="alert"
      class="fixed right-4 bottom-12 z-[95] w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-[var(--color-danger)]/40 bg-[var(--color-elevated)] shadow-xl shadow-black/50"
    >
      <div class="flex items-start gap-2.5 p-3">
        <TriangleAlert :size="15" class="mt-0.5 shrink-0 text-[var(--color-danger)]" />
        <div class="min-w-0 flex-1">
          <p class="text-[13px] font-medium text-[var(--color-danger)]">{{ alert.title }}</p>
          <p class="mt-0.5 whitespace-pre-line text-[12px] text-[var(--color-fg-muted)]">
            {{ alert.message }}
          </p>
        </div>
        <button
          class="focus-ring -m-1 shrink-0 rounded p-1 text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)]"
          :title="$t('common.actions.close')"
          @click="toast.dismissAlert()"
        >
          <X :size="12" />
        </button>
      </div>
    </div>
  </Transition>
</template>
