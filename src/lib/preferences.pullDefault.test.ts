import { describe, expect, it } from 'vitest'
import { DEFAULT_PULL_DEFAULT, mergePreferences, sanitizePullDefault } from './preferences'

describe('pull default preference', () => {
  it('defaults to fast-forward if possible', () => {
    expect(DEFAULT_PULL_DEFAULT).toBe('ff')
  })

  it('accepts every pull mode', () => {
    for (const mode of ['fetch-all', 'ff', 'ff-only', 'rebase'] as const) {
      expect(sanitizePullDefault(mode)).toBe(mode)
    }
  })

  it('falls back to the default for unknown values', () => {
    expect(sanitizePullDefault('merge')).toBe(DEFAULT_PULL_DEFAULT)
    expect(sanitizePullDefault(undefined)).toBe(DEFAULT_PULL_DEFAULT)
  })

  it('round-trips through mergePreferences', () => {
    expect(mergePreferences({ pullDefault: 'rebase' }).pullDefault).toBe('rebase')
    expect(mergePreferences({ pullDefault: 'merge' as never }).pullDefault).toBe(
      DEFAULT_PULL_DEFAULT,
    )
  })
})
