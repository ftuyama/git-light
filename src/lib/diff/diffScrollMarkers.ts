export interface ScrollMarkerRow {
  hasDel: boolean
  hasAdd: boolean
}

export interface DiffScrollMarker {
  /** Fraction of the document height where the band starts (0–1). */
  top: number
  /** Fraction of the document height the band spans (0–1). */
  height: number
  hasDel: boolean
  hasAdd: boolean
}

/**
 * Groups contiguous changed rows into bands for the scrollbar overview.
 * Positions are fractions of the total row height, so they survive
 * virtualization and variable row heights (word wrap).
 */
export function buildScrollMarkers(
  rows: readonly ScrollMarkerRow[],
  rowHeight: (index: number) => number,
): DiffScrollMarker[] {
  const starts: number[] = []
  let total = 0
  for (let index = 0; index < rows.length; index++) {
    starts.push(total)
    total += rowHeight(index)
  }
  starts.push(total)
  if (total <= 0) return []

  const markers: DiffScrollMarker[] = []
  let index = 0
  while (index < rows.length) {
    const row = rows[index]!
    if (!row.hasDel && !row.hasAdd) {
      index++
      continue
    }
    let end = index + 1
    let hasDel = row.hasDel
    let hasAdd = row.hasAdd
    while (end < rows.length && (rows[end]!.hasDel || rows[end]!.hasAdd)) {
      hasDel ||= rows[end]!.hasDel
      hasAdd ||= rows[end]!.hasAdd
      end++
    }
    markers.push({
      top: starts[index]! / total,
      height: (starts[end]! - starts[index]!) / total,
      hasDel,
      hasAdd,
    })
    index = end
  }
  return markers
}
