export interface ScrollThumbGeometry {
  /** Pixel offset of the thumb from the top of the track. */
  top: number
  /** Pixel height of the thumb. */
  height: number
}

/**
 * Geometry for the vertical scroll thumb inside the diff overview rail.
 * The track has the same height as the scroller viewport, so the thumb's
 * height reflects how much of the document is visible.
 */
export function scrollThumbGeometry(
  scrollTop: number,
  contentHeight: number,
  viewportHeight: number,
  trackHeight: number,
  minHeight = 24,
): ScrollThumbGeometry {
  if (contentHeight <= 0 || viewportHeight <= 0 || trackHeight <= 0) {
    return { top: 0, height: 0 }
  }
  const visible = Math.min(viewportHeight, contentHeight)
  const height = Math.min(
    trackHeight,
    Math.max(minHeight, (visible / contentHeight) * trackHeight),
  )
  const maxScroll = contentHeight - viewportHeight
  if (maxScroll <= 0) return { top: 0, height }
  const progress = Math.max(0, Math.min(1, scrollTop / maxScroll))
  return { top: progress * (trackHeight - height), height }
}

function maxScrollFor(contentHeight: number, viewportHeight: number): number {
  return Math.max(0, contentHeight - viewportHeight)
}

/** Scroll offset after dragging the thumb by `deltaY` pixels. */
export function scrollTopForThumbDrag(
  startScrollTop: number,
  deltaY: number,
  contentHeight: number,
  viewportHeight: number,
  thumbHeight: number,
  trackHeight: number,
): number {
  const maxScroll = maxScrollFor(contentHeight, viewportHeight)
  const travel = trackHeight - thumbHeight
  if (maxScroll <= 0 || travel <= 0) return 0
  const next = startScrollTop + (deltaY / travel) * maxScroll
  return Math.max(0, Math.min(maxScroll, next))
}

/** Scroll offset that centers the thumb under a pointer at `offsetY`. */
export function scrollTopForTrackClick(
  offsetY: number,
  contentHeight: number,
  viewportHeight: number,
  thumbHeight: number,
  trackHeight: number,
): number {
  const maxScroll = maxScrollFor(contentHeight, viewportHeight)
  const travel = trackHeight - thumbHeight
  if (maxScroll <= 0 || travel <= 0) return 0
  const progress = Math.max(0, Math.min(1, (offsetY - thumbHeight / 2) / travel))
  return progress * maxScroll
}

/** Scroll offset that brings a change block to the top of the viewport. */
export function scrollTopForMarker(
  topFraction: number,
  contentHeight: number,
  viewportHeight: number,
): number {
  const maxScroll = maxScrollFor(contentHeight, viewportHeight)
  return Math.max(0, Math.min(maxScroll, topFraction * contentHeight))
}
