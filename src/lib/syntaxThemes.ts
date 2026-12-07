/**
 * Syntax palettes for the code shown in diffs and blame.
 *
 * The palettes live in `assets/theme.css` under `[data-syntax='…']`; this
 * module only owns the identifiers and the picker catalog so the setting can be
 * validated and persisted. `app` means "follow the app theme" and is applied by
 * removing the attribute. `lib/diff/highlight.ts` maps the same ids to their
 * Shiki theme, which paints the actual diff (the CSS palettes are used by the
 * settings preview).
 */

export const SYNTAX_THEME_IDS = [
  'app',
  'gitkraken',
  'github-dark',
  'one-dark',
  'dracula',
  'monokai',
] as const

export type SyntaxThemeId = (typeof SYNTAX_THEME_IDS)[number]

export const DEFAULT_SYNTAX_THEME: SyntaxThemeId = 'app'

export interface SyntaxThemeDefinition {
  id: SyntaxThemeId
  /** Catalog keys in `settings.syntaxThemes.*`; translated at render time. */
  labelKey: string
}

export const SYNTAX_THEMES: SyntaxThemeDefinition[] = SYNTAX_THEME_IDS.map((id) => ({
  id,
  labelKey: `settings.syntaxThemes.${id}`,
}))

/** Applies a palette to the diff code; `app` clears the override. */
export function applySyntaxTheme(theme: SyntaxThemeId): void {
  const root = document.documentElement
  if (theme === DEFAULT_SYNTAX_THEME) {
    delete root.dataset.syntax
    return
  }
  root.dataset.syntax = theme
}

export function isSyntaxThemeId(value: unknown): value is SyntaxThemeId {
  return typeof value === 'string' && (SYNTAX_THEME_IDS as readonly string[]).includes(value)
}
