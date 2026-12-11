import { describe, expect, it } from 'vitest'
import { revealScrollAlign } from './revealScroll'

const base = { rowHeight: 40, scrollTop: 400, viewportHeight: 600 }

describe('revealScrollAlign', () => {
  it('leaves the scroll alone when the row is fully visible', () => {
    expect(revealScrollAlign({ ...base, rowTop: 500 })).toBeNull()
  })

  it('keeps the row still when it exactly fills the viewport edges', () => {
    expect(revealScrollAlign({ ...base, rowTop: 400 })).toBeNull()
    expect(revealScrollAlign({ ...base, rowTop: 960 })).toBeNull()
  })

  it('centers a row above the viewport', () => {
    expect(revealScrollAlign({ ...base, rowTop: 200 })).toBe('center')
  })

  it('centers a row below the viewport', () => {
    expect(revealScrollAlign({ ...base, rowTop: 1200 })).toBe('center')
  })

  it('centers a row only partially visible at either edge', () => {
    expect(revealScrollAlign({ ...base, rowTop: 380 })).toBe('center')
    expect(revealScrollAlign({ ...base, rowTop: 980 })).toBe('center')
  })
})
