<script setup lang="ts">
import { computed } from 'vue'
import BranchIntegrateDialog from './BranchIntegrateDialog.vue'
import { useBranchDragStore } from '@/stores/branchDrag'
import { useRepositoryStore } from '@/stores/repository'
import type { MergeMode } from '@/lib/mergeMode'

const branchDrag = useBranchDragStore()
const repo = useRepositoryStore()

const open = computed(() => branchDrag.pendingIntegrate != null)
const source = computed(() => branchDrag.pendingIntegrate?.source ?? null)
const target = computed(() => branchDrag.pendingIntegrate?.target ?? null)

function close(): void {
  branchDrag.pendingIntegrate = null
}

async function confirm(mode: 'merge' | 'rebase', mergeMode?: MergeMode): Promise<void> {
  const request = branchDrag.pendingIntegrate
  if (!request) return
  branchDrag.pendingIntegrate = null
  await repo.integrateBranches(request.source, request.target, mode, mergeMode)
}
</script>

<template>
  <BranchIntegrateDialog
    :open="open"
    :source="source"
    :target="target"
    @cancel="close"
    @merge="(mode) => void confirm('merge', mode)"
    @rebase="void confirm('rebase')"
  />
</template>
