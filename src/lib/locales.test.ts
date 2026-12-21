import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  APP_LOCALES,
  DEFAULT_LOCALE,
  LOCALE_LABELS,
  applyLocale,
  getAppLocale,
  isAppLocale,
  isRtlLocale,
  normalizeLocale,
  registerLocaleApplier,
} from './locales'

afterEach(() => {
  applyLocale(DEFAULT_LOCALE)
})

describe('isAppLocale', () => {
  it('accepts every shipped locale', () => {
    for (const locale of APP_LOCALES) expect(isAppLocale(locale)).toBe(true)
  })

  it('rejects unknown or non-string values', () => {
    expect(isAppLocale('is')).toBe(false)
    expect(isAppLocale('en-US')).toBe(false)
    expect(isAppLocale(null)).toBe(false)
    expect(isAppLocale(undefined)).toBe(false)
    expect(isAppLocale(42)).toBe(false)
  })
})

describe('normalizeLocale', () => {
  it('maps English variants', () => {
    expect(normalizeLocale('en')).toBe('en')
    expect(normalizeLocale('en-US')).toBe('en')
    expect(normalizeLocale('en_GB')).toBe('en')
  })

  it('separates Brazilian and European Portuguese variants', () => {
    expect(normalizeLocale('pt')).toBe('pt-BR')
    expect(normalizeLocale('pt-BR')).toBe('pt-BR')
    expect(normalizeLocale('pt-PT')).toBe('pt-PT')
    for (const tag of ['pt-AO', 'pt-MZ', 'pt-CV', 'pt-GW', 'pt-ST', 'pt-TL', 'pt-MO']) {
      expect(normalizeLocale(tag)).toBe('pt-PT')
    }
    expect(normalizeLocale('pt-Latn')).toBe('pt-BR')
  })

  it('maps simplified and traditional Chinese', () => {
    expect(normalizeLocale('zh')).toBe('zh-CN')
    expect(normalizeLocale('zh-CN')).toBe('zh-CN')
    expect(normalizeLocale('zh-Hans')).toBe('zh-CN')
    expect(normalizeLocale('zh-SG')).toBe('zh-CN')
    expect(normalizeLocale('ZH_cn')).toBe('zh-CN')
    expect(normalizeLocale('zh-TW')).toBe('zh-TW')
    expect(normalizeLocale('zh-HK')).toBe('zh-TW')
    expect(normalizeLocale('zh-Hant')).toBe('zh-TW')
  })

  it('maps Spanish variants', () => {
    expect(normalizeLocale('es')).toBe('es')
    expect(normalizeLocale('es-ES')).toBe('es')
    expect(normalizeLocale('es-419')).toBe('es')
  })

  it('maps French variants', () => {
    expect(normalizeLocale('fr')).toBe('fr')
    expect(normalizeLocale('fr-FR')).toBe('fr')
    expect(normalizeLocale('fr-CA')).toBe('fr')
  })

  it('maps German variants', () => {
    expect(normalizeLocale('de')).toBe('de')
    expect(normalizeLocale('de-DE')).toBe('de')
    expect(normalizeLocale('de-AT')).toBe('de')
    expect(normalizeLocale('de-CH')).toBe('de')
  })

  it('maps Japanese variants', () => {
    expect(normalizeLocale('ja')).toBe('ja')
    expect(normalizeLocale('ja-JP')).toBe('ja')
  })

  it('maps Italian variants', () => {
    expect(normalizeLocale('it')).toBe('it')
    expect(normalizeLocale('it-IT')).toBe('it')
    expect(normalizeLocale('it-CH')).toBe('it')
  })

  it('maps Korean variants', () => {
    expect(normalizeLocale('ko')).toBe('ko')
    expect(normalizeLocale('ko-KR')).toBe('ko')
  })

  it('maps the additional language variants', () => {
    const variants: Record<string, string[]> = {
      ru: ['ru-RU'],
      tr: ['tr-TR'],
      pl: ['pl-PL'],
      nl: ['nl-NL', 'nl-BE'],
      id: ['id-ID'],
      vi: ['vi-VN'],
      uk: ['uk-UA'],
      cs: ['cs-CZ'],
      sv: ['sv-SE'],
      ar: ['ar-EG', 'ar-SA'],
      hi: ['hi-IN'],
      fa: ['fa-IR'],
      he: ['he-IL'],
      th: ['th-TH'],
      el: ['el-GR'],
      ro: ['ro-RO'],
      hu: ['hu-HU'],
      da: ['da-DK'],
      fi: ['fi-FI'],
      nb: ['nb-NO', 'no', 'no-NO'],
      bg: ['bg-BG'],
      ca: ['ca-ES', 'ca-AD'],
      hr: ['hr-HR'],
      sr: ['sr-RS', 'sr-Cyrl', 'sr-Latn'],
      sk: ['sk-SK'],
      bn: ['bn-BD', 'bn-IN'],
      ms: ['ms-MY', 'ms-SG'],
    }
    for (const [language, regions] of Object.entries(variants)) {
      expect(normalizeLocale(language)).toBe(language)
      for (const region of regions) expect(normalizeLocale(region)).toBe(language)
    }
  })

  it('returns null for unsupported or empty input', () => {
    expect(normalizeLocale('nn-NO')).toBeNull()
    expect(normalizeLocale('sw-KE')).toBeNull()
    expect(normalizeLocale('')).toBeNull()
    expect(normalizeLocale(null)).toBeNull()
    expect(normalizeLocale(undefined)).toBeNull()
  })
})

describe('locale applier registry', () => {
  it('labels are native names, never keys', () => {
    for (const locale of APP_LOCALES) expect(LOCALE_LABELS[locale].length).toBeGreaterThan(1)
    expect(LOCALE_LABELS['pt-BR']).toContain('Português')
  })

  it('flags Arabic, Persian and Hebrew as right-to-left', () => {
    for (const locale of ['ar', 'fa', 'he'] as const) expect(isRtlLocale(locale)).toBe(true)
    for (const locale of APP_LOCALES) {
      if (!['ar', 'fa', 'he'].includes(locale)) expect(isRtlLocale(locale)).toBe(false)
    }
  })

  it('tracks the active locale and notifies the registered applier', () => {
    const applier = vi.fn()
    registerLocaleApplier(applier)
    expect(applier).toHaveBeenCalledWith(DEFAULT_LOCALE)

    applyLocale('zh-CN')
    expect(getAppLocale()).toBe('zh-CN')
    expect(applier).toHaveBeenLastCalledWith('zh-CN')
  })
})
