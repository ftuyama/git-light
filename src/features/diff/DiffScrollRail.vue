<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { DiffScrollMarker } from '@/lib/diff/diffScrollMarkers'
import {
  scrollThumbGeometry,
  scrollTopForMarker,
  scrollTopForThumbDrag,
  scrollTopForTrackClick,
} from '@/lib/diff/diffScrollRail'

const props = defineProps<{
  /** Element whose vertical scroll this rail reflects and controls. */
  scroller: HTMLElement | null
  /** Change blocks to paint over the track; clicking one jumps to it. */
  markers: DiffScrollMarker[]
  /** Full scrollable height in pixels. */
  contentHeight: number
}>()

const MIN_THUMB_HEIGHT = 24

const trackEl = ref<HTMLElement | null>(null)
const scrollTop = ref(0)
const viewportHeight = ref(0)
const dragging = ref(false)

let scrollTarget: HTMLElement | null = null
let resizeObserver: ResizeObserver | undefined
let drag: { startY: number; startScrollTop: number } | null = null

const thumb = computed(() =>
  scrollThumbGeometry(
    scrollTop.value,
    props.contentHeight,
    viewportHeight.value,
    viewportHeight.value,
    MIN_THUMB_HEIGHT,
  ),
)

const scrollable = computed(() => props.contentHeight > viewportHeight.value + 1)

function onScroll(): void {
  scrollTop.value = scrollTarget?.scrollTop ?? 0
}

function syncMetrics(): void {
  viewportHeight.value = scrollTarget?.clientHeight ?? 0
  scrollTop.value = scrollTarget?.scrollTop ?? 0
}

function detach(): void {
  scrollTarget?.removeEventListener('scroll', onScroll)
  scrollTarget = null
  resizeObserver?.disconnect()
  resizeObserver = undefined
}

watch(
  () => props.scroller,
  (el) => {
    detach()
    if (!el) {
      viewportHeight.value = 0
      scrollTop.value = 0
      return
    }
    scrollTarget = el
    el.addEventListener('scroll', onScroll, { passive: true })
    resizeObserver = new ResizeObserver(syncMetrics)
    resizeObserver.observe(el)
    syncMetrics()
  },
  { immediate: true, flush: 'post' },
)

onBeforeUnmount(detach)

function setScrollTop(top: number): void {
  const el = props.scroller
  if (!el) return
  const max = Math.max(0, el.scrollHeight - el.clientHeight)
  el.scrollTop = Math.max(0, Math.min(max, top))
}

function onMarkerClick(marker: DiffScrollMarker): void {
  setScrollTop(scrollTopForMarker(marker.top, props.contentHeight, viewportHeight.value))
}

function onTrackPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return
  const track = trackEl.value
  if (!track) return
  const rect = track.getBoundingClientRect()
  setScrollTop(
    scrollTopForTrackClick(
      event.clientY - rect.top,
      props.contentHeight,
      viewportHeight.value,
      thumb.value.height,
      rect.height,
    ),
  )
}

function onThumbPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return
  const el = props.scroller
  if (!el) return
  event.preventDefault()
  event.stopPropagation()
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  drag = { startY: event.clientY, startScrollTop: el.scrollTop }
  dragging.value = true
}

function onThumbPointerMove(event: PointerEvent): void {
  if (!drag) return
  setScrollTop(
    scrollTopForThumbDrag(
      drag.startScrollTop,
      event.clientY - drag.startY,
      props.contentHeight,
      viewportHeight.value,
      thumb.value.height,
      viewportHeight.value,
    ),
  )
}

function onThumbPointerUp(event: PointerEvent): void {
  if (!drag) return
  drag = null
  dragging.value = false
  const target = event.currentTarget as HTMLElement
  if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId)
}

function onRailWheel(event: WheelEvent): void {
  const el = props.scroller
  if (!el) return
  el.scrollTop += event.deltaY
}
</script>

<template>
  <!-- Combined overview rail and vertical scrollbar: red = removal, green =
       addition, with the scroll thumb layered on top. -->
  <aside
    class="relative w-4 min-h-0 shrink-0 overflow-hidden border-s border-[var(--color-border)] bg-[var(--color-panel)]/30 select-none"
    aria-hidden="true"
    @wheel.prevent="onRailWheel"
  >
    <div
      ref="trackEl"
      class="relative w-full cursor-pointer"
      :style="{ height: `${viewportHeight}px` }"
      @pointerdown="onTrackPointerDown"
    >
      <div
        v-for="(marker, index) in markers"
        :key="index"
        data-diff-marker
        class="absolute right-0 left-0 flex cursor-pointer gap-px"
        :style="{
          top: `${marker.top * 100}%`,
          height: `${marker.height * 100}%`,
          minHeight: '3px',
        }"
        @pointerdown.stop
        @click="onMarkerClick(marker)"
      >
        <template v-if="marker.hasDel && marker.hasAdd">
          <span class="h-full flex-1 bg-[var(--color-danger)]/40" />
          <span class="h-full flex-1 bg-[var(--color-success)]/40" />
        </template>
        <span
          v-else
          class="h-full w-full"
          :class="marker.hasDel ? 'bg-[var(--color-danger)]/40' : 'bg-[var(--color-success)]/40'"
        />
      </div>
      <div
        v-if="scrollable"
        data-scroll-thumb
        class="absolute inset-x-[3px] top-0 touch-none rounded-full"
        :class="dragging
          ? 'cursor-grabbing bg-[var(--color-fg)]/50'
          : 'cursor-grab bg-[var(--color-fg)]/30 transition-colors hover:bg-[var(--color-fg)]/45'"
        :style="{ height: `${thumb.height}px`, transform: `translateY(${thumb.top}px)` }"
        @pointerdown="onThumbPointerDown"
        @pointermove="onThumbPointerMove"
        @pointerup="onThumbPointerUp"
        @pointercancel="onThumbPointerUp"
      />
    </div>
  </aside>
</template>
