<script setup lang="ts">
import { ref } from 'vue'
import { storeToRefs } from 'pinia'
import { TriangleAlert, X } from '@lucide/vue'
import { useToastStore } from '@/stores/toast'

const toast = useToastStore()
const { alert } = storeToRefs(toast)
const busy = ref(false)

async function runAction(): Promise<void> {
  const action = alert.value?.action
  if (!action || busy.value) return
  busy.value = true
  try {
    await action.onClick()
  } finally {
    busy.value = false
  }
}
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
          <p class="mt-0.5 break-words whitespace-pre-line select-text text-[12px] text-[var(--color-fg-muted)]">
            {{ alert.message }}
          </p>
          <button
            v-if="alert.action"
            type="button"
            :disabled="busy"
            class="focus-ring mt-2 inline-flex items-center rounded-md border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2.5 py-1 text-[12px] font-medium text-[var(--color-fg)] hover:bg-[var(--color-hover)] disabled:opacity-50"
            @click="runAction"
          >
            {{ alert.action.label }}
          </button>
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
