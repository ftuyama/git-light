<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowDown, ArrowUp, Columns2, List, Loader2, Pilcrow, Rows3, Settings2, UserSearch, X } from '@lucide/vue'
import type { ImagePreviewRequest } from '@shared/git/models'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { useRepositoryStore } from '@/stores/repository'
import { useUiStore } from '@/stores/ui'
import type { WorkingTreeFile } from '@/types/git'
import { isImagePath } from '@/lib/imageFiles'
import Tooltip from '@/components/ui/Tooltip.vue'
import SplitDiffView from './SplitDiffView.vue'
import UnifiedDiffView from './UnifiedDiffView.vue'
import ImageDiffView from './ImageDiffView.vue'
import WordWrapIcon from './WordWrapIcon.vue'

const diffStore = useRepoDiffStore()
const ui = useUiStore()
const repository = useRepositoryStore()

const diff = computed(() => diffStore.diff)

const isImageDiff = computed(() => Boolean(diff.value?.binary && isImagePath(diff.value.path)))

/** Methods both text diff views expose so the toolbar can scroll between changes. */
interface DiffChangeNavigator {
  navigateChange: (direction: 1 | -1) => void
}

const diffViewRef = ref<DiffChangeNavigator | null>(null)

function navigateChange(direction: 1 | -1): void {
  diffViewRef.value?.navigateChange(direction)
}

/** Row backing the open diff, preferring the side (staged/worktree) on screen. */
const selectedFile = computed<WorkingTreeFile | null>(() => {
  const path = diffStore.selectedFilePath
  if (!path) return null
  const staged = diffStore.selectedFileStaged ?? false
  return (
    repository.workingTree.find((f) => f.path === path && f.staged === staged) ??
    repository.workingTree.find((f) => f.path === path) ??
    null
  )
})

/** Commits and comparisons are read-only, so only working-tree rows can toggle. */
const canToggleStage = computed(() => {
  const file = selectedFile.value
  if (!file || file.status === 'conflicted') return false
  const { source } = diffStore.fileSourceForPath(file.path)
  return source === 'worktree' || source === 'index'
})

const imageRequest = computed<ImagePreviewRequest | null>(() => {
  const path = diffStore.selectedFilePath
  if (!path || !isImageDiff.value) return null
  const req = diffStore.diffRequestForPath(path) as ImagePreviewRequest & { ignoreWhitespace?: boolean }
  return { path: req.path, source: req.source, sha: req.sha, toSha: req.toSha }
})

function toggleIgnoreWhitespace(value: boolean): void {
  ui.setIgnoreWhitespace(value)
  if (diffStore.selectedFilePath) {
    void diffStore.loadDiff(diffStore.selectedFilePath)
  }
}
</script>

