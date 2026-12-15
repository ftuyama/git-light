<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { Splitpanes, Pane, type SplitpanesResizePayload, type SplitpanesResizedPayload } from 'splitpanes'
import { TooltipProvider } from 'reka-ui'
import { storeToRefs } from 'pinia'
import Toolbar from '@/features/toolbar/Toolbar.vue'
import RepoTabs from '@/features/toolbar/RepoTabs.vue'
import BranchSidebar from '@/features/branch-sidebar/BranchSidebar.vue'
import BranchIntegrateMenu from '@/features/branch-sidebar/BranchIntegrateMenu.vue'
import CommitGraph from '@/features/commit-graph/CommitGraph.vue'
import WorkingTreePanel from '@/features/working-tree/WorkingTreePanel.vue'

const loadConflictWorkspace = () => import('@/features/conflicts/ConflictWorkspace.vue')
const ConflictWorkspace = defineAsyncComponent(loadConflictWorkspace)
import StatusBar from '@/features/status-bar/StatusBar.vue'
import SidebarRail from '@/features/layout/SidebarRail.vue'
import ToastViewport from '@/features/layout/ToastViewport.vue'
import AlertBar from '@/features/layout/AlertBar.vue'
import StartupView from '@/features/startup/StartupView.vue'
import RestoreSplash from '@/features/startup/RestoreSplash.vue'
import RepoLoadingSkeleton from '@/features/layout/RepoLoadingSkeleton.vue'
import PromptHost from '@/features/layout/PromptHost.vue'
import CommandPalette from '@/features/palette/CommandPalette.vue'
import SearchOverlay from '@/features/search/SearchOverlay.vue'
import FileHistoryDialog from '@/features/working-tree/FileHistoryDialog.vue'
import GitOutputDrawer from '@/features/layout/GitOutputDrawer.vue'
import InteractiveRebaseDialog from '@/features/rebase/InteractiveRebaseDialog.vue'
import AppSettingsDialog from '@/features/settings/AppSettingsDialog.vue'
import AboutDialog from '@/features/about/AboutDialog.vue'
import BlameOverlay from '@/features/diff/BlameOverlay.vue'
import {
  LEFT_SIDEBAR_COLLAPSE_SIZE,
  LEFT_SIDEBAR_SIZE_MAX,
  RIGHT_SIDEBAR_COLLAPSE_SIZE,
  RIGHT_SIDEBAR_SIZE_MAX,
  shouldShowLeftSidebarCollapseHint,
  shouldShowRightSidebarCollapseHint,
} from '@/lib/preferences'
import { useUiStore } from '@/stores/ui'
import { useSelectionStore } from '@/stores/selection'
import { useRepositoryStore } from '@/stores/repository'
import { useRepoDiffStore } from '@/stores/repoDiff'
import { useRepoTabsStore } from '@/stores/repoTabs'
import { useTerminalStore } from '@/stores/terminal'
import {
  closeActiveRepositoryTab as closeActiveTab,
  reopenClosedRepositoryTab as reopenTab,
  switchToRepositoryTab as switchToTab,
} from '@/composables/useRepoActions'
import { useKeyboardShortcuts, type ShortcutHandler } from '@/composables/useKeyboardShortcuts'
import { COMMAND_META, type CommandId } from '@/lib/keybindings'
import { sameRepoPath } from '@/lib/git/repoPath'
import { warmHighlighter, warmHighlighterLanguage } from '@/lib/diff/highlight'
import { guessLanguage } from '@shared/diff/guessLanguage'
import { useDelayedFlag } from '@/composables/useDelayedFlag'
import { sortFilesForDisplay } from '@/features/working-tree/fileStatus'
import { fileNavTargetIndex, selectedFileIndex } from '@/features/working-tree/fileNavigation'
import type { WorkingTreeFile } from '@/types/git'

const ui = useUiStore()
const repo = useRepositoryStore()
const selection = useSelectionStore()
const diffStore = useRepoDiffStore()
const tabsStore = useRepoTabsStore()
const terminalStore = useTerminalStore()
const { leftSize, rightSize, leftCollapsed, rightCollapsed, rightHidden, leftCollapseHint, rightCollapseHint, suppressPaneAnimation } =
  storeToRefs(ui)
const { screen, pendingRepoPath, pendingRepoHeavy } = storeToRefs(repo)

