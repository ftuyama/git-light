<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { FileText, GitCommitHorizontal, Loader2, Search, X } from '@lucide/vue'
import SearchInput from '@/components/ui/SearchInput.vue'
import { gitService } from '@/lib/git'
import type { SearchCommitHit } from '@shared/git/models'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { useSelectionStore } from '@/stores/selection'
import { useUiStore } from '@/stores/ui'

const repo = useRepositoryStore()
const diffStore = useRepoDiffStore()
const selection = useSelectionStore()
const ui = useUiStore()

const query = ref('')
const input = ref<InstanceType<typeof SearchInput>>()
const loading = ref(false)
const commits = ref<SearchCommitHit[]>([])
const files = ref<string[]>([])

watch(
  () => repo.searchOpen,
  (open) => {
    if (open) {
      query.value = ''
      commits.value = []
      files.value = []
      selection.setGraphFilter('')
      nextTick(() => input.value?.focus())
      window.addEventListener('keydown', onKeydown)
    } else {
      window.removeEventListener('keydown', onKeydown)
    }
  },
)

watch(query, (text) => {
  selection.setGraphFilter(text)
})

function close(): void {
  selection.setGraphFilter('')
  repo.closeSearch()
}

async function runSearch(): Promise<void> {
  const text = query.value.trim()
  if (!text) return
  loading.value = true
  try {
    const results = await gitService.search({ text, limit: 40, graphScope: ui.graphScope })
    commits.value = results.commits
    files.value = results.files
  } finally {
    loading.value = false
  }
}

function selectCommit(hit: SearchCommitHit): void {
  selection.select(hit.sha)
  selection.setGraphFilter('')
  repo.closeSearch()
}

function selectFile(path: string): void {
  selection.select(null)
  selection.setGraphFilter('')
  diffStore.selectFile(path)
  repo.closeSearch()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') close()
}

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="repo.searchOpen"
      class="pointer-events-auto fixed inset-0 z-[180] flex items-start justify-center p-6 pt-[12vh]"
      @click.self="repo.closeSearch()"
    >
      <div
        class="pointer-events-auto w-full max-w-xl overflow-hidden rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-panel)] shadow-2xl"
        role="dialog"
        :aria-label="$t('palette.search.title')"
      >
        <div class="flex items-center gap-2 border-b border-[var(--color-border)] p-3">
          <Search :size="18" class="shrink-0 text-[var(--color-fg-subtle)]" />
          <SearchInput
            ref="input"
            v-model="query"
            class="flex-1"
            :placeholder="$t('palette.search.placeholder')"
            @keydown.enter="runSearch()"
          />
          <button
            class="focus-ring rounded p-1 text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)]"
            @click="close()"
          >
            <X :size="16" />
          </button>
        </div>

        <div class="max-h-[50vh] overflow-y-auto p-2">
          <div v-if="loading" class="flex items-center justify-center py-8 text-sm text-[var(--color-fg-subtle)]">
            <Loader2 :size="16" class="me-2 animate-spin" /> {{ $t('palette.search.searching') }}
          </div>

          <template v-else-if="commits.length || files.length">
            <div v-if="commits.length" class="mb-3">
              <div class="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-fg-subtle)]">
                {{ $t('palette.search.commits') }}
              </div>
              <button
                v-for="hit in commits"
                :key="hit.sha"
                class="focus-ring flex w-full items-start gap-2 rounded-md px-2 py-2 text-start hover:bg-[var(--color-hover)]"
                @click="selectCommit(hit)"
              >
                <GitCommitHorizontal :size="14" class="mt-0.5 shrink-0 text-[var(--color-accent)]" />
                <div class="min-w-0">
                  <div class="truncate text-sm text-[var(--color-fg)]">{{ hit.subject }}</div>
                  <div class="text-[11px] text-[var(--color-fg-subtle)]">
                    {{ hit.shortSha }} · {{ hit.author }}
                  </div>
                </div>
              </button>
            </div>

            <div v-if="files.length">
              <div class="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-fg-subtle)]">
                {{ $t('palette.search.files') }}
              </div>
              <button
                v-for="path in files"
                :key="path"
                class="focus-ring flex w-full items-center gap-2 rounded-md px-2 py-2 text-start hover:bg-[var(--color-hover)]"
                @click="selectFile(path)"
              >
                <FileText :size="14" class="shrink-0 text-[var(--color-fg-muted)]" />
                <span class="truncate text-sm text-[var(--color-fg)]">{{ path }}</span>
              </button>
            </div>
          </template>

          <div
            v-else-if="query.trim()"
            class="py-8 text-center text-sm text-[var(--color-fg-subtle)]"
          >
            {{ $t('palette.search.noResults') }}
          </div>

          <div v-else class="px-3 py-2 text-center text-[11px] text-[var(--color-fg-subtle)]">
            {{ $t('palette.search.hint') }}
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
