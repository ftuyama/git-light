import { DEFAULT_CUSTOM_THEME, type CustomTheme } from './customTheme'

const THEME_IDS = [
  'default',
  'dracula',
  'light',
  'claude',
  'tokyo-night',
  'nord',
  'gruvbox',
  'rose-pine',
  'one-dark',
  'solarized-light',
  'custom',
] as const
export type ThemeId = (typeof THEME_IDS)[number]

export const THEME_PREFERENCES = [...THEME_IDS, 'system'] as const
export type ThemePreference = (typeof THEME_PREFERENCES)[number]

export interface ThemeDefinition {
  id: ThemePreference
  /** Catalog keys in `settings.themes.*`; translated at render time. */
  labelKey: string
  descriptionKey: string
  swatches: string[]
}

/** Preview swatches: background, surface, accent, foreground. */
const THEME_SWATCHES: Record<ThemePreference, readonly [string, string, string, string]> = {
  default: ['#12151a', '#1b2028', '#6e9fff', '#e6edf3'],
  dracula: ['#282a36', '#44475a', '#bd93f9', '#f8f8f2'],
  light: ['#ffffff', '#f6f8fa', '#0969da', '#1f2328'],
  claude: ['#141413', '#252320', '#d97757', '#faf9f5'],
  'tokyo-night': ['#1a1b26', '#24283b', '#7aa2f7', '#c0caf5'],
  nord: ['#2e3440', '#3b4252', '#88c0d0', '#eceff4'],
  gruvbox: ['#282828', '#3c3836', '#fabd2f', '#ebdbb2'],
  'rose-pine': ['#191724', '#26233a', '#c4a7e7', '#e0def4'],
  'one-dark': ['#282c34', '#2c313a', '#61afef', '#abb2bf'],
  'solarized-light': ['#fdf6e3', '#eee8d5', '#268bd2', '#586e75'],
  // Custom themes have no fixed palette; keep the dark defaults for the preview.
  custom: ['#12151a', '#1b2028', '#6e9fff', '#e6edf3'],
  system: ['#12151a', '#ffffff', '#6e9fff', '#0969da'],
}

export const THEMES: ThemeDefinition[] = THEME_PREFERENCES.map((id) => ({
  id,
  labelKey: `settings.themes.${id}.label`,
  descriptionKey: `settings.themes.${id}.description`,
  swatches: [...THEME_SWATCHES[id]],
}))

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === 'string' && (THEME_PREFERENCES as readonly string[]).includes(value)
}

function prefersDarkColorScheme(): boolean {
  // No media-query support means we cannot detect a preference: stay light
  // rather than opting users into dark mode unasked.
  if (typeof globalThis.matchMedia !== 'function') {
    return false
  }
  return globalThis.matchMedia('(prefers-color-scheme: dark)').matches
}

export function resolveTheme(preference: ThemePreference): ThemeId {
  if (preference === 'system') {
    return prefersDarkColorScheme() ? 'default' : 'light'
  }
  return preference
}

export function themeAppColor(preference: ThemePreference, custom?: CustomTheme): string {
  const resolved = resolveTheme(preference)
  if (resolved === 'custom') return custom?.app ?? DEFAULT_CUSTOM_THEME.app
  // The first swatch is the theme's window background color.
  return THEME_SWATCHES[resolved][0]
}
