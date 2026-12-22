<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArchiveRestore,
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  Check,
  ChevronDown,
  Cherry,
  CloudDownload,
  Command,
  FolderGit2,
  GitBranch,
  GitMerge,
  Inbox,
  ListTree,
  Loader2,
  MoreHorizontal,
  RotateCcw,
  RotateCw,
  Redo2,
  Undo2,
  Search,
  Spline,
  Terminal,
  Workflow,
  X,
} from '@lucide/vue'
import IconButton from '@/components/ui/IconButton.vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import SearchablePicker, { type PickerOption } from '@/components/ui/SearchablePicker.vue'
import { MENU_ITEM_CLASS, type MenuItem } from '@/components/ui/menu'
import { useRepoMenu } from '@/features/toolbar/useRepoMenu'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoTabsStore } from '@/stores/repoTabs'
import { preloadTabInBackground } from '@/stores/repo/tabPreload'
import { useInteractiveRebaseStore } from '@/stores/interactiveRebase'
import { useSelectionStore } from '@/stores/selection'
import { useTerminalStore } from '@/stores/terminal'
import { useUiStore } from '@/stores/ui'
import type { GitActionKind } from '@/types/git'
import { isLinkedWorktree, repositoryTabPath } from '@/lib/git/worktree'
import { useProcessingLock } from '@/composables/useProcessingLock'
import { formatBindings } from '@/lib/keybindings'
import type { PullDefault } from '@/lib/preferences'

const repo = useRepositoryStore()
const { lock } = useProcessingLock()
const tabsStore = useRepoTabsStore()
const { newTabMenu } = useRepoMenu()
const selection = useSelectionStore()
const interactiveRebase = useInteractiveRebaseStore()
const terminalStore = useTerminalStore()
const ui = useUiStore()
const { t } = useI18n()

const undoShortcut = computed(() => formatBindings(ui.keybindings.undo))
const redoShortcut = computed(() => formatBindings(ui.keybindings.redo))
const pullShortcut = computed(() => formatBindings(ui.keybindings.pull))
const pushShortcut = computed(() => formatBindings(ui.keybindings.push))
const paletteShortcut = computed(() => formatBindings(ui.keybindings.commandPalette))
const searchShortcut = computed(() => formatBindings(ui.keybindings.globalSearch))
const terminalShortcut = computed(() => formatBindings(ui.keybindings.openTerminal))
const refreshShortcut = computed(() => formatBindings(ui.keybindings.refresh))

function run(kind: GitActionKind, target?: string): void {
  void repo.runAction({ kind, target })
}

const isBusy = (kind: GitActionKind): boolean => repo.busyAction === kind

const PULL_DEFAULT_OPTIONS: { value: PullDefault; labelKey: string }[] = [
  { value: 'fetch-all', labelKey: 'shell.toolbar.fetchAll' },
  { value: 'ff', labelKey: 'shell.toolbar.pullFf' },
  { value: 'ff-only', labelKey: 'shell.toolbar.pullFfOnly' },
  { value: 'rebase', labelKey: 'shell.toolbar.pullRebase' },
]

const pullDefaultLabel = computed(
  () =>
    PULL_DEFAULT_OPTIONS.find((option) => option.value === ui.pullDefault)?.labelKey ??
    'shell.toolbar.pull',
)

const pullLabel = computed(() => t(pullDefaultLabel.value))

const pullBusy = computed(() => isBusy('pull') || isBusy('fetch-all'))

/** The split button runs the selected default pull/fetch operation. */
function runPull(): void {
  void repo.runPullDefault()
}

const pullMenu = computed<MenuItem[]>(() => [
  { heading: true, label: t('shell.toolbar.pullModeHint') },
  ...PULL_DEFAULT_OPTIONS.map((option) => ({
    label: t(option.labelKey),
    checked: ui.pullDefault === option.value,
    radioTitle: t('shell.toolbar.setAsDefault'),
    onSetDefault: () => ui.setPullDefault(option.value),
    onSelect: () => void repo.runPullMode(option.value),
  })),
])

const branchSwitching = computed(() => repo.branchSwitching)

/** Whether the open checkout is a linked worktree, shown above the branch name. */
const isWorktreeCheckout = computed(() =>
  isLinkedWorktree(repo.repository?.path, repo.worktrees),
)

const checkoutKindLabel = computed(() =>
  isWorktreeCheckout.value ? t('common.labels.worktree') : t('common.labels.branch'),
)

