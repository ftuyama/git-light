<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { visibleRows } from './virtualWindow'

/**
 * Windowing wrapper for one sidebar section.
 *
 * Each open section owns its own scroll viewport (`SidebarSection.vue` passes
 * it to the slot), and a real repository can have thousands of rows there:
 * erp has 1,703 remote branches and 775 tags. Mounting one row per entry —
 * each a reka-ui context-menu root — made the first paint after a tab switch
 * take ~5s. Only the rows inside the viewport are rendered; the container
 * keeps the full height so the scrollbar stays accurate.
 *
 * Fixed row heights are assumed, which holds for every windowed section (all
 * rows are `h-7` / 28px).
 */
const props = defineProps<{
  count: number
  rowHeight: number
  /** This section's own scroll viewport. */
  scroller?: HTMLElement | null
}>()

defineSlots<{ default: (props: { start: number; end: number }) => unknown }>()

/** Bumped by the sidebar whenever sections above change height. */
const layoutTick = inject<Ref<number> | undefined>('branchSidebarLayoutTick', undefined)

const list = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewportHeight = ref(0)
const listTop = ref(0)
const onScreen = ref(true)

/** Fallback to the nearest scrollable ancestor if the slot prop arrives late. */
function resolveScroller(): HTMLElement | null {
  if (props.scroller) return props.scroller
  let node = list.value?.parentElement ?? null
  while (node) {
    const overflowY = getComputedStyle(node).overflowY
    if (overflowY === 'auto' || overflowY === 'scroll') return node
    node = node.parentElement
  }
  return null
}

function measure(): void {
  const el = list.value
  const sc = boundScroller ?? resolveScroller()
  if (!el || !sc) return
  // Collapsed sections stay mounted (`v-show`); nothing shows from them.
  onScreen.value = el.offsetParent !== null
  if (!onScreen.value) return
  scrollTop.value = sc.scrollTop
  viewportHeight.value = sc.clientHeight
  listTop.value = el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop
}

const range = computed(() =>
  onScreen.value
    ? visibleRows({
        scrollTop: scrollTop.value,
        viewportHeight: viewportHeight.value,
        listTop: listTop.value,
        rowHeight: props.rowHeight,
        count: props.count,
      })
    : { start: 0, end: 0 },
)

const offset = computed(() => range.value.start * props.rowHeight)

let cleanup: (() => void) | null = null
let boundScroller: HTMLElement | null = null

function bindScroller(): void {
  const sc = resolveScroller()
  if (sc === boundScroller) return
  cleanup?.()
  cleanup = null
  boundScroller = sc
  if (!sc) return
  const onScroll = (): void => measure()
  const onResize = (): void => measure()
  sc.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onResize)
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(onResize) : null
  observer?.observe(sc)
  cleanup = () => {
    sc.removeEventListener('scroll', onScroll)
    window.removeEventListener('resize', onResize)
    observer?.disconnect()
  }
  measure()
}

onMounted(() => {
  // The section's body ref is assigned after this component mounts, hence a tick.
  void nextTick(bindScroller)
})

onBeforeUnmount(() => cleanup?.())

watch(
  () => props.scroller ?? null,
  () => void nextTick(bindScroller),
)

watch(
  () => [props.count, props.rowHeight],
  () => void nextTick(measure),
)

if (layoutTick) watch(layoutTick, () => measure())
</script>

<template>
  <div ref="list" class="relative w-full" :style="{ height: `${count * rowHeight}px` }">
    <div :style="{ transform: `translateY(${offset}px)` }">
      <slot :start="range.start" :end="range.end" />
    </div>
  </div>
</template>
