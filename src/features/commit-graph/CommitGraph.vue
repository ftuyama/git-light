<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Pane, Splitpanes, type SplitpanesResizedPayload } from 'splitpanes'
import { GitCommitHorizontal, Inbox, Settings } from '@lucide/vue'
import CommitRow from './CommitRow.vue'
import PendingChangesRow from './PendingChangesRow.vue'
import WorktreeWipRow from './WorktreeWipRow.vue'
import StashGraphRow from './StashGraphRow.vue'
import CommitGraphHeaderCell from './CommitGraphHeaderCell.vue'
import Avatar from '@/components/ui/Avatar.vue'
import Button from '@/components/ui/Button.vue'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import { useRepoDiffStore } from '@/stores/repoDiff'
import {
  TERMINAL_MAX_HEIGHT,
  TERMINAL_MIN_HEIGHT,
  useTerminalStore,
} from '@/stores/terminal'
import ConflictPanel from '@/features/conflicts/ConflictPanel.vue'
import ConflictWarningBar from './ConflictWarningBar.vue'
import DetachedHeadBanner from './DetachedHeadBanner.vue'
import DiffPanel from '@/features/diff/DiffPanel.vue'

// xterm is only pulled in when the terminal dock is first opened.
const TerminalPanel = defineAsyncComponent(() => import('@/features/terminal/TerminalPanel.vue'))
import {
  ROW_LEFT_PADDING,
  useCommitGraphColumns,
} from './composables/useCommitGraphColumns'
import { useCommitGraphOverlay } from './composables/useCommitGraphOverlay'
import { useCommitGraphScroll } from './composables/useCommitGraphScroll'
import {
  useCommitGraphSelection,
  useCommitGraphState,
} from './composables/useCommitGraphSelection'
import { useCommitGraphVirtualList } from './composables/useCommitGraphVirtualList'
import { useCommitGraphZoom } from './composables/useCommitGraphZoom'
import { useUiStore } from '@/stores/ui'
import type { Worktree } from '@/types/git'
import type { GraphNode } from '@/lib/graph/computeGraphLayout'
import { commitMatchesFilter, isGraphFiltering, stashMatchesFilter } from '@/lib/graph/graphFilter'
import { buildCommitIndex } from '@/lib/graph/commitIndex'
import { buildTimeMarkers } from '@/lib/graph/timeMarkers'
import { nodeStripWidth } from '@/lib/graph/graphViewport'
import { resolveTheme } from '@/lib/themes'

const { t } = useI18n()
const diffStore = useRepoDiffStore()
const terminalStore = useTerminalStore()
const ui = useUiStore()

/** Filtered rows/layout the graph renders; the raw history stays available in the store. */
const viewCommits = computed(() => repo.graphView.commits)
const hiddenBranchCount = computed(() =>
  ui.hiddenBranchIdsFor(repo.repository?.path).length,
)
const hasViewFilters = computed(
  () =>
    ui.graphOnlyMyWork ||
    ui.hiddenAuthors.length > 0 ||
    hiddenBranchCount.value > 0 ||
    ui.hiddenTagNamesFor(repo.repository?.path).length > 0 ||
    ui.hiddenRemoteNamesFor(repo.repository?.path).length > 0 ||
    ui.soloRefsFor(repo.repository?.path).length > 0,
)

function resetViewFilters(): void {
  ui.setGraphOnlyMyWork(false)
  ui.clearHiddenAuthors()
  ui.clearHiddenBranches(repo.repository?.path)
  ui.clearHiddenTags(repo.repository?.path)
  ui.clearHiddenRemotes(repo.repository?.path)
  ui.clearSoloRefs(repo.repository?.path)
}

/** Share the center column between the graph and the terminal dock. */
const graphPaneSize = computed(() => (terminalStore.open ? 100 - terminalStore.height : 100))

