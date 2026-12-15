import { describe, expect, it } from 'vitest'
import { buildMockBlame } from './mockBlame'
import { generateAwesomeShop } from './generateAwesomeShop'

describe('buildMockBlame', () => {
  it('returns contiguous blame lines with matching file history', () => {
    const authors = generateAwesomeShop(20).authors
    const now = Date.UTC(2026, 11, 15)
    const { blame, history } = buildMockBlame('docs/elliptical.ts', authors, now)
    expect(blame.path).toBe('docs/elliptical.ts')
    expect(blame.language).toBe('typescript')
    expect(blame.lines.map((line) => line.lineNumber)).toEqual(
      blame.lines.map((_, index) => index + 1),
    )
    expect(history.length).toBeGreaterThan(1)
    expect(new Set(history.map((entry) => entry.sha)).size).toBe(history.length)
    expect(blame.lines.every((line) => history.some((entry) => entry.sha === line.commitSha))).toBe(
      true,
    )
  })
})