const branchSidebar = ref<InstanceType<typeof BranchSidebar>>()

const presentPanes = computed(() => {
  const keys: ('left' | 'center' | 'right')[] = []
  if (!leftCollapsed.value) keys.push('left')
  keys.push('center')
  if (!rightCollapsed.value && !rightHidden.value) keys.push('right')
  return keys
})

const rightPaneVisible = computed(() => !rightCollapsed.value && !rightHidden.value)

const centerSize = computed(
  () =>
    100 -
    (leftCollapsed.value ? 0 : leftSize.value) -
    (rightPaneVisible.value ? rightSize.value : 0),
)

const showConflictWorkspace = computed(
  () => diffStore.selectedFileIsConflicted && diffStore.panelMode !== 'blame',
)

// Conflicts are known from the snapshot before any file is clicked: fetch the
// workspace chunk, compile the grammars that file needs and warm the first
// conflict payload while the user picks a file.
let conflictWorkspaceReady: Promise<void> | null = null
const warmedConflictPaths = new Set<string>()
const warmedHighlightLanguages = new Set<string>()

function warmConflictSurfaces(paths: string[]): void {
  if (!paths.length) return
  void import('@/features/conflicts/language')
    .then(({ preloadConflictLanguages }) => preloadConflictLanguages(paths))
    .catch(() => {})
  void diffStore.prefetchConflict(paths[0])
}

function warmConflictWorkspace(paths: string[]): void {
  const newPaths = paths.filter((path) => !warmedConflictPaths.has(path))
  if (!newPaths.length && conflictWorkspaceReady) return
  for (const path of newPaths) warmedConflictPaths.add(path)
  const newLanguages = [...new Set(newPaths.map(guessLanguage))].filter(
    (language) => !warmedHighlightLanguages.has(language),
  )
  for (const language of newLanguages) warmedHighlightLanguages.add(language)

  if (!conflictWorkspaceReady) {
    const loading = loadConflictWorkspace().then(() => {
      window.setTimeout(() => {
        warmHighlighter()
        for (const language of newLanguages) warmHighlighterLanguage(language)
        warmConflictSurfaces(newPaths)
      }, 0)
    })
    conflictWorkspaceReady = loading
    void loading.catch(() => {
      if (conflictWorkspaceReady === loading) conflictWorkspaceReady = null
      warmedConflictPaths.clear()
      warmedHighlightLanguages.clear()
    })
    return
  }

  void conflictWorkspaceReady.then(
    () => {
      window.setTimeout(() => {
        for (const language of newLanguages) warmHighlighterLanguage(language)
        warmConflictSurfaces(newPaths)
      }, 0)
    },
    () => {},
  )
}

watch(
  () => repo.conflictedFiles.map((file) => file.path).join('\u0000'),
  (joined) => {
    if (joined) warmConflictWorkspace(joined.split('\u0000'))
  },
  { immediate: true },
)

const showBlameOverlay = computed(
  () => diffStore.panelMode === 'blame' && Boolean(diffStore.selectedFilePath),
)

/**
 * A cold tab switch keeps the outgoing repository in the store until the new
 * snapshot lands, so cover the panes with a skeleton for that round-trip — but
 * only once it has been slow enough to notice, or fast switches would flash
 * (see `useDelayedFlag`).
 *
 * A *heavy* cached switch (`pendingRepoHeavy`: thousands of sidebar rows) is
 * different: the store raises the skeleton one frame before it paints, and the
 * paint itself is what blocks, so waiting out the delay would mean the skeleton
 * never reaches the screen.
 */
const showColdSkeleton = useDelayedFlag(
  computed(() => pendingRepoPath.value !== null && !pendingRepoHeavy.value),
)

const showRepoSwitchSkeleton = computed(
  () => pendingRepoHeavy.value || showColdSkeleton.value,
)

const switchingRepoName = computed(() => {
  const path = pendingRepoPath.value
  if (!path) return undefined
  return (
    tabsStore.tabs.find((tab) => sameRepoPath(tab.path, path))?.name ??
    path.split('/').filter(Boolean).pop() ??
    path
  )
})

const isFileDiffActive = computed(() => diffStore.selectedFilePath !== null)

let paneInstantTimer: ReturnType<typeof setTimeout> | undefined

watch(isFileDiffActive, (active, previous) => {
  if (active && !previous) ui.autoCollapseLeftForDiff()
  else if (!active && previous) ui.restoreLeftAfterDiff()
})

