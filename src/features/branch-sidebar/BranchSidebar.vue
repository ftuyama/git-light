<script setup lang="ts">
import { provide, ref, computed, watch } from 'vue'
import { ChevronLeft, Loader2 } from '@lucide/vue'
import IconButton from '@/components/ui/IconButton.vue'
import SearchInput from '@/components/ui/SearchInput.vue'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import SidebarSection from './SidebarSection.vue'
import BranchSidebarSectionContent from './BranchSidebarSectionContent.vue'
import WorktreeSectionActions from './WorktreeSectionActions.vue'
import RemoteSectionActions from './RemoteSectionActions.vue'
import { useBranchSidebarData } from './useBranchSidebarData'
import { useSidebarSectionCounts } from './useSidebarSectionCounts'
import { useSidebarSectionMenu } from './useSidebarSectionMenu'
import { useRepositoryStore } from '@/stores/repository'
import { useUiStore } from '@/stores/ui'
import { SECTION_KEYS, SECTION_LABEL_KEYS, ADVANCED_SECTION_KEYS, type SectionKey } from '@/lib/preferences'
import { formatBindings } from '@/lib/keybindings'

const repo = useRepositoryStore()
const ui = useUiStore()
const query = ref('')
const search = ref<InstanceType<typeof SearchInput>>()

/**
 * Tick that windowed sections (SidebarVirtualList) watch to re-measure when
 * sections above them change height.
 */
const layoutTick = ref(0)
provide('branchSidebarLayoutTick', layoutTick)

watch([() => ui.sections, () => ui.visibleSections], () => {
  layoutTick.value++
})

const sidebarData = useBranchSidebarData(query)
provide('branchSidebarData', sidebarData)
const { normalizedQuery, filteredLocal, remoteBranches, hasLocalMatches } = sidebarData
const { sectionMenu } = useSidebarSectionMenu()
const { sectionCount: totalSectionCount } = useSidebarSectionCounts()

const toggleSidebarShortcut = computed(() => formatBindings(ui.keybindings.toggleLeftSidebar))
const focusSearchShortcut = computed(() => formatBindings(ui.keybindings.focusSidebarSearch))

defineExpose({
  focusSearch: () => search.value?.focus(),
})

const visibleSectionKeys = computed(() =>
  SECTION_KEYS.filter((key) => {
    if (!ui.isSectionVisible(key)) return false
    // Keep the remote section reachable even with no remotes yet so the "+"
    // action can add the first one.
    if (totalSectionCount(key) === 0 && key !== 'remoteBranches') return false
    if (key === 'favorites' && normalizedQuery.value) return false
    if (!ui.isAdvanced && ADVANCED_SECTION_KEYS.includes(key as (typeof ADVANCED_SECTION_KEYS)[number])) {
      return false
    }
    return true
  }),
)

const openSectionKeys = computed(() => {
  const open = visibleSectionKeys.value.filter((key) => ui.isSectionOpen(key))
  const order = ui.sectionOrder
  return open.sort((a, b) => {
    const ia = order.indexOf(a)
    const ib = order.indexOf(b)
    if (ia === -1 && ib === -1) return SECTION_KEYS.indexOf(a) - SECTION_KEYS.indexOf(b)
    if (ia === -1) return -1
    if (ib === -1) return 1
    return ia - ib
  })
})

const collapsedSectionKeys = computed(() =>
  visibleSectionKeys.value.filter((key) => !ui.isSectionOpen(key)),
)

function sectionCount(key: SectionKey): number {
  switch (key) {
    case 'localBranches':
      return filteredLocal.value.length
    case 'remoteBranches':
      return remoteBranches.value.length
    default:
      return totalSectionCount(key)
  }
}
</script>

<template>
  <aside class="relative flex h-full flex-col bg-[var(--color-panel)]">
    <Transition name="sidebar-dim">
      <div
        v-if="repo.branchSwitching"
        class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/30"
        aria-hidden="true"
      >
        <Loader2 :size="22" class="animate-spin text-[var(--color-fg-muted)]" />
      </div>
    </Transition>

    <div class="flex items-center gap-1 border-b border-[var(--color-border)] p-2">
      <IconButton
        :icon="ChevronLeft"
        :label="$t('branches.sidebar.hide')"
        :shortcut="toggleSidebarShortcut"
        tooltip-side="right"
        @click="ui.toggleLeft()"
      />
      <div class="min-w-0 flex-1">
        <SearchInput
          ref="search"
          v-model="query"
          :placeholder="$t('branches.sidebar.searchPlaceholder')"
          :shortcut="focusSearchShortcut"
        />
      </div>
    </div>

    <div
      v-if="normalizedQuery && !hasLocalMatches"
      class="px-4 py-6 text-center text-xs text-[var(--color-fg-subtle)]"
    >
      {{ $t('branches.sidebar.noMatches', { query: query.trim() }) }}
    </div>

    <div v-else-if="visibleSectionKeys.length === 0" class="min-h-0 flex-1 overflow-y-auto py-1">
      <ContextMenu :items="sectionMenu">
        <div class="px-4 py-6 text-center text-xs text-[var(--color-fg-subtle)]">
          {{ $t('branches.sidebar.allHidden') }}
        </div>
      </ContextMenu>
    </div>

    <div v-else class="flex min-h-0 flex-1 flex-col overflow-y-auto py-1">
      <SidebarSection
        v-for="(sectionKey, index) in openSectionKeys"
        :key="sectionKey"
        :section-key="sectionKey"
        :title="$t(SECTION_LABEL_KEYS[sectionKey])"
        :count="sectionCount(sectionKey)"
        :next-key="openSectionKeys[index + 1]"
        :hover-actions="sectionKey === 'worktrees' || sectionKey === 'remoteBranches'"
      >
        <template #actions>
          <WorktreeSectionActions v-if="sectionKey === 'worktrees'" />
          <RemoteSectionActions v-else-if="sectionKey === 'remoteBranches'" />
        </template>
        <template #default="{ scroller: sectionScroller }">
          <BranchSidebarSectionContent :section="sectionKey" :scroller="sectionScroller" />
        </template>
      </SidebarSection>
    </div>

    <div
      v-if="collapsedSectionKeys.length > 0"
      class="mt-auto flex shrink-0 flex-col border-t border-[var(--color-border)] py-1"
    >
      <SidebarSection
        v-for="sectionKey in collapsedSectionKeys"
        :key="sectionKey"
        :section-key="sectionKey"
        :title="$t(SECTION_LABEL_KEYS[sectionKey])"
        :count="sectionCount(sectionKey)"
        :hover-actions="sectionKey === 'worktrees' || sectionKey === 'remoteBranches'"
      >
        <template #actions>
          <WorktreeSectionActions v-if="sectionKey === 'worktrees'" />
          <RemoteSectionActions v-else-if="sectionKey === 'remoteBranches'" />
        </template>
        <template #default="{ scroller: sectionScroller }">
          <BranchSidebarSectionContent :section="sectionKey" :scroller="sectionScroller" />
        </template>
      </SidebarSection>
    </div>
  </aside>
</template>

<style scoped>
.sidebar-dim-enter-active,
.sidebar-dim-leave-active {
  transition: opacity 0.15s ease;
}
.sidebar-dim-enter-from,
.sidebar-dim-leave-to {
  opacity: 0;
}
</style>
