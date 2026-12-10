import { computed } from 'vue'
import { useRepositoryStore } from '@/stores/repository'

/**
 * Marks UI that must not start another git action while one is running.
 *
 * Spread the returned `lock` onto a container with `v-bind="lock"`: it dims the
 * subtree through `.processing-lock` and makes it inert for the duration of the
 * action, so tabs, toolbar buttons and destructive actions can't be used
 * mid-operation.
 */
export function useProcessingLock() {
  const repo = useRepositoryStore()
  const processing = computed(() => repo.isProcessing)
  const lock = computed(() => ({
    inert: processing.value ? true : undefined,
    'aria-busy': processing.value || undefined,
    class: processing.value ? 'processing-lock' : undefined,
  }))
  return { processing, lock }
}
