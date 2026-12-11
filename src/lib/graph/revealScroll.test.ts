import { describe, expect, it } from 'vitest'
import { rowIsFullyVisible } from './revealScroll'

const base = { rowHeight: 40, scrollTop: 400, viewportHeight: 600 }

describe('rowIsFullyVisible', () => {
  it('accepts a row fully inside the viewport', () => {
    expect(rowIsFullyVisible({ ...base, rowTop: 500 })).toBe(true)
  })

  it('accepts a row that exactly fills the viewport edges', () => {
    expect(rowIsFullyVisible({ ...base, rowTop: 400 })).toBe(true)
    expect(rowIsFullyVisible({ ...base, rowTop: 960 })).toBe(true)
  })

  it('rejects rows above or below the viewport', () => {
    expect(rowIsFullyVisible({ ...base, rowTop: 200 })).toBe(false)
    expect(rowIsFullyVisible({ ...base, rowTop: 1200 })).toBe(false)
  })

  it('rejects rows only partially visible at either edge', () => {
    expect(rowIsFullyVisible({ ...base, rowTop: 380 })).toBe(false)
    expect(rowIsFullyVisible({ ...base, rowTop: 980 })).toBe(false)
  })
})
