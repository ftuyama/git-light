<script setup lang="ts">
import { Plus } from '@lucide/vue'
import { useRepositoryStore } from '@/stores/repository'

const repo = useRepositoryStore()
</script>

<template>
  <button
    type="button"
    class="focus-ring flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded bg-[var(--color-success)] text-[var(--color-app)] transition-colors hover:bg-[var(--color-success)]/90"
    :title="$t('branches.remotes.add')"
    :aria-label="$t('branches.remotes.add')"
    @click.stop="repo.addRemote()"
  >
    <Plus :size="14" :stroke-width="2.5" aria-hidden="true" />
  </button>
</template>
