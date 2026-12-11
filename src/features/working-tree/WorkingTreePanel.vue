<script setup lang="ts">
import { computed, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useI18n } from 'vue-i18n'
import { Splitpanes, Pane, type SplitpanesResizedPayload } from 'splitpanes'
import { Archive, CheckCheck, ChevronRight, Loader2, Minus, Plus, Trash2, X } from '@lucide/vue'
import IconButton from '@/components/ui/IconButton.vue'
import { useProcessingLock } from '@/composables/useProcessingLock'
import FileList from './FileList.vue'
import CommitDetailHeader from './CommitDetailHeader.vue'
import CompareDetailHeader from './CompareDetailHeader.vue'
import MultiCommitDetailHeader from './MultiCommitDetailHeader.vue'
import FileListViewToggle from './FileListViewToggle.vue'
import { multiCommitRange } from '@/lib/graph/multiCommitRange'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { useSelectionStore } from '@/stores/selection'
import { useUiStore } from '@/stores/ui'
import CommitBox from './CommitBox.vue'
import OperationPanel from '@/features/conflicts/OperationPanel.vue'

const repo = useRepositoryStore()
const { processing, lock } = useProcessingLock()
const diffStore = useRepoDiffStore()
const selection = useSelectionStore()
const ui = useUiStore()
const { t } = useI18n()
const { selectedSha, selectedShas, selectedStash, compareRange, isCompareMode } =
  storeToRefs(selection)
const { workingTreeChangesSize } = storeToRefs(ui)

const unstaged = computed(() => repo.unstagedFiles)
const staged = computed(() => repo.stagedFiles)
const conflicts = computed(() => repo.conflictedFiles)
const selectedCommits = computed(() => {
  const shas = new Set(selectedShas.value)
  if (shas.size < 2) return []
  // Graph order is newest first, matching the sidebar's commit cards.
  return repo.commits.filter((commit) => shas.has(commit.sha))
})
const multiRange = computed(() => multiCommitRange(selectedCommits.value))
const viewingMultiple = computed(() => !isCompareMode.value && multiRange.value != null)
const viewingCommit = computed(
  () => Boolean(selectedSha.value) && !isCompareMode.value && !viewingMultiple.value,
)
const viewingCompare = computed(() => isCompareMode.value && compareRange.value != null)
const viewingStash = computed(
  () => selectedStash.value != null && !selectedSha.value && !isCompareMode.value,
)
const selectedCommit = computed(() =>
  selectedSha.value ? repo.commits.find((c) => c.sha === selectedSha.value) : undefined,
)
const selectedStashEntry = computed(() =>
  selectedStash.value != null
    ? repo.stashes.find((s) => s.id === selectedStash.value)
    : undefined,
)
const selectedStashLabel = computed(() =>
  selectedStashEntry.value?.branch
    ? t('workingTree.stash.wipOn', { branch: selectedStashEntry.value.branch })
    : t('workingTree.stash.wip'),
)
const showWorkingTree = computed(
  () => !selectedSha.value && selectedStash.value == null && !isCompareMode.value,
)
const compareFiles = computed(() => diffStore.compareFiles)
const commitFiles = computed(() => diffStore.commitFiles)

function summarizeFiles(files: { additions: number; deletions: number }[]): {
  count: number
  additions: number
  deletions: number
} {
  let additions = 0
  let deletions = 0
  for (const f of files) {
    additions += f.additions
    deletions += f.deletions
  }
  return { count: files.length, additions, deletions }
}

const commitFileStats = computed(() => summarizeFiles(commitFiles.value))
const compareFileStats = computed(() => summarizeFiles(compareFiles.value))

const workingTreeStagedSize = computed(() => 100 - workingTreeChangesSize.value)

const changedFileCount = computed(() => new Set(repo.workingTree.map((f) => f.path)).size)
const branchName = computed(() => repo.currentBranch?.name ?? '—')
const changesSummary = computed(() =>
  t('workingTree.changes.summary', {
    count: changedFileCount.value,
    branch: branchName.value,
  }),
)
const canDiscardAll = computed(() => changedFileCount.value > 0 && conflicts.value.length === 0)

const commitEmptyMessage = computed(() => t('workingTree.state.noFilesInCommit'))

const selectedFiles = computed(() => diffStore.selectedFiles)
const selectedFileCount = computed(() => selectedFiles.value.length)
const stageableSelectedCount = computed(
  () => selectedFiles.value.filter((f) => !f.staged && f.status !== 'conflicted').length,
)
const unstageableSelectedCount = computed(
  () => selectedFiles.value.filter((f) => f.staged).length,
)
const discardableSelectedCount = computed(
  () => selectedFiles.value.filter((f) => f.status !== 'conflicted').length,
)
const stashableSelectedCount = discardableSelectedCount