/** Repository name stays the tab's even when a worktree checkout is open. */
const repositoryName = computed(
  () => tabsStore.activeTab?.alias ?? tabsStore.activeTab?.name ?? repo.repository?.name,
)

/** Leaves the worktree and returns to the repository's main checkout. */
function closeWorktree(): void {
  const path = repo.repository?.path
  if (!path) return
  void repo.switchRepository(repositoryTabPath(path, repo.worktrees))
}

const repoPickerOptions = computed<PickerOption[]>(() =>
  tabsStore.tabs.map((tab) => ({
    value: tab.path,
    label: tab.alias ?? tab.name,
    icon: tab.path === tabsStore.activePath ? Check : FolderGit2,
    onHover: () => void preloadTabInBackground(tab.path),
  })),
)

/** Repository actions that are not tabs, kept from the old repository menu. */
const repoPickerActions = computed<MenuItem[]>(() => [
  ...newTabMenu.value,
  { label: t('shell.newTab.closeRepository'), onSelect: () => void repo.closeRepository() },
])

const branchPickerOptions = computed<PickerOption[]>(() =>
  [...repo.localBranches]
    .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent))
    .map((branch) => ({
      value: branch.name,
      label: branch.name,
      icon: branch.isCurrent ? Check : GitBranch,
    })),
)

const remoteMenu = computed<MenuItem[]>(() => {
  const items: MenuItem[] = []
  if (ui.isAdvanced) {
    items.push(
      { label: t('shell.toolbar.sync'), icon: ArrowDownUp, onSelect: () => run('sync') },
      { separator: true },
    )
  }
  items.push(
    { label: t('shell.toolbar.fetchAll'), icon: CloudDownload, onSelect: () => run('fetch-all') },
    { label: t('shell.toolbar.pruneRemotes'), onSelect: () => run('prune') },
    { label: t('shell.toolbar.pushTags'), onSelect: () => run('push-tags') },
  )
  return items
})

const mergeMenu = computed<MenuItem[]>(() => [
  { label: t('shell.toolbar.merge'), icon: GitMerge, onSelect: () => repo.mergeBranch() },
  {
    label: t('shell.toolbar.squashMerge'),
    icon: GitMerge,
    shortcut: '--squash',
    onSelect: () => repo.mergeBranch('squash'),
  },
])

const workflowMenu = computed<MenuItem[]>(() => [
  {
    label: t('shell.toolbar.startBisect'),
    disabled: repo.inProgressOperation,
    onSelect: () => void repo.startBisect(),
  },
  { separator: true },
  { label: t('shell.toolbar.lfsTrack'), onSelect: () => void repo.lfsTrack() },
  { label: t('shell.toolbar.lfsUntrack'), onSelect: () => void repo.lfsUntrack() },
  { label: t('shell.toolbar.lfsPrune'), onSelect: () => void repo.lfsPrune() },
])

const moreMenu = computed<MenuItem[]>(() => {
  const items: MenuItem[] = []
  if (ui.isAdvanced) {
    items.push({
      label: t('shell.toolbar.cherryPick'),
      icon: Cherry,
      onSelect: () => {
        if (selection.selectedShas.length > 1) {
          interactiveRebase.openCherryPick(selection.selectedShas)
          return
        }
        void repo.cherryPickCommit(selection.selectedSha ?? undefined)
      },
    })
  }
  items.push({ label: t('shell.toolbar.merge'), icon: GitMerge, children: mergeMenu.value })
  if (ui.isAdvanced) {
    items.push({ label: t('shell.toolbar.rebase'), icon: Spline, onSelect: () => repo.rebaseOnto() })
    items.push({
      label: t('shell.toolbar.interactiveRebase'),
      icon: ListTree,
      onSelect: () => interactiveRebase.open(),
    })
    items.push({ label: t('shell.toolbar.bisectAndLfs'), icon: Workflow, children: workflowMenu.value })
  }
  items.push({ separator: true })
  items.push({ label: t('shell.toolbar.reset'), icon: RotateCcw, onSelect: () => repo.resetTo('reset-mixed') })
  return items
})
</script>

