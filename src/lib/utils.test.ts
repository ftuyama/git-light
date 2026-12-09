import { describe, expect, it } from 'vitest'
import { branchColor, branchColorIndex, compactCount } from './utils'

describe('branchColor', () => {
  it('derives the same color index for the same branch name', () => {
    expect(branchColorIndex('feature/payment')).toBe(branchColorIndex('feature/payment'))
  })

  it('keeps the index within the lane palette', () => {
    for (const name of ['main', 'develop', 'feature/payment', 'release/2.5', '']) {
      expect(branchColorIndex(name)).toBeGreaterThanOrEqual(0)
      expect(branchColorIndex(name)).toBeLessThan(8)
    }
  })

  it('maps a branch name to its palette color', () => {
    expect(branchColor('main')).toBe(`var(--color-lane-${branchColorIndex('main')})`)
  })
})

describe('compactCount', () => {
  it('keeps counts at or below the cap as-is', () => {
    expect(compactCount(0)).toBe('0')
    expect(compactCount(99)).toBe('99')
  })

  it('collapses counts above the cap', () => {
    expect(compactCount(100)).toBe('99+')
    expect(compactCount(351)).toBe('99+')
  })
})