<template>
  <section
    v-if="diffStore.selectedFilePath"
    class="flex h-full min-h-0 w-full flex-1 flex-col bg-[var(--color-app)]"
  >
    <header
      class="flex h-8 shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-3 text-[11px] font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase"
    >
      <span class="flex-1 truncate normal-case">{{ diffStore.selectedFilePath }}</span>
      <span
        v-if="diff?.encoding"
        class="shrink-0 font-mono text-[10px] font-normal normal-case text-[var(--color-fg-subtle)]"
      >
        {{ diff.encoding }}
      </span>
      <button
        v-if="canToggleStage && selectedFile"
        type="button"
        class="focus-ring shrink-0 rounded border px-2 py-0.5 text-[11px] font-medium normal-case transition-colors"
        :class="selectedFile.staged
          ? 'border-[var(--color-border)] text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)]'
          : 'border-[var(--color-success)]/60 text-[var(--color-success)] hover:bg-[var(--color-success)]/10'"
        @click="repository.toggleStaged(selectedFile.id)"
      >
        {{ selectedFile.staged ? $t('workingTree.fileMenu.unstageFile') : $t('workingTree.fileMenu.stageFile') }}
      </button>
      <Tooltip :label="$t('diff.panel.closeFile')">
        <button
          type="button"
          class="focus-ring rounded p-1 text-[var(--color-fg-subtle)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
          :aria-label="$t('diff.panel.closeFile')"
          @click="diffStore.selectFile(null)"
        >
          <X :size="12" class="block" />
        </button>
      </Tooltip>
    </header>
    <div
      class="grid h-8 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 border-b border-[var(--color-border)] px-3"
    >
      <span />
      <div class="flex min-w-0 items-center gap-2">
        <div class="flex items-center rounded border border-[var(--color-border)] p-0.5">
          <Tooltip :label="$t('diff.panel.diffView')">
            <button
              type="button"
              class="focus-ring flex items-center gap-1 rounded bg-[var(--color-active)] px-1.5 py-0.5 text-[10px] text-[var(--color-fg)] transition-colors"
              :aria-label="$t('diff.panel.diffView')"
              :aria-pressed="true"
            >
              <Rows3 :size="12" class="shrink-0" />
              {{ $t('diff.panel.diff') }}
            </button>
          </Tooltip>
          <Tooltip :label="$t('diff.panel.blameView')">
            <button
              type="button"
              class="focus-ring flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] transition-colors text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)]"
              :aria-label="$t('diff.panel.blameView')"
              :aria-pressed="false"
              @click="diffStore.setPanelMode('blame')"
            >
              <UserSearch :size="12" class="shrink-0" />
              {{ $t('diff.panel.blame') }}
            </button>
          </Tooltip>
        </div>
        <div
          v-if="diff && !diff.binary && !diff.tooLarge"
          class="flex items-center rounded border border-[var(--color-border)] p-0.5"
        >
          <Tooltip :label="$t('diff.panel.hunk')">
            <button
              type="button"
              class="focus-ring rounded px-1.5 py-0.5 text-[10px] transition-colors"
              :class="ui.diffViewMode === 'hunk'
                ? 'bg-[var(--color-active)] text-[var(--color-fg)]'
                : 'text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)]'"
              :aria-label="$t('diff.panel.hunk')"
              :aria-pressed="ui.diffViewMode === 'hunk'"
              @click="ui.setDiffViewMode('hunk')"
            >
              <Rows3 :size="12" class="inline" />
            </button>
          </Tooltip>
          <Tooltip :label="$t('diff.panel.inline')">
            <button
              type="button"
              class="focus-ring rounded px-1.5 py-0.5 text-[10px] transition-colors"
              :class="ui.diffViewMode === 'inline'
                ? 'bg-[var(--color-active)] text-[var(--color-fg)]'
                : 'text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)]'"
              :aria-label="$t('diff.panel.inline')"
              :aria-pressed="ui.diffViewMode === 'inline'"
              @click="ui.setDiffViewMode('inline')"
            >
              <List :size="12" class="inline" />
            </button>
          </Tooltip>
          <Tooltip :label="$t('diff.panel.split')">
            <button
              type="button"
              class="focus-ring rounded px-1.5 py-0.5 text-[10px] transition-colors"
              :class="ui.diffViewMode === 'split'
                ? 'bg-[var(--color-active)] text-[var(--color-fg)]'
                : 'text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)]'"
              :aria-label="$t('diff.panel.split')"
              :aria-pressed="ui.diffViewMode === 'split'"
              @click="ui.setDiffViewMode('split')"
            >
              <Columns2 :size="12" class="inline" />
            </button>
          </Tooltip>
        </div>
        <div
          v-if="diff && !diff.binary && !diff.tooLarge"
          class="flex items-center rounded border border-[var(--color-border)] p-0.5"
        >
          <Tooltip :label="$t('diff.panel.previousChange')">
            <button
              type="button"
              class="focus-ring rounded px-1.5 py-0.5 text-[10px] text-[var(--color-fg-subtle)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
              :aria-label="$t('diff.panel.previousChange')"
              @click="navigateChange(-1)"
            >
              <ArrowUp :size="12" class="inline" />
            </button>
          </Tooltip>
          <Tooltip :label="$t('diff.panel.nextChange')">
            <button
              type="button"
              class="focus-ring rounded px-1.5 py-0.5 text-[10px] text-[var(--color-fg-subtle)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
              :aria-label="$t('diff.panel.nextChange')"
              @click="navigateChange(1)"
            >
              <ArrowDown :size="12" class="inline" />
            </button>
          </Tooltip>
        </div>
        <div v-if="!isImageDiff" class="flex items-center rounded border border-[var(--color-border)] p-0.5">
          <Tooltip :label="$t('diff.panel.ignoreWhitespace')">
            <button
              type="button"
              class="focus-ring rounded px-1.5 py-0.5 text-[10px] transition-colors"
              :class="ui.ignoreWhitespace
                ? 'bg-[var(--color-active)] text-[var(--color-fg)]'
                : 'text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)]'"
              :aria-label="$t('diff.panel.ignoreWhitespace')"
              :aria-pressed="ui.ignoreWhitespace"
              @click="toggleIgnoreWhitespace(!ui.ignoreWhitespace)"
            >
              <Pilcrow :size="12" class="inline" />
            </button>
          </Tooltip>
          <Tooltip :label="$t('diff.panel.wordWrap')">
            <button
              type="button"
              class="focus-ring rounded px-1.5 py-0.5 text-[10px] transition-colors"
              :class="ui.editorWordWrap
                ? 'bg-[var(--color-active)] text-[var(--color-fg)]'
                : 'text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)]'"
              :aria-label="$t('diff.panel.wordWrap')"
              :aria-pressed="ui.editorWordWrap"
              @click="ui.setEditorWordWrap(!ui.editorWordWrap)"
            >
              <WordWrapIcon :size="12" />
            </button>
          </Tooltip>
        </div>
      </div>
      <div class="flex items-center justify-end gap-2">
        <span v-if="diff && !isImageDiff" class="font-mono text-[10px] text-[var(--color-fg-muted)]">
          +{{ diff.additions }} −{{ diff.deletions }}
        </span>
        <Tooltip :label="$t('settings.appearance.codeColors')">
          <button
            type="button"
            class="focus-ring rounded p-1 text-[var(--color-fg-subtle)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
            :aria-label="$t('settings.appearance.codeColors')"
            @click="ui.openSettings('settings-code-colors')"
          >
            <Settings2 :size="12" class="block" />
          </button>
        </Tooltip>
      </div>
    </div>

    <div
      v-if="diffStore.diffLoading"
      class="flex flex-1 items-center justify-center text-xs text-[var(--color-fg-subtle)]"
    >
      <Loader2 :size="16" class="me-2 animate-spin" />
      {{ $t('diff.panel.loading') }}
    </div>

    <template v-else>
      <div
        v-if="diff?.tooLarge"
        class="flex flex-1 items-center justify-center px-4 text-center text-xs text-[var(--color-fg-subtle)]"
      >
        {{ $t('diff.panel.tooLarge') }}
      </div>

      <div
        v-else-if="diff?.binary && isImageDiff && imageRequest"
        class="flex min-h-0 flex-1 flex-col"
      >
        <ImageDiffView :key="imageRequest.path + imageRequest.source + (imageRequest.sha ?? '') + (imageRequest.toSha ?? '')" :request="imageRequest" />
      </div>

      <div
        v-else-if="diff?.binary"
        class="flex flex-1 items-center justify-center px-4 text-center text-xs text-[var(--color-fg-subtle)]"
      >
        {{ $t('diff.panel.binary') }}
      </div>

      <UnifiedDiffView
        v-else-if="diff && ui.diffViewMode !== 'split'"
        ref="diffViewRef"
        :diff="diff"
        :full="ui.diffViewMode === 'inline'"
      />
      <SplitDiffView v-else-if="diff" ref="diffViewRef" :diff="diff" :full="ui.diffViewMode === 'split'" />
    </template>
  </section>
</template>