function onTerminalResized(payload: SplitpanesResizedPayload): void {
  if (!terminalStore.open) return
  const size = payload.panes[1]?.size
  if (size != null) terminalStore.setHeight(size)
}
/** Width of the body's vertical scrollbar, reserved on the header side too. */
const scrollbarWidth = ref(0)
const { repo, showLoading, hasPendingRow, headIndex, pendingRowSelected } = useCommitGraphState()
const {
  selectedSha,
  selectRow,
  selectPendingRow,
  selectStashRow,
  rowClasses,
  selection,
} = useCommitGraphSelection()
const {
  columns,
  columnWidths,
  refsColumnWidth,
  graphColumnWidth,
  viewMenu,
  fillColumn,
  headerContentWidth,
  rowContentWidth,
  resizeColumn,
} = useCommitGraphColumns(scrollbarWidth)
const { rowHeight, laneWidth, nodeSize, selectionRingRadius, onWheel } = useCommitGraphZoom()
const graphScroll = useCommitGraphScroll()
const { scrollEl, headerScrollEl, syncHorizontalScroll, onBodyScroll } = graphScroll
void headerScrollEl

/**
 * Measure the body scrollbar so the header can reserve the same width on its
 * right edge; otherwise the last header cell sits ~scrollbar-width too far right.
 */
let scrollbarObserver: ResizeObserver | undefined
function measureScrollbarWidth(): void {
  const el = scrollEl.value
  scrollbarWidth.value = el ? Math.max(0, el.offsetWidth - el.clientWidth) : 0
}
watch(
  scrollEl,
  (el) => {
    scrollbarObserver?.disconnect()
    scrollbarObserver = undefined
    if (!el) {
      scrollbarWidth.value = 0
      return
    }
    measureScrollbarWidth()
    scrollbarObserver = new ResizeObserver(measureScrollbarWidth)
    scrollbarObserver.observe(el)
  },
  { immediate: true },
)
const {
  virtualItems,
  totalSize,
  rows,
  commitVirtualByCommit,
  resolveCommitIndex,
  resolveStashIndex,
  resolveWorktreeRow,
  isPendingIndex,
  virtualIndexForCommitIndex,
} = useCommitGraphVirtualList({
  scrollEl,
  rowHeight,
  hasPendingRow,
})
const {
  graphContentWidth,
  visibleEdges,
  visibleNodes,
  layout: viewLayout,
  laneX,
  stashColor,
  stashBoxX,
  worktreeWipLane,
} = useCommitGraphOverlay({
    virtualItems,
    rows,
    hasPendingRow,
    headIndex,
    pendingRowSelected,
    rowHeight,
    laneWidth,
    nodeSize,
    graphColumnWidth,
    resolveCommitIndex,
    resolveStashIndex,
    resolveWorktreeRow,
    virtualIndexForCommitIndex,
  })

const stashBoxSize = computed(() => Math.max(20, nodeSize.value))

/**
 * The column can be squeezed below the width its lanes need. Lanes past the
 * edge keep their position (only the commit's own lane bends into its node),
 * so they fade out where the avatars are pinned and the strip starts with a
 * soft shadow crease. Nothing is filled: the pinned strip must read as part of
 * the graph, not as a block pasted over it.
 */
const nodeRail = computed(() => {
  if (graphContentWidth.value <= graphColumnWidth.value) return null
  const width = Math.min(graphColumnWidth.value, nodeStripWidth(nodeSize.value))
  return { left: graphColumnWidth.value - width, width }
})

/** Lanes dissolve under the pinned strip; node-anchored edges must not. */
const laneEdges = computed(() => visibleEdges.value.filter((edge) => !edge.pinned))
const pinnedEdges = computed(() => visibleEdges.value.filter((edge) => edge.pinned))

/** Mask on the lane layer, so hidden lanes dissolve instead of being covered. */
const laneFadeStyle = computed(() => {
  if (!nodeRail.value) return {}
  const from = Math.max(0, nodeRail.value.left - 8)
  const to = nodeRail.value.left + 2
  const gradient = `linear-gradient(to right, #000 ${from}px, transparent ${to}px)`
  return { maskImage: gradient, WebkitMaskImage: gradient }
})

const isLightTheme = computed(() => resolveTheme(ui.theme) === 'light')

