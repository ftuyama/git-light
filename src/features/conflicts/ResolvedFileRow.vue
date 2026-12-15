<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckCircle2, TriangleAlert } from '@lucide/vue'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import type { MenuItem } from '@/components/ui/menu'
import type { WorkingTreeFile } from '@/types/git'
import FileTypeIcon from '@/features/working-tree/FileTypeIcon.vue'
import { useFileMenu } from '@/features/working-tree/useFileMenu'
import { useRepositoryStore } from '@/stores/repository'

const props = defineProps<{ path: string }>()

const emit = defineEmits<{ select: [path: string] }>()

const repo = useRepositoryStore()
const { t } = useI18n()

const file = computed<WorkingTreeFile>(() => {
  const existing = repo.workingTree.find((candidate) => candidate.path === props.path)
  if (existing) return existing
  const parts = props.path.split('/')
  const fileName = parts.pop() ?? props.path
  return {
    id: `resolved:${props.path}`,
    path: props.path,
    fileName,
    directory: parts.join('/'),
    status: 'modified',
    staged: true,
    additions: 0,
    deletions: 0,
  }
})

const actions = useFileMenu(file)

const menu = computed<MenuItem[]>(() => [
  {
    label: t('workingTree.fileMenu.markConflicted'),
    icon: TriangleAlert,
    onSelect: () => void repo.markConflict(props.path),
  },
  { separator: true },
  actions.ignoreItem.value,
  actions.historyItem.value,
  actions.blameItem.value,
  { separator: true },
  actions.openInDiffToolItem.value,
  actions.openInExternalEditorItem.value,
  actions.openInDefaultProgramItem.value,
  actions.revealItem.value,
  actions.copyPathItem.value,
  { separator: true },
  actions.createPatchItem.value,
  actions.editFileItem.value,
  { separator: true },
  actions.deleteFileItem.value,
])
</script>

<template>
  <ContextMenu :items="menu">
    <button
      type="button"
      class="focus-ring group flex w-full items-center gap-2 rounded-md px-2 py-1 text-start text-[12px] text-[var(--color-fg-muted)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
      :title="path"
      @click="emit('select', path)"
    >
      <CheckCircle2 :size="14" class="shrink-0 text-[var(--color-success)]" />
      <FileTypeIcon :path="path" />
      <span class="min-w-0 flex-1 truncate">{{ path }}</span>
    </button>
  </ContextMenu>
</template>
