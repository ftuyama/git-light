import { describe, expect, it } from 'vitest'
import {
  defaultPreferences,
  mergePreferences,
  sanitizeHiddenStashesByRepo,
} from './preferences'

describe('hidden stashes', () => {
  it('defaults to no hidden stashes', () => {
    expect(defaultPreferences().hiddenStashesByRepo).toEqual([])
  })

  it('keeps valid entries, trims shas and dedupes', () => {
    expect(
      sanitizeHiddenStashesByRepo([
        { path: '/repo', shas: [' abc', 'abc', 'def'] },
        { path: '', shas: ['ignored'] },
        { path: '/empty', shas: [] },
        { nope: true },
      ]),
    ).toEqual([{ path: '/repo', shas: ['abc', 'def'] }])
  })

  it('merges saved entries over the defaults', () => {
    const merged = mergePreferences({
      hiddenStashesByRepo: [{ path: '/repo', shas: ['abc'] }],
    })
    expect(merged.hiddenStashesByRepo).toEqual([{ path: '/repo', shas: ['abc'] }])
  })
})