// Keep the instant-snap class for one paint cycle past the 0.2s splitpanes
// width transition, then let manual toggles animate again.
watch(
  () => ui.suppressPaneAnimation,
  (active) => {
    if (!active) return
    clearTimeout(paneInstantTimer)
    paneInstantTimer = setTimeout(() => {
      ui.suppressPaneAnimation = false
    }, 250)
  },
)

function onResize(payload: SplitpanesResizePayload): void {
  presentPanes.value.forEach((key, index) => {
    const size = payload.panes[index]?.size
    if (size == null) return
    if (key === 'left') {
      ui.setLeftCollapseHint(shouldShowLeftSidebarCollapseHint(size, leftSize.value))
    }
    if (key === 'right') {
      ui.setRightCollapseHint(shouldShowRightSidebarCollapseHint(size, rightSize.value))
    }
  })
}

function onResized(payload: SplitpanesResizedPayload): void {
  ui.clearSidebarCollapseHints()
  presentPanes.value.forEach((key, index) => {
    const size = payload.panes[index]?.size
    if (size == null) return
    if (key === 'left') ui.setLeftSize(size)
    if (key === 'right') ui.setRightSize(size)
  })
}

/**
 * Files the open commit/compare/stash diff can step through. The working tree
 * keeps arrow keys for the graph; its lists are navigated while focused.
 */
function navigableFiles(): WorkingTreeFile[] {
  if (selection.compareRange || diffStore.multiCommitRange) {
    return sortFilesForDisplay(diffStore.compareFiles)
  }
  if (selection.selectedSha || selection.selectedStash) {
    return sortFilesForDisplay(diffStore.commitFiles)
  }
  return []
}

/**
 * Step to the previous/next file while a diff is open. Returns true when the
 * key was consumed, so it never doubles as a commit move (which would clear
 * the file list the user is reading).
 */
function navigateOpenDiff(delta: 1 | -1): boolean {
  if (!diffStore.selectedFilePath) return false
  const files = navigableFiles()
  if (!files.length) return false
  const current = selectedFileIndex(files, diffStore.selectedFilePath, diffStore.selectedFileStaged)
  if (current < 0) return false
  const target = fileNavTargetIndex(current, files.length, delta > 0 ? 'ArrowDown' : 'ArrowUp')
  if (target == null || target === current) return true
  const file = files[target]
  diffStore.selectFile(file.path, { staged: file.staged })
  return true
}

const dynamicShortcuts = computed<ShortcutHandler[]>(() => {
  const keymap = ui.keybindings
  const out: ShortcutHandler[] = []
  const push = (id: CommandId, handler: (event: KeyboardEvent) => void): void => {
    const allowInInput = COMMAND_META[id].allowInInput
    for (const binding of keymap[id] ?? []) {
      out.push({
        key: binding.key,
        meta: binding.ctrlMeta,
        shift: binding.shift,
        alt: binding.alt,
        allowInInput,
        handler,
      })
    }
  }

  push('focusSidebarSearch', () => branchSidebar.value?.focusSearch())
  push('globalSearch', () => repo.openSearch())
  push('commandPalette', () => ui.toggleCommandPalette())
  push('openTerminal', () => terminalStore.toggle())
  push('refresh', () => void repo.runAction({ kind: 'refresh' }))
  push('pull', () => void repo.runPullDefault())
  push('push', () => void repo.runAction({ kind: 'push' }))
  push('undo', () => { if (repo.canUndo) void repo.runAction({ kind: 'undo' }) })
  push('redo', () => { if (repo.canRedo) void repo.runAction({ kind: 'redo' }) })
  push('graphNavDown', () => {
    if (!navigateOpenDiff(1)) selection.moveBy(1)
  })
  push('graphNavUp', () => {
    if (!navigateOpenDiff(-1)) selection.moveBy(-1)
  })
  push('toggleLeftSidebar', () => ui.toggleLeft())
  push('graphZoomIn', () => ui.increaseZoom())
  push('graphZoomOut', () => ui.decreaseZoom())
  push('graphZoomReset', () => ui.resetZoom())
  push('nextTab', () => void switchToTab(tabsStore.cycleTab(1)))
  push('prevTab', () => void switchToTab(tabsStore.cycleTab(-1)))
  push('switchTab1', () => void switchToTab(tabsStore.switchToIndex(0)))
  push('switchTab2', () => void switchToTab(tabsStore.switchToIndex(1)))
  push('switchTab3', () => void switchToTab(tabsStore.switchToIndex(2)))
  push('switchTab4', () => void switchToTab(tabsStore.switchToIndex(3)))
  push('switchTab5', () => void switchToTab(tabsStore.switchToIndex(4)))
  push('switchTab6', () => void switchToTab(tabsStore.switchToIndex(5)))
  push('switchTab7', () => void switchToTab(tabsStore.switchToIndex(6)))
  push('switchTab8', () => void switchToTab(tabsStore.switchToIndex(7)))
  push('switchTabLast', () => void switchToTab(tabsStore.switchToLast()))
  push('newTab', () => void repo.pickAndOpenRepository())
  push('closeTab', () => void closeActiveTab())
  push('reopenClosedTab', () => void reopenTab())
  return out
})