function discardAllChanges(): void {
  void repo.discardAllChanges()
}
const compareEmptyMessage = computed(() => t('workingTree.state.noChangesBetweenCommits'))

function onWorkingTreeResized(payload: SplitpanesResizedPayload): void {
  const size = payload.panes[0]?.size
  if (size != null) ui.setWorkingTreeChangesSize(size)
}

function exitCompare(): void {
  selection.clearCompare()
}

function exitStash(): void {
  selection.selectStash(null)
}

watch(
  [selectedShas, selectedSha, compareRange],
  () => {
    if (isCompareMode.value && compareRange.value) {
      void diffStore.loadCompareFiles(compareRange.value.fromSha, compareRange.value.toSha)
      return
    }
    const range = multiRange.value
    if (range) {
      void diffStore.loadMultiCommitFiles(range.fromSha, range.toSha)
      return
    }
    if (selectedSha.value) void diffStore.loadCommitFiles(selectedSha.value)
    else if (selectedStash.value == null) diffStore.clearCommitFiles()
  },
  { immediate: true },
)

watch(selectedStash, (id) => {
  if (id) void diffStore.loadCommitFiles(id)
  else if (selectedSha.value == null) diffStore.clearCommitFiles()
})

// Rows move between panes after stage/unstage, so drop keys that no longer exist.
watch(
  () => repo.workingTree,
  () => diffStore.pruneFileSelection(),
)
</script>