/** A soft shadow cast by the pinned strip marks its start, as in GitKraken. */
const nodeRailShadowStyle = computed(() => {
  const width = 20
  const left = Math.max(0, (nodeRail.value?.left ?? 0) + 2 - width)
  const peak = isLightTheme.value ? 'rgba(31, 35, 40, 0.16)' : 'rgba(0, 0, 0, 0.55)'
  return {
    left: `${left}px`,
    width: `${width}px`,
    height: `${totalSize.value}px`,
    background: `linear-gradient(to right, rgba(0, 0, 0, 0) 0%, ${peak} 100%)`,
  }
})

/** SHA -> commit index, rebuilt only when the commit list changes. */
const commitIndexBySha = computed(() => buildCommitIndex(viewCommits.value))

/** Wall clock refreshed every minute so "1 hour ago" dividers appear on time. */
const now = ref(Date.now())
let nowTimer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  nowTimer = setInterval(() => {
    now.value = Date.now()
  }, 60_000)
})

onUnmounted(() => {
  if (nowTimer !== undefined) clearInterval(nowTimer)
  scrollbarObserver?.disconnect()
  scrollbarObserver = undefined
})

/**
 * Time dividers, positioned on the row boundary above the first commit older
 * than each threshold. Detached stash rows belong to that commit, so the
 * divider is lifted above them to sit between two commits.
 */
const timeMarkers = computed(() => {
  if (!ui.showTimeMarkers) return []
  const virtualByCommit = commitVirtualByCommit.value
  const rowsList = rows.value
  return buildTimeMarkers(viewCommits.value, now.value).flatMap((marker) => {
    const commitVirtual = virtualByCommit.get(marker.commitIndex)
    if (commitVirtual == null) return []
    let top = commitVirtual
    while (top > 0 && rowsList[top - 1]?.kind === 'stash') top--
    return [{ ...marker, y: top * rowHeight.value }]
  })
})

/** Tooltip for the dotted stash box; names the base when it is floating. */
function stashBoxTitle(stashIndex: number): string {
  const stash = repo.visibleStashes[stashIndex]
  if (!stash?.baseSha) return t('graph.stashRow.boxTitleNoBase')
  const sha = stash.baseSha.slice(0, 7)
  const anchored = commitIndexBySha.value.has(stash.baseSha)
  if (anchored) return t('graph.stashRow.boxTitle', { sha })
  if (stash.baseSubject) {
    return t('graph.stashRow.boxTitleOutsideViewWithSubject', {
      sha,
      subject: stash.baseSubject,
    })
  }
  return t('graph.stashRow.boxTitleOutsideView', { sha })
}

const graphFilterText = computed(() => selection.graphFilter ?? '')
const isFiltering = computed(() => isGraphFiltering(graphFilterText.value))

function isCommitDimmed(commitIndex: number): boolean {
  if (!isFiltering.value) return false
  const commit = viewCommits.value[commitIndex]
  return commit ? !commitMatchesFilter(commit, graphFilterText.value) : false
}

function isStashDimmed(stashIndex: number): boolean {
  if (!isFiltering.value) return false
  const stash = repo.visibleStashes[stashIndex]
  return stash ? !stashMatchesFilter(stash, graphFilterText.value) : false
}

/** GitKraken hides the right panel when a commit is opened with a double-click. */
function onCommitDoubleClick(event: MouseEvent): void {
  const target = event.target
  if (
    target instanceof HTMLElement &&
    target.closest('input, textarea, [contenteditable="true"]')
  ) {
    return
  }
  ui.hideRightForCommit()
}

/** Clicking a commit opens its files; clicking the selected commit again toggles the panel. */
function onCommitRowClick(sha: string, event: MouseEvent): void {
  if (event.shiftKey) {
    selectRow(sha, event)
    return
  }

  const rightVisible = !ui.rightCollapsed && !ui.rightHidden
  if (selection.selectedSha === sha) {
    if (rightVisible) ui.hideRightForCommit()
    else ui.showRightForCommit()
    return
  }

  selectRow(sha, event)
  if (!rightVisible) ui.showRightForCommit()
}