useKeyboardShortcuts(dynamicShortcuts)
</script>

<template>
  <TooltipProvider :delay-duration="320" :skip-delay-duration="120">
    <StartupView v-if="screen === 'startup'" />
    <Transition name="splash-fade">
      <RestoreSplash v-if="screen === 'restoring'" />
    </Transition>

    <template v-if="screen !== 'startup' && screen !== 'restoring'">
    <div class="flex h-screen w-screen flex-col overflow-hidden bg-[var(--color-app)]">
      <RepoTabs />

      <!--
        The skeleton is an overlay, not a replacement for the panes: tearing
        them down threw away mounted components (and made the first paint of a
        big repository slower), while as an overlay it also covers the *outgoing*
        repository for the whole (main-thread blocking) render. It covers the
        toolbar too: the outgoing repo's name and branch would otherwise stay
        on screen next to the already-highlighted incoming tab.
      -->
      <div class="relative flex min-h-0 flex-1 flex-col">
        <Toolbar />
        <PromptHost />

        <ConflictWorkspace v-if="showConflictWorkspace" />
        <div v-show="!showConflictWorkspace" class="relative flex min-h-0 flex-1">
          <SidebarRail v-if="leftCollapsed" side="left" @expand="ui.toggleLeft()" />

          <Splitpanes
            class="min-w-0 flex-1"
            :class="{
              'splitpanes--collapse-hint-left': leftCollapseHint,
              'splitpanes--collapse-hint-right': rightCollapseHint,
              'splitpanes--instant': suppressPaneAnimation,
            }"
            @resize="onResize"
            @resized="onResized"
          >
            <Pane
              v-if="!leftCollapsed"
              :size="leftSize"
              :min-size="LEFT_SIDEBAR_COLLAPSE_SIZE"
              :max-size="LEFT_SIDEBAR_SIZE_MAX"
            >
              <BranchSidebar ref="branchSidebar" />
            </Pane>
            <Pane :size="centerSize" :min-size="30">
              <CommitGraph />
            </Pane>
            <Pane
              v-if="rightPaneVisible"
              :size="rightSize"
              :min-size="RIGHT_SIDEBAR_COLLAPSE_SIZE"
              :max-size="RIGHT_SIDEBAR_SIZE_MAX"
            >
              <WorkingTreePanel />
            </Pane>
          </Splitpanes>

          <SidebarRail v-if="rightCollapsed && !rightHidden" side="right" @expand="ui.toggleRight()" />

          <BlameOverlay v-if="showBlameOverlay" />
        </div>

        <RepoLoadingSkeleton
          v-if="showRepoSwitchSkeleton"
          class="absolute inset-0 z-30"
          :repo-name="switchingRepoName"
        />
      </div>

      <GitOutputDrawer />
      <StatusBar />
    </div>
    <AlertBar />
    <ToastViewport />
    <CommandPalette />
    <SearchOverlay />
    <FileHistoryDialog />
    <InteractiveRebaseDialog />
    <BranchIntegrateMenu />
    </template>

    <AppSettingsDialog />
    <AboutDialog />
  </TooltipProvider>
</template>

<style>
/* The restore splash fades out over the incoming screen instead of snapping. */
.splash-fade-leave-active {
  position: fixed;
  inset: 0;
  z-index: 60;
  pointer-events: none;
  transition: opacity 0.16s ease;
}

.splash-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .splash-fade-leave-active {
    transition: none;
  }
}
</style>