<template>
  <aside class="flex h-full flex-col border-s border-[var(--color-border)] bg-[var(--color-panel)]">
    <template v-if="viewingCompare && compareRange">
      <CompareDetailHeader
        :range="compareRange"
        :file-count="compareFiles.length"
        @close="exitCompare"
      />

      <div class="flex min-h-0 flex-1 flex-col">
        <header
          class="flex h-9 shrink-0 items-center gap-2 px-3 text-[11px] font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase"
        >
          <span class="flex-1">{{ $t('workingTree.headers.changedFiles') }}</span>
          <span
            v-if="compareFiles.length"
            class="shrink-0 font-mono text-[10px] font-medium normal-case tracking-normal"
          >
            <span class="text-[var(--color-fg-muted)]"
              >{{ $t('common.count.files', { count: compareFileStats.count }) }}</span
            >
            <span class="text-[var(--color-fg-subtle)]"> · </span>
            <span class="text-[var(--color-success)]">+{{ compareFileStats.additions }}</span>
            <span class="ms-1 text-[var(--color-danger)]">−{{ compareFileStats.deletions }}</span>
          </span>
          <FileListViewToggle />
        </header>

        <div
          v-if="diffStore.compareFilesLoading"
          class="flex flex-1 items-center justify-center text-xs text-[var(--color-fg-subtle)]"
        >
          <Loader2 :size="16" class="me-2 animate-spin" /> {{ $t('workingTree.state.loadingFiles') }}
        </div>
        <FileList
          v-else-if="compareFiles.length"
          :key="`${compareRange.fromSha}-${compareRange.toSha}`"
          :files="compareFiles"
          readonly
        />
        <div
          v-else
          class="flex flex-1 items-center justify-center px-4 text-center text-xs text-[var(--color-fg-subtle)]"
        >
          {{ compareEmptyMessage }}
        </div>
      </div>
    </template>

    <template v-else-if="viewingMultiple && multiRange">
      <MultiCommitDetailHeader :commits="selectedCommits" :files="compareFiles" />

      <div class="flex min-h-0 flex-1 flex-col">
        <header
          class="flex h-9 shrink-0 items-center gap-2 px-3 text-[11px] font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase"
        >
          <span class="flex-1">{{ $t('workingTree.headers.files') }}</span>
          <span
            v-if="compareFiles.length"
            class="shrink-0 font-mono text-[10px] font-medium normal-case tracking-normal text-[var(--color-fg-muted)]"
          >
            {{ $t('common.count.files', { count: compareFileStats.count }) }}
          </span>
          <FileListViewToggle with-labels />
        </header>

        <div
          v-if="diffStore.compareFilesLoading"
          class="flex flex-1 items-center justify-center text-xs text-[var(--color-fg-subtle)]"
        >
          <Loader2 :size="16" class="me-2 animate-spin" /> {{ $t('workingTree.state.loadingFiles') }}
        </div>
        <FileList
          v-else-if="compareFiles.length"
          :key="`multi-${multiRange.fromSha}-${multiRange.toSha}`"
          :files="compareFiles"
          readonly
        />
        <div
          v-else
          class="flex flex-1 items-center justify-center px-4 text-center text-xs text-[var(--color-fg-subtle)]"
        >
          {{ compareEmptyMessage }}
        </div>
      </div>
    </template>

    <template v-else-if="viewingCommit">
      <CommitDetailHeader
        v-if="selectedCommit"
        :commit="selectedCommit"
        :files="commitFiles"
      />

      <div class="flex min-h-0 flex-1 flex-col">
        <header
          class="flex h-9 shrink-0 items-center gap-2 px-3 text-[11px] font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase"
        >
          <span class="flex-1">{{ $t('workingTree.headers.files') }}</span>
          <span
            v-if="commitFiles.length"
            class="shrink-0 font-mono text-[10px] font-medium normal-case tracking-normal"
          >
            <span class="text-[var(--color-fg-muted)]"
              >{{ $t('common.count.files', { count: commitFileStats.count }) }}</span
            >
            <span class="text-[var(--color-fg-subtle)]"> · </span>
            <span class="text-[var(--color-success)]">+{{ commitFileStats.additions }}</span>
            <span class="ms-1 text-[var(--color-danger)]">−{{ commitFileStats.deletions }}</span>
          </span>
          <FileListViewToggle />
        </header>

        <div
          v-if="diffStore.commitFilesLoading"
          class="flex flex-1 items-center justify-center text-xs text-[var(--color-fg-subtle)]"
        >
          <Loader2 :size="16" class="me-2 animate-spin" /> {{ $t('workingTree.state.loadingFiles') }}
        </div>
        <FileList
          v-else-if="commitFiles.length"
          :key="selectedSha ?? 'none'"
          :files="commitFiles"
          readonly
        />
        <div
          v-else
          class="flex flex-1 items-center justify-center px-4 text-center text-xs text-[var(--color-fg-subtle)]"
        >
          {{ commitEmptyMessage }}
        </div>
      </div>
    </template>

    <template v-else-if="viewingStash">
      <div class="flex shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-3 py-2.5">
        <div class="min-w-0 flex-1">
          <p class="truncate text-[13px] font-medium text-[var(--color-fg)]">
            {{ selectedStashLabel }}
          </p>
          <p class="mt-0.5 truncate font-mono text-[11px] text-[var(--color-fg-subtle)]">
            {{ selectedStash }} ·
            {{ $t('common.count.files', { count: commitFiles.length }) }}
          </p>
        </div>
        <button
          class="focus-ring flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
          :title="$t('workingTree.stash.close')"
          :aria-label="$t('workingTree.stash.close')"
          @click="exitStash"
        >
          <X :size="14" />
        </button>
      </div>

      <div class="flex min-h-0 flex-1 flex-col">
        <header
          class="flex h-9 shrink-0 items-center gap-2 px-3 text-[11px] font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase"
        >
          <span class="flex-1">{{ $t('workingTree.headers.files') }}</span>
          <span
            v-if="commitFiles.length"
            class="shrink-0 font-mono text-[10px] font-medium normal-case tracking-normal"
          >
            <span class="text-[var(--color-fg-muted)]"
              >{{ $t('common.count.files', { count: commitFileStats.count }) }}</span
            >
            <span class="text-[var(--color-fg-subtle)]"> · </span>
            <span class="text-[var(--color-success)]">+{{ commitFileStats.additions }}</span>
            <span class="ms-1 text-[var(--color-danger)]">−{{ commitFileStats.deletions }}</span>
          </span>
          <FileListViewToggle />
        </header>

        <div
          v-if="diffStore.commitFilesLoading"
          class="flex flex-1 items-center justify-center text-xs text-[var(--color-fg-subtle)]"
        >
          <Loader2 :size="16" class="me-2 animate-spin" /> {{ $t('workingTree.state.loadingFiles') }}
        </div>
        <FileList
          v-else-if="commitFiles.length"
          :key="selectedStash ?? 'none'"
          :files="commitFiles"
          readonly
        />
        <div
          v-else
          class="flex flex-1 items-center justify-center px-4 text-center text-xs text-[var(--color-fg-subtle)]"
        >
          {{ commitEmptyMessage }}
        </div>
      </div>
    </template>

    <OperationPanel v-else-if="repo.inProgressOperation" />

    <template v-else-if="showWorkingTree">
      <header
        class="flex h-9 shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-2"
      >
        <IconButton
          :icon="Trash2"
          :label="$t('workingTree.actions.discardAll')"
          danger
          tooltip-side="left"
          :disabled="!canDiscardAll || processing"
          :busy="repo.busyAction === 'discard-all'"
          @click="discardAllChanges"
        />
        <p class="min-w-0 flex-1 truncate text-[12px] text-[var(--color-fg-muted)]">
          {{ changesSummary }}
        </p>
        <FileListViewToggle />
      </header>

      <div
        v-if="selectedFileCount > 1"
        v-bind="lock"
        class="flex shrink-0 items-center gap-1 border-b border-[var(--color-border)] bg-[var(--color-hover)] px-2 py-1"
      >
        <span class="shrink-0 text-[11px] font-medium text-[var(--color-fg)]">
          {{ $t('workingTree.actions.selectedCount', { count: selectedFileCount }) }}
        </span>
        <button
          v-if="stageableSelectedCount"
          class="focus-ring flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-success)] hover:bg-[var(--color-success)]/10"
          @click="repo.stageSelectedFiles()"
        >
          <Plus :size="13" /> {{ $t('workingTree.actions.stage') }}
        </button>
        <button
          v-if="unstageableSelectedCount"
          class="focus-ring flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-fg-muted)] hover:bg-[var(--color-hover)]"
          @click="repo.unstageSelectedFiles()"
        >
          <Minus :size="13" /> {{ $t('workingTree.actions.unstage') }}
        </button>
        <button
          v-if="discardableSelectedCount"
          class="focus-ring flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10"
          @click="repo.discardSelectedFiles()"
        >
          <Trash2 :size="13" /> {{ $t('workingTree.actions.discard') }}
        </button>
        <button
          v-if="stashableSelectedCount"
          class="focus-ring flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-info)] hover:bg-[var(--color-info)]/10"
          @click="repo.stashSelectedFiles()"
        >
          <Archive :size="13" /> {{ $t('workingTree.actions.stashSelected') }}
        </button>
        <button
          class="focus-ring ms-auto flex shrink-0 items-center justify-center rounded p-1 text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
          :title="$t('workingTree.actions.clearSelection')"
          :aria-label="$t('workingTree.actions.clearSelection')"
          @click="diffStore.clearFileSelection()"
        >
          <X :size="13" />
        </button>
      </div>

      <Splitpanes
        horizontal
        class="working-tree-split min-h-0 flex-1"
        @resized="onWorkingTreeResized"
      >
        <Pane :size="workingTreeChangesSize" :min-size="20">
          <div class="flex h-full min-h-0 flex-col">
            <header
              class="flex h-9 shrink-0 items-center gap-2 px-3 text-[11px] font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase"
            >
              <span class="flex-1">{{ $t('workingTree.headers.changes', { count: unstaged.length }) }}</span>
              <button
                v-if="unstaged.length"
                v-bind="lock"
                class="focus-ring flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-success)] normal-case hover:bg-[var(--color-success)]/10"
                @click="repo.stageAll()"
              >
                <CheckCheck :size="13" /> {{ $t('workingTree.actions.stageAll') }}
              </button>
            </header>
            <FileList v-if="unstaged.length" :files="unstaged" />
            <div
              v-else
              class="flex flex-1 items-center justify-center px-4 text-center text-xs text-[var(--color-fg-subtle)]"
            >
              {{ $t('workingTree.state.noUnstaged') }}
            </div>

            <div v-if="conflicts.length" class="shrink-0 border-t border-[var(--color-border)]">
              <button
                class="flex h-8 w-full items-center gap-2 px-3 text-[11px] font-semibold tracking-wide text-[var(--color-danger)] uppercase"
                @click="ui.toggleSection('conflicts')"
              >
                <ChevronRight
                  :size="13"
                  class="transition-transform"
                  :class="ui.isSectionOpen('conflicts') ? 'rotate-90' : ''"
                />
                <span class="flex-1 text-start">{{
                  $t('workingTree.headers.conflicts', { count: conflicts.length })
                }}</span>
              </button>
              <div
                v-if="ui.isSectionOpen('conflicts')"
                class="max-h-40 overflow-y-auto px-1 pb-1"
              >
                <FileList :files="conflicts" />
              </div>
            </div>
          </div>
        </Pane>

        <Pane :size="workingTreeStagedSize" :min-size="15">
          <div class="flex h-full min-h-0 flex-col">
            <header
              class="flex h-9 shrink-0 items-center gap-2 px-3 text-[11px] font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase"
            >
              <span class="flex-1">{{ $t('workingTree.headers.staged', { count: staged.length }) }}</span>
              <button
                v-if="staged.length"
                v-bind="lock"
                class="focus-ring flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-fg-muted)] normal-case hover:bg-[var(--color-hover)]"
                @click="repo.unstageAll()"
              >
                <X :size="13" /> {{ $t('workingTree.actions.unstageAll') }}
              </button>
            </header>
            <FileList v-if="staged.length" :files="staged" />
            <div
              v-else
              class="flex flex-1 items-center justify-center px-4 text-center text-xs text-[var(--color-fg-subtle)]"
            >
              {{ $t('workingTree.state.nothingStaged') }}
            </div>
          </div>
        </Pane>
      </Splitpanes>

      <CommitBox />
    </template>
  </aside>
</template>
