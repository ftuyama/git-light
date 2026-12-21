/**
 * Locale contract shared by the UI, the preference store and the vue-i18n
 * instance. Deliberately free of vue-i18n imports so node-side tests and the
 * Pinia store can use it without pulling the renderer runtime in.
 *
 * The active locale lives here (module scope) because non-component code such
 * as `format.ts` needs it synchronously; `src/locales/index.ts` registers the
 * applier that actually swaps the vue-i18n messages and `<html lang>`.
 */
export const APP_LOCALES = [
  'en',
  'pt-BR',
  'pt-PT',
  'zh-CN',
  'es',
  'fr',
  'de',
  'ja',
  'it',
  'ko',
  'ru',
  'tr',
  'pl',
  'nl',
  'id',
  'vi',
  'zh-TW',
  'uk',
  'cs',
  'sv',
  'ar',
  'hi',
  'fa',
  'he',
  'th',
  'el',
  'ro',
  'hu',
  'da',
  'fi',
  'nb',
  'bg',
  'ca',
  'hr',
  'sr',
  'sk',
  'bn',
  'ms',
] as const

export type AppLocale = (typeof APP_LOCALES)[number]

export const DEFAULT_LOCALE: AppLocale = 'en'

/** Native names, intentionally untranslated: each language lists itself. */
export const LOCALE_LABELS: Record<AppLocale, string> = {
  en: 'English',
  'pt-BR': 'Português (Brasil)',
  'pt-PT': 'Português (Portugal)',
  'zh-CN': '简体中文',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  ja: '日本語',
  it: 'Italiano',
  ko: '한국어',
  ru: 'Русский',
  tr: 'Türkçe',
  pl: 'Polski',
  nl: 'Nederlands',
  id: 'Bahasa Indonesia',
  vi: 'Tiếng Việt',
  'zh-TW': '繁體中文',
  uk: 'Українська',
  cs: 'Čeština',
  sv: 'Svenska',
  ar: 'العربية',
  hi: 'हिन्दी',
  fa: 'فارسی',
  he: 'עברית',
  th: 'ไทย',
  el: 'Ελληνικά',
  ro: 'Română',
  hu: 'Magyar',
  da: 'Dansk',
  fi: 'Suomi',
  nb: 'Norsk bokmål',
  bg: 'Български',
  ca: 'Català',
  hr: 'Hrvatski',
  sr: 'Српски',
  sk: 'Slovenčina',
  bn: 'বাংলা',
  ms: 'Bahasa Melayu',
}

/** Locales written right-to-left; the app sets `<html dir>` from this. */
const RTL_LOCALES: ReadonlySet<AppLocale> = new Set<AppLocale>(['ar', 'fa', 'he'])

export function isRtlLocale(locale: AppLocale): boolean {
  return RTL_LOCALES.has(locale)
}

const PT_PT_VARIANTS: ReadonlySet<string> = new Set([
  'pt-pt',
  'pt-ao',
  'pt-mz',
  'pt-cv',
  'pt-gw',
  'pt-st',
  'pt-tl',
  'pt-mo',
])

export function isAppLocale(value: unknown): value is AppLocale {
  return typeof value === 'string' && (APP_LOCALES as readonly string[]).includes(value)
}

/**
 * Maps a BCP-47 tag from the OS/browser onto a supported locale. Returns
 * `null` when nothing matches, so callers can decide whether to fall back.
 */
