import { baseCompile } from '@intlify/message-compiler'
import { describe, expect, it } from 'vitest'
import { APP_LOCALES, DEFAULT_LOCALE, type AppLocale } from '@/lib/locales'
import { PLURAL_CATEGORY_ORDER, i18n } from './index'

/**
 * Guards the catalogs against drift: every locale must expose exactly the same
 * keys as English. New strings land in `en` first, then in every other locale
 * in the same change — this test is what makes that mechanical rule enforceable.
 */
const catalogModules = import.meta.glob('./*/[a-z]*.json', { eager: true }) as Record<
  string,
  { default: unknown }
>

type Catalog = Record<string, Record<string, unknown>>

const catalogs: Catalog = {}

for (const [path, module] of Object.entries(catalogModules)) {
  const match = /^\.\/([^/]+)\/([^/]+)\.json$/.exec(path)
  if (!match) continue
  const [, locale, domain] = match
  catalogs[locale] ??= {}
  catalogs[locale]![domain!] = module.default as Record<string, unknown>
}

const LOCALES = APP_LOCALES.filter((locale) => locale !== DEFAULT_LOCALE)

function flatten(value: unknown, prefix = ''): Map<string, string> {
  const flat = new Map<string, string>()
  if (value === null || typeof value !== 'object') {
    flat.set(prefix, String(value))
    return flat
  }
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const next = prefix ? `${prefix}.${key}` : key
    if (child !== null && typeof child === 'object') {
      for (const [k, v] of flatten(child, next)) flat.set(k, v)
    } else {
      flat.set(next, String(child))
    }
  }
  return flat
}

const english = catalogs[DEFAULT_LOCALE] ?? {}
const englishDomains = Object.keys(english).sort()

describe('locale catalogs', () => {
  it('ships every domain for the default locale', () => {
    expect(englishDomains.length).toBeGreaterThan(0)
  })

  for (const locale of LOCALES) {
    it(`${locale} has the same domains as ${DEFAULT_LOCALE}`, () => {
      expect(Object.keys(catalogs[locale] ?? {}).sort()).toEqual(englishDomains)
    })

    it(`${locale} has the same keys as ${DEFAULT_LOCALE}`, () => {
      const missing: string[] = []
      const extra: string[] = []
      for (const domain of englishDomains) {
        const base = flatten(english[domain])
        const target = flatten(catalogs[locale]?.[domain] ?? {})
        for (const key of base.keys()) {
          if (!target.has(key)) missing.push(`${domain}:${key}`)
        }
        for (const key of target.keys()) {
          if (!base.has(key)) extra.push(`${domain}:${key}`)
        }
      }
      expect({ missing, extra }).toEqual({ missing: [], extra: [] })
    })

    it(`${locale} has no empty translations`, () => {
      const empty: string[] = []
      for (const domain of englishDomains) {
        for (const [key, value] of flatten(catalogs[locale]?.[domain] ?? {})) {
          if (!value.trim()) empty.push(`${domain}:${key}`)
        }
      }
      expect(empty).toEqual([])
    })
  }

  it('every message compiles as a vue-i18n message', () => {
    const failures: string[] = []
    for (const locale of [DEFAULT_LOCALE, ...LOCALES]) {
      for (const domain of englishDomains) {
        for (const [key, value] of flatten(catalogs[locale]?.[domain] ?? {})) {
          const errors: unknown[] = []
          baseCompile(value, { onError: (error) => errors.push(error) })
          if (errors.length) failures.push(`${locale}/${domain}:${key}`)
        }
      }
    }
    expect(failures).toEqual([])
  })

  it('preserves every interpolation placeholder of the English message', () => {
    const failures: string[] = []
    const placeholders = (value: string) =>
      [...new Set([...value.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((match) => match[1]!))].sort()
    for (const locale of LOCALES) {
      for (const domain of englishDomains) {
        const base = flatten(english[domain])
        const target = flatten(catalogs[locale]?.[domain] ?? {})
        for (const [key, source] of base) {
          const expected = placeholders(source)
          const actual = placeholders(target.get(key) ?? '')
          if (expected.join() !== actual.join()) {
            failures.push(`${locale}/${domain}:${key} expected {${expected}} got {${actual}}`)
          }
        }
      }
    }
    expect(failures).toEqual([])
  })
})

const SINGLE_FORM_LOCALES = new Set([
  'hu',
  'id',
  'ja',
  'ko',
  'ms',
  'th',
  'tr',
  'vi',
  'zh-CN',
  'zh-TW',
])

describe('plural forms', () => {
  it('every locale uses the declared number of plural forms', () => {
    const failures: string[] = []
    for (const locale of [DEFAULT_LOCALE, ...LOCALES]) {
      const declared = PLURAL_CATEGORY_ORDER[locale]?.length
      const expected = SINGLE_FORM_LOCALES.has(locale) ? 1 : (declared ?? 2)
      if (SINGLE_FORM_LOCALES.has(locale) && declared) {
        failures.push(`${locale} is single-form but also declares a plural category order`)
      }
      for (const domain of englishDomains) {
        const base = flatten(english[domain])
        const target = flatten(catalogs[locale]?.[domain] ?? {})
        for (const [key, source] of base) {
          if (!source.includes('|')) continue
          const forms = (target.get(key) ?? '').split('|').length
          if (forms !== expected) {
            failures.push(`${locale}/${domain}:${key} has ${forms} forms, expected ${expected}`)
          }
        }
      }
    }
    expect(failures).toEqual([])
  })

  it('selects Russian, Polish and French plural categories correctly', () => {
    const t = (locale: AppLocale, count: number) =>
      i18n.global.t('common.count.commits', { count }, { locale })

    expect([0, 1, 2, 5, 21, 22].map((count) => t('ru', count))).toEqual([
      '0 коммитов',
      '1 коммит',
      '2 коммита',
      '5 коммитов',
      '21 коммит',
      '22 коммита',
    ])
    expect([0, 1, 2, 5, 21, 22].map((count) => t('pl', count))).toEqual([
      '0 commitów',
      '1 commit',
      '2 commity',
      '5 commitów',
      '21 commitów',
      '22 commity',
    ])
    expect([0, 1, 2].map((count) => t('fr', count))).toEqual([
      '0 commit',
      '1 commit',
      '2 commits',
    ])
  })
})
