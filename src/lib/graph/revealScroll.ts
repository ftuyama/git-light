/**
 * How the graph should move to reveal a row. Mirrors GitKraken: a row already
 * fully inside the viewport leaves the scroll alone; a row outside (or only
 * partially visible) is centered vertically.
 */
export function revealScrollAlign(input: {
  rowTop: number
  rowHeight: number
  scrollTop: number
  viewportHeight: number
}): 'center' | null {
  const rowBottom = input.rowTop + input.rowHeight
  const viewportBottom = input.scrollTop + input.viewportHeight
  const fullyVisible = input.rowTop >= input.scrollTop && rowBottom <= viewportBottom
  return fullyVisible ? null : 'center'
}