export function normalizeLocale(raw: string | null | undefined): AppLocale | null {
  if (!raw) return null
  const tag = raw.trim().replace(/_/g, '-').toLowerCase()
  if (!tag) return null
  if (tag === 'en' || tag.startsWith('en-')) return 'en'
  // Bare `pt` and Brazilian variants use pt-BR; European-standard variants
  // (Portugal, PALOP countries, Timor-Leste, Macau) use the pt-PT catalog.
  if (tag === 'pt' || tag === 'pt-br') return 'pt-BR'
  if (PT_PT_VARIANTS.has(tag)) return 'pt-PT'
  // Other Portuguese variants keep the historical pt-BR fallback.
  if (tag.startsWith('pt-')) return 'pt-BR'
  // Simplified Chinese: zh, zh-CN, zh-Hans, zh-SG. Traditional (zh-TW/HK/Hant)
  // is a different catalog we do not ship yet, so it falls through.
  if (tag === 'zh' || tag === 'zh-cn' || tag === 'zh-hans' || tag === 'zh-sg') return 'zh-CN'
  // Spanish reads the same across regional variants (es-419, es-MX, …).
  if (tag === 'es' || tag.startsWith('es-')) return 'es'
  // French: fr, fr-FR, fr-CA, … all read fine in the single catalog.
  if (tag === 'fr' || tag.startsWith('fr-')) return 'fr'
  // German: de, de-DE, de-AT, de-CH, …
  if (tag === 'de' || tag.startsWith('de-')) return 'de'
  if (tag === 'ja' || tag.startsWith('ja-')) return 'ja'
  // Italian: it, it-IT, it-CH, …
  if (tag === 'it' || tag.startsWith('it-')) return 'it'
  // Korean: ko, ko-KR, ko-KP, …
  if (tag === 'ko' || tag.startsWith('ko-')) return 'ko'
  // Russian: ru, ru-RU, …
  if (tag === 'ru' || tag.startsWith('ru-')) return 'ru'
  // Turkish: tr, tr-TR, …
  if (tag === 'tr' || tag.startsWith('tr-')) return 'tr'
  // Polish: pl, pl-PL, …
  if (tag === 'pl' || tag.startsWith('pl-')) return 'pl'
  // Dutch: nl, nl-NL, nl-BE, …
  if (tag === 'nl' || tag.startsWith('nl-')) return 'nl'
  // Indonesian: id, id-ID, …
  if (tag === 'id' || tag.startsWith('id-')) return 'id'
  // Vietnamese: vi, vi-VN, …
  if (tag === 'vi' || tag.startsWith('vi-')) return 'vi'
  // Traditional Chinese: zh-TW, zh-HK, zh-MO, zh-Hant.
  if (tag === 'zh-tw' || tag === 'zh-hk' || tag === 'zh-mo' || tag === 'zh-hant') return 'zh-TW'
  if (tag === 'uk' || tag.startsWith('uk-')) return 'uk'
  if (tag === 'cs' || tag.startsWith('cs-')) return 'cs'
  if (tag === 'sv' || tag.startsWith('sv-')) return 'sv'
  if (tag === 'ar' || tag.startsWith('ar-')) return 'ar'
  if (tag === 'hi' || tag.startsWith('hi-')) return 'hi'
  if (tag === 'fa' || tag.startsWith('fa-')) return 'fa'
  if (tag === 'he' || tag.startsWith('he-')) return 'he'
  if (tag === 'th' || tag.startsWith('th-')) return 'th'
  if (tag === 'el' || tag.startsWith('el-')) return 'el'
  if (tag === 'ro' || tag.startsWith('ro-')) return 'ro'
  if (tag === 'hu' || tag.startsWith('hu-')) return 'hu'
  if (tag === 'da' || tag.startsWith('da-')) return 'da'
  if (tag === 'fi' || tag.startsWith('fi-')) return 'fi'
  // Norwegian: ship Bokmål for `nb` and the macrolanguage `no`. Nynorsk (`nn`)
  // is a separate written standard and stays unsupported.
  if (tag === 'nb' || tag.startsWith('nb-') || tag === 'no' || tag.startsWith('no-')) return 'nb'
  if (tag === 'bg' || tag.startsWith('bg-')) return 'bg'
  if (tag === 'ca' || tag.startsWith('ca-')) return 'ca'
  if (tag === 'hr' || tag.startsWith('hr-')) return 'hr'
  // Serbian ships in Cyrillic; Latin-script tags still select it because the
  // UI language, not the script tag, is what users are choosing.
  if (tag === 'sr' || tag.startsWith('sr-')) return 'sr'
  if (tag === 'sk' || tag.startsWith('sk-')) return 'sk'
  if (tag === 'bn' || tag.startsWith('bn-')) return 'bn'
  if (tag === 'ms' || tag.startsWith('ms-')) return 'ms'
  return null
}

/** Best-effort locale from the browser/navigator, used outside Tauri. */
export function detectBrowserLocale(): AppLocale | null {
  if (typeof navigator === 'undefined') return null
  const candidates = [...(navigator.languages ?? []), navigator.language]
  for (const candidate of candidates) {
    const resolved = normalizeLocale(candidate)
    if (resolved) return resolved
  }
  return null
}

let currentLocale: AppLocale = DEFAULT_LOCALE
let applier: ((locale: AppLocale) => void) | null = null

/** Registered by `src/locales/index.ts` once vue-i18n is installed. */
export function registerLocaleApplier(fn: (locale: AppLocale) => void): void {
  applier = fn
  fn(currentLocale)
}

/** Switches the active locale everywhere it is observable. */
export function applyLocale(locale: AppLocale): void {
  currentLocale = locale
  applier?.(locale)
}

/** Locale currently applied to the UI; safe to read from plain modules. */
export function getAppLocale(): AppLocale {
  return currentLocale
}
