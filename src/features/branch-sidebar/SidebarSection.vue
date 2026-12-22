<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import { ChevronRight } from '@lucide/vue'
import { useUiStore } from '@/stores/ui'
import ContextMenu from '@/components/ui/ContextMenu.vue'
import { SECTION_HEIGHT_MIN, type SectionKey } from '@/lib/preferences'
import { useSidebarSectionMenu } from './useSidebarSectionMenu'
import { SECTION_ICONS } from './sectionIcons'

const props = defineProps<{
  sectionKey: SectionKey
  title: string
  count?: number
  /** Section directly below this one; when set, the divider resizes both. */
  nextKey?: SectionKey
  /** Keep the count hidden while the header's hover actions are shown. */
  hoverActions?: boolean
}>()

const ui = useUiStore()
const open = computed(() => ui.isSectionOpen(props.sectionKey))
const height = computed(() => ui.sectionHeight(props.sectionKey))
const icon = computed(() => SECTION_ICONS[props.sectionKey])
const { sectionMenuFor } = useSidebarSectionMenu()
const menu = computed(() => sectionMenuFor(props.sectionKey))
const layoutTick = inject<Ref<number> | undefined>('branchSidebarLayoutTick', undefined)

const root = ref<HTMLElement | null>(null)
const body = ref<HTMLElement | null>(null)
const content = ref<HTMLElement | null>(null)
const contentHeight = ref(0)

/**
 * Small sections keep their full content height instead of clipping rows.
 * Auto sections carry an explicit flex basis: relying on the intrinsic height
 * of a huge scroll container lets WebKit collapse the section to min-height,
 * leaving unused space below it. Grow fills spare space up to the natural
 * height, shrink shares overflow proportionally, and the cap keeps small
 * sections from stretching past their rows. Manually resized sections keep
 * their height as a basis but still absorb spare space after siblings close.
 */
const AUTO_MIN_CAP = 140
const sectionStyle = computed(() => {
  if (height.value != null) {
    return {
      flexGrow: 1,
      flexShrink: 0,
      flexBasis: `${height.value}px`,
      height: `${height.value}px`,
    }
  }
  if (contentHeight.value <= 0) return undefined
  const natural = contentHeight.value + 28 + 4 + (props.nextKey ? 6 : 0)
  return {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: `${natural}px`,
    minHeight: `${Math.min(natural, AUTO_MIN_CAP)}px`,
    maxHeight: `${natural}px`,
  }
})

let observer: ResizeObserver | null = null

onMounted(() => {
  const el = content.value
  if (!el) return
  const measure = (): void => {
    contentHeight.value = el.offsetHeight
  }
  measure()
  if (typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(measure)
    observer.observe(el)
  }
})

onBeforeUnmount(() => observer?.disconnect())

/** Every open section owns its scroll viewport so it can be resized in place. */
function onResizeStart(event: MouseEvent): void {
  event.preventDefault()
  event.stopPropagation()
  const current = root.value
  const next = current?.nextElementSibling as HTMLElement | null
  if (!current || !next || !props.nextKey) return
  const nextKey = props.nextKey

  const startA = current.getBoundingClientRect().height
  const startB = next.getBoundingClientRect().height
  const total = startA + startB
  const minHeight = Math.min(SECTION_HEIGHT_MIN, total / 2)
  const startY = event.clientY

  function onMove(ev: MouseEvent): void {
    const desired = startA + (ev.clientY - startY)
    const nextA = Math.min(total - minHeight, Math.max(minHeight, desired))
    ui.setSectionHeight(props.sectionKey, Math.round(nextA))
    ui.setSectionHeight(nextKey, Math.round(total - nextA))
    if (layoutTick) layoutTick.value++
  }

  function onUp(): void {
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }

  document.body.style.cursor = 'row-resize'
  document.body.style.userSelect = 'none'
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
}

function resetHeights(): void {
  ui.setSectionHeight(props.sectionKey, null)
  if (props.nextKey) ui.setSectionHeight(props.nextKey, null)
  if (layoutTick) layoutTick.value++
}
</script>

<template>
  <section
    ref="root"
    class="flex shrink flex-col select-none"
    :class="open ? 'min-h-14' : ''"
    :style="open ? sectionStyle : undefined"
  >
    <ContextMenu :items="menu">
      <div
        class="group/header relative flex h-7 w-full shrink-0 items-center gap-1 px-2 text-[11px] font-semibold tracking-wide text-[var(--color-fg-muted)] uppercase hover:text-[var(--color-fg)]"
      >
        <button
          type="button"
          class="focus-ring flex min-w-0 flex-1 items-center gap-1 text-start uppercase"
          @click="ui.toggleSection(sectionKey)"
        >
          <ChevronRight
            :size="13"
            class="shrink-0 transition-transform duration-150"
            :class="open ? 'rotate-90' : ''"
          />
          <component :is="icon" :size="13" class="shrink-0" />
          <span class="flex-1 truncate text-start">{{ title }}</span>
          <span
            v-if="count != null"
            class="font-mono text-[10px] text-[var(--color-fg-subtle)] transition-opacity duration-150"
            :class="hoverActions ? 'group-hover/header:opacity-0' : ''"
          >
            {{ count }}
          </span>
        </button>
        <div
          v-if="$slots.actions"
          class="pointer-events-none absolute end-2 top-1/2 flex -translate-y-1/2 shrink-0 items-center gap-1 bg-[var(--color-panel)] opacity-0 transition-opacity duration-150 group-hover/header:pointer-events-auto group-hover/header:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100"
        >
          <slot name="actions" />
        </div>
      </div>
    </ContextMenu>
    <Transition name="section">
      <div
        v-show="open"
        ref="body"
        class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto pb-1"
      >
        <div ref="content">
          <slot :scroller="body" />
        </div>
      </div>
    </Transition>
    <div
      v-if="open && nextKey"
      class="group relative h-1.5 shrink-0 cursor-row-resize touch-none"
      role="separator"
      aria-orientation="horizontal"
      @mousedown="onResizeStart"
      @dblclick="resetHeights"
    >
      <div
        class="pointer-events-none absolute inset-x-2 top-1/2 h-px -translate-y-1/2 bg-[var(--color-border)] transition-colors group-hover:bg-[var(--color-accent)]/70"
      />
    </div>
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