<template>
  <header
    data-tauri-drag-region
    class="app-drag flex shrink-0 items-center gap-1 border-b border-[var(--color-border)] bg-[var(--color-panel)] select-none"
    :class="ui.compactToolbar ? 'h-12 px-1.5' : 'h-14 px-2'"
  >
    <div class="app-no-drag flex shrink-0 items-center gap-2">
      <SearchablePicker
        :options="repoPickerOptions"
        :model-value="tabsStore.activePath ?? undefined"
        :empty-label="$t('shell.toolbar.noRepositoryMatches')"
        content-width="w-64"
        @select="(path) => void repo.switchRepository(path)"
      >
        <template #footer="{ close }">
          <div class="mt-1 border-t border-[var(--color-border)] pt-1">
            <button
              v-for="action in repoPickerActions"
              :key="action.label"
              type="button"
              :class="MENU_ITEM_CLASS"
              class="w-full hover:bg-[var(--color-hover)]"
              @click="close(); action.onSelect?.()"
            >
              <component v-if="action.icon" :is="action.icon" :size="15" class="shrink-0" />
              <span class="flex-1 text-start">{{ action.label }}</span>
            </button>
          </div>
        </template>
        <button
          class="app-no-drag focus-ring flex h-8 items-center gap-1.5 rounded-md text-[13px] text-[var(--color-fg-muted)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
          :class="ui.compactToolbar ? 'max-w-[190px] px-1.5' : 'max-w-[200px] px-2'"
          :title="repo.repository?.path"
        >
          <FolderGit2 :size="15" class="shrink-0 text-[var(--color-accent)]" />
          <span class="flex min-w-0 flex-col items-start leading-tight">
            <span class="lowercase text-[10px] text-[var(--color-fg-subtle)]">
              {{ $t('common.labels.repository') }}
            </span>
            <span class="max-w-[170px] truncate font-medium text-[var(--color-fg)]">
              {{ repositoryName ?? $t('common.labels.repository') }}
            </span>
          </span>
          <ChevronDown :size="14" class="shrink-0 text-[var(--color-fg-subtle)]" />
        </button>
      </SearchablePicker>

      <div class="h-5 w-px bg-[var(--color-border)]" />

      <SearchablePicker
        :options="branchPickerOptions"
        :model-value="repo.currentBranch?.name"
        :empty-label="$t('shell.toolbar.noBranchMatches')"
        :disabled="branchSwitching"
        content-width="w-72"
        @select="repo.checkoutBranch"
      >
        <button
          class="app-no-drag focus-ring flex h-8 items-center rounded-md text-[13px] text-[var(--color-fg-muted)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
          :class="ui.compactToolbar ? 'gap-1.5 px-1.5' : 'gap-2 px-2'"
          :disabled="branchSwitching"
        >
          <Loader2 v-if="branchSwitching" :size="15" class="animate-spin" />
          <GitBranch v-else :size="15" class="shrink-0" />
          <span class="flex min-w-0 flex-col items-start leading-tight">
            <span class="lowercase text-[10px] text-[var(--color-fg-subtle)]">
              {{ checkoutKindLabel }}
            </span>
            <span class="flex min-w-0 items-center gap-1">
              <span
                v-if="isWorktreeCheckout"
                role="button"
                tabindex="0"
                class="focus-ring flex h-4 w-4 shrink-0 items-center justify-center rounded-sm text-[var(--color-fg-subtle)] hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
                :aria-label="$t('common.labels.closeWorktree')"
                :title="$t('common.labels.closeWorktree')"
                @click.stop="closeWorktree"
                @keydown.enter.stop="closeWorktree"
                @keydown.space.stop="closeWorktree"
              >
                <X :size="11" />
              </span>
              <span class="max-w-[220px] truncate font-medium text-[var(--color-fg)]">
                {{ repo.currentBranch?.name ?? '—' }}
              </span>
            </span>
          </span>
          <ChevronDown :size="14" class="shrink-0 text-[var(--color-fg-subtle)]" />
        </button>
      </SearchablePicker>
    </div>

    <div data-tauri-drag-region class="app-drag min-w-2 flex-1 self-stretch" />

    <div v-bind="lock" class="app-no-drag flex shrink-0 items-center gap-0.5">
      <IconButton
        :caption="$t('shell.toolbar.undo')"
        :compact="ui.compactToolbar"
        :icon="Undo2"
        :label="repo.undoTooltip"
        :shortcut="undoShortcut"
        :disabled="!repo.canUndo"
        :busy="isBusy('undo')"
        @click="run('undo')"
      />
      <IconButton
        :caption="$t('shell.toolbar.redo')"
        :compact="ui.compactToolbar"
        :icon="Redo2"
        :label="repo.redoTooltip"
        :shortcut="redoShortcut"
        :disabled="!repo.canRedo"
        :busy="isBusy('redo')"
        @click="run('redo')"
      />

      <div
        class="w-px bg-[var(--color-border)]"
        :class="ui.compactToolbar ? 'mx-0.5 h-5' : 'mx-1 h-6'"
      />

      <div
        class="flex items-center [&:hover>button]:rounded-none [&:hover>button]:bg-[var(--color-hover)] [&:hover>button]:text-[var(--color-fg)]"
      >
        <IconButton
          :caption="$t('shell.toolbar.pull')"
          :compact="ui.compactToolbar"
          :icon="ArrowDown"
          :label="pullLabel"
          :shortcut="pullShortcut"
          :busy="pullBusy"
          @click="runPull()"
        />
        <DropdownMenu :items="pullMenu" align="start" :align-offset="-36">
          <button
            type="button"
            class="app-no-drag focus-ring flex w-4 items-center justify-center text-[var(--color-fg-subtle)] transition-colors"
            :class="ui.compactToolbar ? 'h-9' : 'h-10'"
            :aria-label="$t('shell.toolbar.pullOptions')"
            :title="$t('shell.toolbar.pullOptions')"
          >
            <ChevronDown :size="12" />
          </button>
        </DropdownMenu>
      </div>
      <IconButton :caption="$t('shell.toolbar.push')" :compact="ui.compactToolbar" :icon="ArrowUp" :label="$t('shell.toolbar.push')" :shortcut="pushShortcut" :busy="isBusy('push')" @click="run('push')" />
      <IconButton :caption="$t('shell.toolbar.fetch')" :compact="ui.compactToolbar" :icon="CloudDownload" :label="$t('shell.toolbar.fetch')" :busy="isBusy('fetch')" @click="run('fetch')" />
      <DropdownMenu :items="remoteMenu" align="start">
        <IconButton :caption="$t('shell.toolbar.captionRemote')" :compact="ui.compactToolbar" :icon="MoreHorizontal" :label="$t('shell.toolbar.moreRemote')" />
      </DropdownMenu>

      <div
        class="w-px bg-[var(--color-border)]"
        :class="ui.compactToolbar ? 'mx-0.5 h-5' : 'mx-1 h-6'"
      />

      <template v-if="ui.isAdvanced">
        <IconButton :caption="$t('shell.toolbar.stash')" :compact="ui.compactToolbar" :icon="Inbox" :label="$t('shell.toolbar.stash')" @click="repo.stashChanges()" />
        <IconButton :caption="$t('shell.toolbar.captionPopStash')" :compact="ui.compactToolbar" :icon="ArchiveRestore" :label="$t('shell.toolbar.popStash')" @click="run('pop-stash')" />
        <div
          class="w-px bg-[var(--color-border)]"
          :class="ui.compactToolbar ? 'mx-0.5 h-5' : 'mx-1 h-6'"
        />
      </template>

      <DropdownMenu :items="moreMenu" align="end">
        <IconButton :caption="$t('shell.toolbar.captionMore')" :compact="ui.compactToolbar" :icon="MoreHorizontal" :label="$t('shell.toolbar.more')" />
      </DropdownMenu>
    </div>

    <div data-tauri-drag-region class="app-drag min-w-2 flex-1 self-stretch" />

    <div v-bind="lock" class="app-no-drag flex shrink-0 items-center gap-0.5">
      <IconButton :caption="$t('shell.toolbar.captionCommand')" :compact="ui.compactToolbar" :icon="Command" :label="$t('shell.toolbar.commandPalette')" :shortcut="paletteShortcut" @click="ui.toggleCommandPalette()" />
      <IconButton :caption="$t('shell.toolbar.search')" :compact="ui.compactToolbar" :icon="Search" :label="$t('shell.toolbar.search')" :shortcut="searchShortcut" @click="repo.openSearch()" />
      <IconButton
        v-if="ui.isAdvanced"
        :caption="$t('shell.toolbar.captionTerminal')"
        :compact="ui.compactToolbar"
        :icon="Terminal"
        :label="$t('shell.toolbar.openTerminal')"
        :shortcut="terminalShortcut"
        @click="terminalStore.toggle()"
      />
      <IconButton :caption="$t('shell.toolbar.refresh')" :compact="ui.compactToolbar" :icon="RotateCw" :label="$t('shell.toolbar.refresh')" :shortcut="refreshShortcut" :busy="isBusy('refresh')" @click="run('refresh')" />
    </div>
  </header>
</template>
