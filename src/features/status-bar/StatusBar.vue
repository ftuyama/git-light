<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  Download,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  Search,
  Square,
  Terminal,
  ZoomIn,
  ZoomOut,
} from '@lucide/vue'
import { appVersion } from '@/lib/appVersion'
import { useRepositoryStore } from '@/stores/repository'
import { useGitOutputStore } from '@/stores/gitOutput'
import { useUpdatesStore } from '@/stores/updates'
import DropdownMenu from '@/components/ui/DropdownMenu.vue'
import Tooltip from '@/components/ui/Tooltip.vue'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import type { MenuItem } from '@/components/ui/menu'
import {
  STATUS_BAR_ITEM_KEYS,
  STATUS_BAR_ITEM_LABEL_KEYS,
  ZOOM_PRESETS,
} from '@/lib/preferences'
import { useUiStore } from '@/stores/ui'
import { formatBindings } from '@/lib/keybindings'

const repo = useRepositoryStore()
const output = useGitOutputStore()
const updates = useUpdatesStore()
const ui = useUiStore()
const { t } = useI18n()
const zoomPercent = computed(() => ui.zoomPercent)
const canZoomIn = computed(() => ui.canZoomIn)
const canZoomOut = computed(() => ui.canZoomOut)

const stagedCount = computed(() => repo.stagedFiles.length)
const changedCount = computed(() => repo.workingTree.length)
const headSha = computed(() => repo.repository?.headSha ?? '')

function createBranchAtHead(): void {
  if (!headSha.value) return
  repo.beginCreateBranch({ startPoint: headSha.value, sha: headSha.value })
}

const showVersion = computed(() => ui.isStatusBarItemVisible('version'))
const showZoom = computed(() => ui.isStatusBarItemVisible('zoom'))
const showCommits = computed(() => ui.isStatusBarItemVisible('commits'))
const showOutput = computed(() => ui.isStatusBarItemVisible('output'))
const showStagedChanged = computed(() => ui.isStatusBarItemVisible('stagedChanged'))

const statusBarMenuItems = computed<MenuItem[]>(() => [
  { heading: true, label: t('settings.statusBar.title') },
  ...STATUS_BAR_ITEM_KEYS.map((key) => ({
    label: t(STATUS_BAR_ITEM_LABEL_KEYS[key]),
    checked: ui.isStatusBarItemVisible(key),
    onSelect: () => ui.setStatusBarItemVisible(key, !ui.isStatusBarItemVisible(key)),
  })),
])

const zoomMenuItems = computed<MenuItem[]>(() => [
  { label: t('shell.statusBar.zoomIn'), icon: ZoomIn, shortcut: formatBindings(ui.keybindings.graphZoomIn), disabled: !canZoomIn.value, onSelect: () => ui.increaseZoom() },
  { label: t('shell.statusBar.zoomOut'), icon: ZoomOut, shortcut: formatBindings(ui.keybindings.graphZoomOut), disabled: !canZoomOut.value, onSelect: () => ui.decreaseZoom() },
  { separator: true },
  ...ZOOM_PRESETS.map((preset) => ({
    label: `${Math.round(preset * 100)}%`,
    checked: zoomPercent.value === Math.round(preset * 100),
    onSelect: () => ui.setFontScale(preset),
  })),
  { separator: true },
  { label: t('shell.statusBar.zoomReset'), shortcut: formatBindings(ui.keybindings.graphZoomReset), onSelect: () => ui.resetZoom() },
])
</script>

<template>
  <ContextMenu :items="statusBarMenuItems">
    <footer
      class="flex h-6 shrink-0 items-center gap-3 border-t border-[var(--color-border)] bg-[var(--color-panel)] px-3 text-[11px] text-[var(--color-fg-muted)]"
    >
      <span v-if="showVersion" class="shrink-0 text-[var(--color-fg-subtle)]">v{{ appVersion }}</span>

      <button
        v-if="repo.repository?.detached"
        class="app-no-drag focus-ring flex shrink-0 items-center gap-1 rounded px-1 py-0.5 text-[var(--color-warning)] hover:bg-[var(--color-hover)]"
        :title="$t('graph.detachedHead.createBranch')"
        @click="createBranchAtHead"
      >
        <GitBranch :size="12" />
        {{ $t('graph.detachedHead.title') }}
        <span class="font-mono text-[10px] text-[var(--color-fg-subtle)]">{{ headSha.slice(0, 7) }}</span>
      </button>

      <Tooltip v-if="updates.available" :label="updates.available.hint" side="top">
        <button
          class="app-no-drag focus-ring flex shrink-0 items-center gap-1 rounded px-1 py-0.5 text-[var(--color-accent)] hover:bg-[var(--color-hover)] disabled:opacity-60"
          :disabled="updates.installing"
          @click="updates.install()"
        >
          <Loader2 v-if="updates.installing" :size="12" class="animate-spin" />
          <Download v-else :size="12" />
          {{ $t('shell.update.download') }} v{{ updates.available.version }}
        </button>
      </Tooltip>

      <div class="flex-1" />

      <Transition name="fade">
        <span v-if="repo.operation" class="flex max-w-[40%] items-center gap-1.5 truncate text-[var(--color-accent)]">
          <Loader2 :size="12" class="shrink-0 animate-spin" />
          <span class="truncate">{{ repo.operationPhase ?? repo.operation }}</span>
          <Tooltip v-if="repo.canCancel" :label="$t('shell.statusBar.cancelOperation')" side="top">
            <button
              class="app-no-drag focus-ring ms-1 shrink-0 rounded p-0.5 hover:bg-[var(--color-hover)]"
              :aria-label="$t('shell.statusBar.cancelOperation')"
              @click="repo.cancelOperation()"
            >
              <Square :size="10" fill="currentColor" />
            </button>
          </Tooltip>
        </span>
      </Transition>

      <span v-if="showZoom && (showVersion || repo.operation)" class="h-3 w-px bg-[var(--color-border)]" />

      <DropdownMenu v-if="showZoom" :items="zoomMenuItems" side="top" align="center">
        <button
          class="app-no-drag focus-ring flex shrink-0 items-center gap-1 rounded px-1 py-0.5 tabular-nums hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
          :title="$t('shell.statusBar.zoomSelect')"
          :aria-label="$t('shell.statusBar.zoomSelect')"
        >
          <Search :size="12" class="text-[var(--color-fg-subtle)]" />
          {{ zoomPercent }}%
        </button>
      </DropdownMenu>

      <span
        v-if="showCommits && (showZoom || showVersion || repo.operation)"
        class="h-3 w-px bg-[var(--color-border)]"
      />

      <span v-if="showCommits" class="flex items-center gap-1.5">
        <GitCommitHorizontal :size="12" class="text-[var(--color-fg-subtle)]" />
        {{ $t('common.count.commits', { count: repo.commits.length }) }}
      </span>
      <button
        v-if="showOutput"
        class="app-no-drag focus-ring flex shrink-0 items-center gap-1 rounded px-1 py-0.5 hover:bg-[var(--color-hover)] hover:text-[var(--color-fg)]"
        :class="output.open ? 'text-[var(--color-accent)]' : ''"
        :title="$t('shell.statusBar.toggleOutput')"
        @click="output.toggle()"
      >
        <Terminal :size="12" />
        {{ $t('shell.statusBar.output') }}
      </button>
      <span v-if="showStagedChanged">{{ $t('shell.statusBar.stagedChanged', { staged: stagedCount, changed: changedCount }) }}</span>
    </footer>
  </ContextMenu>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
