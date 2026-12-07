import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APP_LOCALES } from '@/lib/locales'

/**
 * The flag markup lives in the SFC template, so this test reads the source and
 * asserts every shipped locale still has its own branch. Adding a locale to
 * `APP_LOCALES` without drawing a flag fails here instead of silently showing
 * the globe fallback in Settings.
 */
const source = readFileSync(resolve(import.meta.dirname, 'LocaleFlag.vue'), 'utf8')

describe('LocaleFlag coverage', () => {
  it('draws a flag for every shipped locale', () => {
    for (const locale of APP_LOCALES) {
      expect(source, `missing flag for ${locale}`).toContain(`locale === '${locale}'`)
    }
  })

  it('only draws flags for shipped locales', () => {
    const branches = [...source.matchAll(/locale === '([^']+)'/g)].map((match) => match[1])
    expect(new Set(branches)).toEqual(new Set(APP_LOCALES))
  })
})
