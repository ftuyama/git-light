import { describe, expect, it } from 'vitest'
import { widestLine } from './widestLine'

describe('widestLine', () => {
  it('returns the longest line', () => {
    expect(widestLine(['a', 'aaaa', 'aa'])).toBe('aaaa')
  })

  it('accounts for tabs when picking the widest line', () => {
    expect(widestLine(['1234567890', '\t\t\t'])).toBe('\t\t\t')
  })

  it('aligns tabs to tab stops instead of counting fixed columns', () => {
    // "  \ta" is 5 columns wide: two spaces, then a tab to column 4, then "a".
    expect(widestLine(['  \ta', '123456'])).toBe('123456')
  })

  it('is empty when there are no lines', () => {
    expect(widestLine([])).toBe('')
  })
})
