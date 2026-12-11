<script setup lang="ts">
import { computed } from 'vue'
import { GitBranch, TriangleAlert } from '@lucide/vue'
import { useRepositoryStore } from '@/stores/repository'

const repo = useRepositoryStore()

const headSha = computed(() => repo.repository?.headSha ?? '')
const shortSha = computed(() => headSha.value.slice(0, 7))

function createBranchHere(): void {
  if (!headSha.value) return
  repo.beginCreateBranch({ startPoint: headSha.value, sha: headSha.value })
}
</script>

<template>
  <div
    v-if="repo.repository?.detached"
    class="flex shrink-0 items-center gap-2 border-b border-[var(--color-warning)]/30 bg-[var(--color-warning)]/10 px-3 py-1.5 text-[12px] text-[var(--color-fg)]"
  >
    <TriangleAlert :size="13" class="shrink-0 text-[var(--color-warning)]" />
    <span class="min-w-0 flex-1 truncate">
      <span class="font-medium">{{ $t('graph.detachedHead.title') }}</span>
      <span class="text-[var(--color-fg-muted)]">
        · {{ $t('graph.detachedHead.message') }}
      </span>
    </span>
    <span class="shrink-0 font-mono text-[10px] text-[var(--color-fg-muted)]">{{ shortSha }}</span>
    <button
      class="focus-ring flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-accent)] hover:bg-[var(--color-hover)]"
      @click="createBranchHere"
    >
      <GitBranch :size="12" /> {{ $t('graph.detachedHead.createBranch') }}
    </button>
  </div>
</template>
