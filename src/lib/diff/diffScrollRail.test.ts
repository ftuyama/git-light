import { describe, expect, it } from 'vitest'
import {
  scrollThumbGeometry,
  scrollTopForMarker,
  scrollTopForThumbDrag,
  scrollTopForTrackClick,
} from './diffScrollRail'

describe('scrollThumbGeometry', () => {
  it('scales the thumb by the visible fraction and positions it by scroll progress', () => {
    expect(scrollThumbGeometry(500, 2000, 1000, 1000)).toEqual({ top: 250, height: 500 })
  })

  it('clamps the thumb to a minimum height for very long documents', () => {
    expect(scrollThumbGeometry(0, 100_000, 500, 500)).toEqual({ top: 0, height: 24 })
  })

  it('fills the track when the document does not overflow', () => {
    expect(scrollThumbGeometry(0, 400, 500, 500)).toEqual({ top: 0, height: 500 })
  })

  it('clamps progress at the scroll limits', () => {
    expect(scrollThumbGeometry(-50, 2000, 1000, 1000).top).toBe(0)
    expect(scrollThumbGeometry(5000, 2000, 1000, 1000).top).toBe(500)
  })

  it('returns an empty thumb before layout is measured', () => {
    expect(scrollThumbGeometry(0, 0, 0, 0)).toEqual({ top: 0, height: 0 })
  })
})

describe('scrollTopForThumbDrag', () => {
  it('maps thumb travel to the scrollable range', () => {
    expect(scrollTopForThumbDrag(0, 250, 2000, 1000, 500, 1000)).toBe(500)
  })

  it('clamps to the scroll limits', () => {
    expect(scrollTopForThumbDrag(900, 500, 2000, 1000, 500, 1000)).toBe(1000)
    expect(scrollTopForThumbDrag(100, -500, 2000, 1000, 500, 1000)).toBe(0)
  })
})

describe('scrollTopForTrackClick', () => {
  it('centers the thumb under the pointer', () => {
    expect(scrollTopForTrackClick(500, 2000, 1000, 500, 1000)).toBe(500)
    expect(scrollTopForTrackClick(0, 2000, 1000, 500, 1000)).toBe(0)
    expect(scrollTopForTrackClick(1000, 2000, 1000, 500, 1000)).toBe(1000)
  })
})

describe('scrollTopForMarker', () => {
  it('aligns the marker start with the top of the viewport', () => {
    expect(scrollTopForMarker(0.5, 2000, 1000)).toBe(1000)
    expect(scrollTopForMarker(0.1, 2000, 1000)).toBe(200)
  })

  it('clamps markers near the end of the document', () => {
    expect(scrollTopForMarker(0.95, 2000, 1000)).toBe(1000)
  })
})
