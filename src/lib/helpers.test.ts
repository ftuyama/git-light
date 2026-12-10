import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { mergeMetaForMode } from './mergeMode'
import { currentBackend, isTauri } from './backend'
import { isSyntaxThemeId, SYNTAX_THEME_IDS } from './syntaxThemes'
import { mergePreferences } from './preferences'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('mergeMetaForMode', () => {
  it('maps merge modes to action meta flags', () => {
    expect(mergeMetaForMode('default')).toEqual({})
    expect(mergeMetaForMode('ff-only')).toEqual({ ffOnly: true })
    expect(mergeMetaForMode('no-ff')).toEqual({ noFf: true })
    expect(mergeMetaForMode('squash')).toEqual({ squash: true })
  })
})

describe('backend detector (Tauri scaffold)', () => {
  it('reports no native backend inside vitest', () => {
    expect(isTauri()).toBe(false)
    expect(currentBackend()).toBe('web')
  })
})

/**
 * The packaged webview enforces every CSP it receives, so a second copy in the
 * HTML silently shadowed tauri.conf.json and dropped Shiki's inline token
 * colors in release builds only. Keep one source of truth.
 */
describe('app CSP', () => {
  it('is declared only in tauri.conf.json, not in index.html', () => {
    expect(read('../../index.html')).not.toMatch(/http-equiv=["']Content-Security-Policy/i)
  })

  it('allows the inline styles Shiki emits for tokens', () => {
    const conf = JSON.parse(read('../../src-tauri/tauri.conf.json')) as {
      app: { security: { csp: string } }
    }
    expect(conf.app.security.csp).toContain("style-src 'self' 'unsafe-inline'")
  })
})

describe('syntax theme preference', () => {
  it('accepts every shipped palette and nothing else', () => {
    for (const id of SYNTAX_THEME_IDS) expect(isSyntaxThemeId(id)).toBe(true)
    expect(isSyntaxThemeId('solarized')).toBe(false)
    expect(isSyntaxThemeId(null)).toBe(false)
  })

  it('defaults to following the app theme', () => {
    expect(mergePreferences(null).syntaxTheme).toBe('app')
    expect(mergePreferences({ syntaxTheme: 'monokai' }).syntaxTheme).toBe('monokai')
    expect(mergePreferences({ syntaxTheme: 'nope' as never }).syntaxTheme).toBe('app')
  })
})
