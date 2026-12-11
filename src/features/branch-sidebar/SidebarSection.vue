<script setup lang="ts">
import { computed } from 'vue'
import { ChevronRight } from '@lucide/vue'
import { useUiStore } from '@/stores/ui'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import type { SectionKey } from '@/lib/preferences'
import { useSidebarSectionMenu } from './useSidebarSectionMenu'
import { SECTION_ICONS } from './sectionIcons'

const props = defineProps<{
  sectionKey: SectionKey
  title: string
  count?: number
}>()

const ui = useUiStore()
const open = computed(() => ui.isSectionOpen(props.sectionKey))
const icon = computed(() => SECTION_ICONS[props.sectionKey])
const { sectionMenuFor } = useSidebarSectionMenu()
const menu = computed(() => sectionMenuFor(props.sectionKey))
</script>

<template>
  <section class="select-none">
    <ContextMenu :items="menu">
      <button
        class="focus-ring group flex h-7 w-full items-center gap-1 px-2 text-[11px] font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase hover:text-[var(--color-fg)]"
        @click="ui.toggleSection(sectionKey)"
      >
        <ChevronRight
          :size="13"
          class="shrink-0 transition-transform duration-150"
          :class="open ? 'rotate-90' : ''"
        />
        <component :is="icon" :size="13" class="shrink-0" />
        <span class="flex-1 text-start">{{ title }}</span>
        <span v-if="count != null" class="font-mono text-[10px] text-[var(--color-fg-subtle)]">
          {{ count }}
        </span>
      </button>
    </ContextMenu>
    <Transition name="section">
      <div v-show="open" class="overflow-hidden pb-1">
        <slot />
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.section-enter-active,
.section-leave-active {
  transition: opacity 0.15s ease;
}
.section-enter-from,
.section-leave-to {
  opacity: 0;
}
</style>
