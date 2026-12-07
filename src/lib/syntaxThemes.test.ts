import { describe, expect, it } from 'vitest'
import { isSyntaxThemeId, SYNTAX_THEME_IDS } from './syntaxThemes'
import { mergePreferences } from './preferences'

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