/** Clicking the WIP row opens its changes, bringing the panel back if hidden. */
function onPendingRowClick(): void {
  selectPendingRow()
  if (ui.rightCollapsed || ui.rightHidden) ui.showRightForCommit()
}

/** Dirty linked worktree row plus the worktree it opens. */
function worktreeRowAt(virtualIndex: number): Worktree | null {
  const row = resolveWorktreeRow(virtualIndex)
  if (!row) return null
  return repo.worktrees.find((entry) => entry.id === row.worktreeId) ?? null
}

/** Graph node the worktree row's dashed WIP circle branches off. */
function worktreeRowNode(virtualIndex: number): GraphNode | null {
  const row = resolveWorktreeRow(virtualIndex)
  if (!row) return null
  return viewLayout.value.nodes[row.commitIndex] ?? null
}

/** X of the WIP node itself: its own ramified lane, not the branch tip's. */
function worktreeRowNodeX(virtualIndex: number): number {
  const row = resolveWorktreeRow(virtualIndex)
  const node = row ? viewLayout.value.nodes[row.commitIndex] : undefined
  if (!row || !node) return 0
  return laneX(worktreeWipLane(row.worktreeId, node.lane))
}

function openWorktreeWip(virtualIndex: number): void {
  const worktree = worktreeRowAt(virtualIndex)
  if (worktree) void repo.switchRepository(worktree.path)
}
</script>

