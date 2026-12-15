<script setup lang="ts">
import { computed } from 'vue'
import Avatar from '@/components/ui/Avatar.vue'
import { fullTimestamp } from '@/lib/format'
import { translate } from '@/locales'
import type { Commit, WorkingTreeFile } from '@/types/git'
import { useToastStore } from '@/stores/toast'
import { groupFileStatuses, STATUS_META } from './fileStatus'

const props = defineProps<{
  commits: Commit[]
  files: WorkingTreeFile[]
}>()

const toast = useToastStore()

const statusBreakdown = computed(() => groupFileStatuses(props.files))

function copySha(sha: string): void {
  void navigator.clipboard?.writeText(sha)
  toast.push(translate('workingTree.commit.shaCopied'), 'info')
}
</script>

<template>
  <div class="shrink-0 border-b border-[var(--color-border)]">
    <p
      class="border-b border-[var(--color-border)] px-3 py-1.5 text-center text-[11px] font-medium text-[var(--color-fg-muted)]"
    >
      {{ $t('workingTree.multiSelect.count', { count: commits.length }) }}
    </p>

    <div class="px-3 py-2.5">
      <p class="text-[15px] font-semibold leading-snug text-[var(--color-fg)]">
        {{ $t('workingTree.multiSelect.title', { count: commits.length }) }}
      </p>

      <div class="mt-2 space-y-1">
        <div
          v-for="commit in commits"
          :key="commit.sha"
          class="flex items-center gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-hover)]/40 px-2 py-1.5"
        >
          <Avatar :author="commit.author" :size="22" />
          <div class="min-w-0 flex-1">
            <p class="truncate text-[12px] font-medium text-[var(--color-fg)]" :title="commit.subject">
              {{ commit.subject }}
            </p>
            <p class="truncate text-[11px] text-[var(--color-fg-subtle)]">
              {{ fullTimestamp(commit.date) }} · {{ commit.author.name }}
            </p>
          </div>
          <button
            class="focus-ring shrink-0 rounded px-1 py-0.5 font-mono text-[11px] text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
            :title="commit.sha"
            @click="copySha(commit.sha)"
          >
            {{ commit.shortSha }}
          </button>
        </div>
      </div>

      <div
        v-if="statusBreakdown.length"
        class="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--color-fg-muted)]"
      >
        <span
          v-for="group in statusBreakdown"
          :key="group.status"
          class="flex items-center gap-1"
          :title="STATUS_META[group.status].label"
        >
          <component
            :is="STATUS_META[group.status].icon"
            v-if="STATUS_META[group.status].icon"
            :size="STATUS_META[group.status].iconSize ?? 12"
            :style="{ color: STATUS_META[group.status].color }"
          />
          <span v-else class="font-mono" :style="{ color: STATUS_META[group.status].color }">
            {{ STATUS_META[group.status].letter }}
          </span>
          <span>{{ group.count }} {{ STATUS_META[group.status].label.toLowerCase() }}</span>
        </span>
      </div>
    </div>
  </div>
</template>
