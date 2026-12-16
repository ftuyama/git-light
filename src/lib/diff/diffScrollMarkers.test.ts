import { describe, expect, it } from 'vitest'
import { buildScrollMarkers } from './diffScrollMarkers'

const row = (hasDel: boolean, hasAdd: boolean) => ({ hasDel, hasAdd })
const uniformHeight = () => 10

describe('buildScrollMarkers', () => {
  it('returns no markers for unchanged rows', () => {
    expect(buildScrollMarkers([row(false, false), row(false, false)], uniformHeight)).toEqual([])
  })

  it('maps a pure removal band to its fraction of the document', () => {
    const rows = [row(false, false), row(true, false), row(true, false), row(false, false)]
    expect(buildScrollMarkers(rows, uniformHeight)).toEqual([
      { top: 0.25, height: 0.5, hasDel: true, hasAdd: false },
    ])
  })

  it('groups a modification as one band with both flags', () => {
    const rows = [row(false, false), row(true, true), row(false, false)]
    expect(buildScrollMarkers(rows, uniformHeight)).toEqual([
      { top: 1 / 3, height: 1 / 3, hasDel: true, hasAdd: true },
    ])
  })

  it('splits non-contiguous changes into separate bands', () => {
    const rows = [row(false, true), row(false, false), row(true, false)]
    const markers = buildScrollMarkers(rows, uniformHeight)
    expect(markers).toEqual([
      { top: 0, height: 1 / 3, hasDel: false, hasAdd: true },
      { top: 2 / 3, height: 1 / 3, hasDel: true, hasAdd: false },
    ])
  })

  it('uses variable row heights for offsets', () => {
    const rows = [row(false, false), row(true, false)]
    const heights = [30, 10]
    const markers = buildScrollMarkers(rows, (index) => heights[index]!)
    expect(markers).toEqual([{ top: 0.75, height: 0.25, hasDel: true, hasAdd: false }])
  })

  it('returns no markers when there is no height', () => {
    expect(buildScrollMarkers([row(true, false)], () => 0)).toEqual([])
  })
})