<template>
  <div class="flex h-full min-w-0 flex-col bg-[var(--color-app)]">
    <Splitpanes
      horizontal
      class="graph-terminal-split min-h-0 flex-1"
      @resized="onTerminalResized"
    >
      <Pane :size="graphPaneSize" :min-size="30">
        <div class="flex h-full min-w-0 flex-col bg-[var(--color-app)]">
          <div v-show="!diffStore.selectedFilePath" class="flex min-h-0 flex-1 flex-col">
    <!-- Column header -->
    <div
      class="relative flex h-8 shrink-0 items-stretch border-b border-[var(--color-border)]"
    >
      <div
        ref="headerScrollEl"
        class="min-w-0 flex-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        @scroll="syncHorizontalScroll('header')"
      >
        <div
          class="flex h-full items-center pe-3 ps-3 text-[11px] font-semibold tracking-wide text-[var(--color-fg-subtle)] uppercase"
          :style="{
            minWidth: `${headerContentWidth}px`,
            paddingRight: `${ROW_LEFT_PADDING + scrollbarWidth}px`,
          }"
        >
          <CommitGraphHeaderCell
            :label="$t('graph.columns.refs')"
            :width="refsColumnWidth"
            resizable
            @resize="resizeColumn('refs', $event)"
          />
          <CommitGraphHeaderCell
            :label="$t('graph.columns.graph')"
            :width="graphColumnWidth"
            resizable
            @resize="resizeColumn('graph', $event)"
          />
          <CommitGraphHeaderCell
            :label="$t('common.labels.commit')"
            :width="columnWidths.commit"
            :grow="fillColumn === 'commit'"
            resizable
            @resize="resizeColumn('commit', $event)"
          />
          <CommitGraphHeaderCell
            v-if="columns.author"
            :label="$t('common.labels.author')"
            :width="columnWidths.author"
            :grow="fillColumn === 'author'"
            align="right"
            resizable
            @resize="resizeColumn('author', $event)"
          />
          <CommitGraphHeaderCell
            v-if="columns.sha"
            :label="$t('graph.columns.sha')"
            :width="columnWidths.sha"
            :grow="fillColumn === 'sha'"
            resizable
            @resize="resizeColumn('sha', $event)"
          />
          <CommitGraphHeaderCell
            v-if="columns.when"
            :label="$t('graph.columns.when')"
            :width="columnWidths.when"
            :grow="fillColumn === 'when'"
            align="right"
            resizable
            @resize="resizeColumn('when', $event)"
          />
        </div>
      </div>
      <div class="absolute top-0 right-0 z-10 flex h-full items-center pe-3">
        <DropdownMenu :items="viewMenu" align="end">
          <button
            class="app-no-drag focus-ring relative ms-1 flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--color-fg-subtle)] transition-colors hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
            :title="$t('graph.viewMenu.title')"
            :aria-label="$t('graph.viewMenu.title')"
          >
            <Settings :size="14" />
            <span
              v-if="hasViewFilters"
              class="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-[var(--color-accent)]"
              aria-hidden="true"
            />
          </button>
        </DropdownMenu>
      </div>
    </div>

    <DetachedHeadBanner />
    <ConflictWarningBar />

    <!-- Loading skeleton -->
    <div v-if="showLoading" class="flex-1 space-y-2 p-3">
      <div
        v-for="n in 16"
        :key="n"
        class="h-6 animate-pulse rounded bg-[var(--color-panel-raised)]"
        :style="{ width: `${50 + ((n * 37) % 45)}%` }"
      />
    </div>

    <!-- Empty state: no history at all, or all rows removed by view filters. -->
    <div
      v-else-if="viewCommits.length === 0"
      class="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center"
    >
      <GitCommitHorizontal :size="32" class="text-[var(--color-fg-subtle)]" />
      <p class="text-[14px] font-medium text-[var(--color-fg-muted)]">
        {{ hasViewFilters ? $t('graph.emptyFiltered.title') : $t('graph.empty.title') }}
      </p>
      <p class="max-w-xs text-[12px] text-[var(--color-fg-subtle)]">
        {{ hasViewFilters ? $t('graph.emptyFiltered.body') : $t('graph.empty.body') }}
      </p>
      <Button
        v-if="hasViewFilters"
        variant="secondary"
        size="sm"
        class="mt-1"
        @click="resetViewFilters"
      >
        {{ $t('graph.emptyFiltered.reset') }}
      </Button>
    </div>

    <!-- Graph -->
    <div
      v-else
      ref="scrollEl"
      class="relative min-h-0 flex-1 overflow-auto outline-none"
      tabindex="0"
      @scroll="onBodyScroll"
      @wheel="onWheel"
    >
      <div
        class="relative"
        :style="{ minWidth: `${rowContentWidth}px`, height: `${totalSize}px` }"
      >
        <!-- Above the rows (including the hovered row's z-10) so the node
             avatars and rings always paint in front of the row backgrounds
             and the colored band that reaches the commit. -->
        <div
          class="pointer-events-none absolute top-0 z-20 overflow-hidden"
          :style="{
            left: `${refsColumnWidth}px`,
            width: `${graphColumnWidth}px`,
            height: `${totalSize}px`,
          }"
          aria-hidden="true"
        >
          <svg
            class="absolute top-0 left-0"
            :width="graphContentWidth"
            :height="totalSize"
            :style="laneFadeStyle"
          >
            <path
              v-for="edge in laneEdges"
              :key="edge.key"
              :d="edge.d"
              :stroke="edge.color"
              stroke-width="2"
              fill="none"
              :stroke-linecap="edge.dashed ? 'round' : 'butt'"
              stroke-linejoin="round"
              :stroke-dasharray="edge.dashed ? '5 4' : undefined"
              :opacity="edge.dimmed ? 0.2 : 1"
            />
          </svg>

          <!-- Edges between pinned nodes and node rings skip the lane mask: they
               belong to the nodes, not to the lanes fading behind them. -->
          <svg class="absolute top-0 left-0" :width="graphContentWidth" :height="totalSize">
            <path
              v-for="edge in pinnedEdges"
              :key="edge.key"
              :d="edge.d"
              :stroke="edge.color"
              stroke-width="2"
              fill="none"
              stroke-linecap="round"
              stroke-linejoin="round"
              :stroke-dasharray="edge.dashed ? '5 4' : undefined"
              :opacity="edge.dimmed ? 0.2 : 1"
            />
            <template v-for="node in visibleNodes" :key="`sel-${node.key}`">
              <circle
                v-if="node.pending"
                :cx="node.cx"
                :cy="node.cy"
                :r="nodeSize / 2 - 1"
                fill="var(--color-app)"
                :stroke="node.color"
                stroke-width="2"
                stroke-dasharray="3 2"
              />
              <circle
                v-else-if="node.selected"
                :cx="node.cx"
                :cy="node.cy"
                :r="selectionRingRadius"
                fill="none"
                :stroke="node.color"
                stroke-width="1.5"
                opacity="0.5"
              />
            </template>
          </svg>

          <!-- Pinned node strip: a soft crease marks it, lanes fade under it. -->
          <div v-if="nodeRail" class="absolute top-0" :style="nodeRailShadowStyle" />

          <div
            class="absolute top-0 left-0"
            :style="{ width: `${graphContentWidth}px`, height: `${totalSize}px` }"
          >
            <div
              v-for="node in visibleNodes"
              :key="node.key"
              class="absolute flex items-center justify-center transition-opacity"
              :style="
                node.stash
                  ? {
                      width: `${stashBoxSize}px`,
                      height: `${stashBoxSize}px`,
                      left: `${node.cx - stashBoxSize / 2}px`,
                      top: `${node.cy - stashBoxSize / 2}px`,
                      opacity: node.dimmed ? 0.3 : 1,
                    }
                  : {
                      width: `${nodeSize}px`,
                      height: `${nodeSize}px`,
                      left: `${node.cx - nodeSize / 2}px`,
                      top: `${node.cy - nodeSize / 2}px`,
                      opacity: node.dimmed ? 0.3 : 1,
                    }
              "
            >
              <div
                v-if="node.stash"
                class="flex h-full w-full items-center justify-center bg-[var(--color-app)]"
                :style="{
                  border: `2px dotted ${node.color}`,
                  borderRadius: '5px',
                }"
                :title="stashBoxTitle(node.stashIndex ?? -1)"
              >
                <Inbox :size="13" :style="{ color: node.color }" />
              </div>
              <Avatar
                v-else-if="!node.pending && node.author"
                :author="node.author"
                :size="nodeSize"
                :ring-color="node.color"
                :merge="node.merge"
              />
            </div>
          </div>
        </div>

        <div
          v-for="item in virtualItems"
          :key="item.index"
          class="absolute right-0 left-0 hover:z-10"
          :style="{ height: `${item.size}px`, transform: `translateY(${item.start}px)` }"
        >
          <div
            v-if="resolveStashIndex(item.index) !== null"
            class="group/row h-full cursor-pointer border-s-2 transition-colors"
            :class="[
              selection.selectedStash ===
              repo.visibleStashes[resolveStashIndex(item.index)!]?.id
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                : 'border-transparent hover:bg-[var(--color-hover)]/25',
              isStashDimmed(resolveStashIndex(item.index)!) ? 'opacity-40' : '',
            ]"
            role="row"
            :aria-selected="
              selection.selectedStash ===
              repo.visibleStashes[resolveStashIndex(item.index)!]?.id
            "
            @click="
              selectStashRow(repo.visibleStashes[resolveStashIndex(item.index)!].id)
            "
          >
            <StashGraphRow
              :stash="repo.visibleStashes[resolveStashIndex(item.index)!]"
              :color="stashColor(resolveStashIndex(item.index)!)"
              :graph-width="graphColumnWidth"
              :node-x="stashBoxX(resolveStashIndex(item.index)!)"
              :node-size="stashBoxSize"
              :row-height="rowHeight"
              :fill-column="fillColumn"
              :selected="
                selection.selectedStash ===
                repo.visibleStashes[resolveStashIndex(item.index)!]?.id
              "
            />
          </div>
          <div
            v-else-if="isPendingIndex(item.index)"
            class="group/row h-full cursor-pointer border-s-2 transition-colors"
            :class="
              pendingRowSelected
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                : 'border-transparent hover:bg-[var(--color-hover)]/25'
            "
            role="row"
            :aria-selected="pendingRowSelected"
            @click="onPendingRowClick()"
          >
            <PendingChangesRow
              :graph-width="graphColumnWidth"
              :node-x="laneX(viewLayout.nodes[headIndex]?.lane ?? 0)"
              :node-size="nodeSize"
              :row-height="rowHeight"
              :fill-column="fillColumn"
              :selected="pendingRowSelected"
            />
          </div>
          <div
            v-else-if="worktreeRowAt(item.index)"
            class="group/row h-full cursor-pointer border-s-2 border-transparent transition-colors hover:bg-[var(--color-hover)]/25"
            role="row"
            :title="worktreeRowAt(item.index)!.path"
            @click="openWorktreeWip(item.index)"
          >
            <WorktreeWipRow
              v-if="worktreeRowAt(item.index)"
              :worktree="worktreeRowAt(item.index)!"
              :graph-width="graphColumnWidth"
              :node-x="worktreeRowNodeX(item.index)"
              :node-size="nodeSize"
              :node-color="worktreeRowNode(item.index)?.color ?? 'var(--color-fg-muted)'"
              :row-height="rowHeight"
              :fill-column="fillColumn"
            />
          </div>
          <div
            v-else
            class="group/row h-full cursor-pointer border-s-2 transition-colors"
            :class="[
              rowClasses(resolveCommitIndex(item.index)!),
              isCommitDimmed(resolveCommitIndex(item.index)!) ? 'opacity-40' : '',
            ]"
            role="row"
            :aria-selected="selectedSha === viewCommits[resolveCommitIndex(item.index)!]?.sha"
            @click="onCommitRowClick(viewCommits[resolveCommitIndex(item.index)!].sha, $event)"
            @dblclick.stop="onCommitDoubleClick"
            @mouseenter="selection.hover(viewCommits[resolveCommitIndex(item.index)!].sha)"
            @mouseleave="selection.hover(null)"
          >
            <CommitRow
              :commit="viewCommits[resolveCommitIndex(item.index)!]"
              :commit-index="resolveCommitIndex(item.index)!"
              :graph-node="viewLayout.nodes[resolveCommitIndex(item.index)!] ?? null"
              :graph-layout="viewLayout"
              :graph-width="graphColumnWidth"
              :node-x="laneX(viewLayout.nodes[resolveCommitIndex(item.index)!]?.lane ?? 0)"
              :node-size="nodeSize"
              :row-height="rowHeight"
              :fill-column="fillColumn"
              :selected="selectedSha === viewCommits[resolveCommitIndex(item.index)!]?.sha"
            />
          </div>
        </div>

        <!-- Time dividers ("a week ago"): a hairline across the row boundary
             with a small tag pinned to the right edge of the viewport. -->
        <div class="pointer-events-none absolute inset-0 z-20" aria-hidden="true">
          <div
            v-for="marker in timeMarkers"
            :key="marker.key"
            class="absolute right-0 left-0"
            :style="{ top: `${marker.y}px` }"
          >
            <div
              class="absolute inset-x-0 top-0 h-px bg-[var(--color-border-strong)] opacity-80"
            />
            <div class="flex justify-end pe-2">
              <span
                class="sticky right-2 -translate-y-1/2 rounded border border-[var(--color-border-strong)] bg-[var(--color-panel-raised)] px-1.5 py-px text-[10px] leading-4 text-[var(--color-fg-muted)]"
              >
                {{ $t(marker.labelKey) }}
              </span>
            </div>
          </div>
        </div>
      </div>
      <div
        v-if="repo.loadingMoreCommits"
        class="sticky bottom-0 flex items-center justify-center py-2 text-[12px] text-[var(--color-fg-subtle)]"
      >
        {{ $t('graph.loadingMore') }}
      </div>
    </div>
    </div>

          <ConflictPanel v-if="diffStore.selectedFileIsConflicted" />
          <DiffPanel v-else-if="diffStore.panelMode === 'diff'" />
        </div>
      </Pane>
      <Pane
        v-if="terminalStore.open"
        :size="terminalStore.height"
        :min-size="TERMINAL_MIN_HEIGHT"
        :max-size="TERMINAL_MAX_HEIGHT"
      >
        <TerminalPanel />
      </Pane>
    </Splitpanes>
  </div>
</template>
