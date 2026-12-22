<script setup lang="ts">
import { ref } from 'vue'
import { Plus, RefreshCw } from '@lucide/vue'
import { useRepositoryStore } from '@/stores/repository'

const repo = useRepositoryStore()
const refreshing = ref(false)

async function refreshWips(): Promise<void> {
  if (refreshing.value) return
  refreshing.value = true
  try {
    await repo.refreshSnapshot(['worktrees', 'status'])
  } finally {
    refreshing.value = false
  }
}
</script>

<template>
  <button
    type="button"
    class="focus-ring flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded border border-[var(--color-border)] text-[var(--color-fg-muted)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--color-fg)] disabled:opacity-50"
    :title="$t('branches.worktrees.refreshWips')"
    :aria-label="$t('branches.worktrees.refreshWips')"
    :disabled="refreshing"
    @click.stop="refreshWips"
  >
    <RefreshCw :size="12" :class="refreshing ? 'animate-spin' : ''" aria-hidden="true" />
  </button>
  <button
    type="button"
    class="focus-ring flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded bg-[var(--color-success)] text-[var(--color-app)] transition-colors hover:bg-[var(--color-success)]/90"
    :title="$t('branches.worktrees.add')"
    :aria-label="$t('branches.worktrees.add')"
    @click.stop="repo.addWorktree()"
  >
    <Plus :size="14" :stroke-width="2.5" aria-hidden="true" />
  </button>
</template>
