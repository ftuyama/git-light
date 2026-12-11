/** True when the row sits entirely inside the visible graph viewport. */
export function rowIsFullyVisible(input: {
  rowTop: number
  rowHeight: number
  scrollTop: number
  viewportHeight: number
}): boolean {
  const rowBottom = input.rowTop + input.rowHeight
  const viewportBottom = input.scrollTop + input.viewportHeight
  return input.rowTop >= input.scrollTop && rowBottom <= viewportBottom
}
