import { format, formatDistanceToNowStrict } from 'date-fns'
import {
  ar as arLocale,
  cs as csLocale,
  de as deLocale,
  enUS,
  es,
  fr,
  hi as hiLocale,
  id as idLocale,
  it as itLocale,
  ja,
  ko,
  nl as nlLocale,
  pl as plLocale,
  ptBR,
  ru as ruLocale,
  sv as svLocale,
  tr as trLocale,
  uk as ukLocale,
  vi as viLocale,
  zhCN,
  zhTW,
  type Locale,
} from 'date-fns/locale'
import { getAppLocale, type AppLocale } from './locales'

const DATE_FNS_LOCALES: Record<AppLocale, Locale> = {
  en: enUS,
  'pt-BR': ptBR,
  'zh-CN': zhCN,
  es,
  fr,
  de: deLocale,
  ja,
  it: itLocale,
  ko,
  ru: ruLocale,
  tr: trLocale,
  pl: plLocale,
  nl: nlLocale,
  id: idLocale,
  vi: viLocale,
  'zh-TW': zhTW,
  uk: ukLocale,
  cs: csLocale,
  sv: svLocale,
  ar: arLocale,
  hi: hiLocale,
}

/** date-fns locale for an app locale, defaulting to the active one. */
export function dateFnsLocale(locale: AppLocale = getAppLocale()): Locale {
  return DATE_FNS_LOCALES[locale] ?? enUS
}

export function relativeTime(date: Date | number, locale: AppLocale = getAppLocale()): string {
  return formatDistanceToNowStrict(date, { addSuffix: true, locale: dateFnsLocale(locale) })
}

/** Localized absolute timestamp, e.g. "Nov 12, 2026, 2:30 PM" / "2026年11月12日 14:30". */
export function fullTimestamp(date: Date | number, locale: AppLocale = getAppLocale()): string {
  return format(date, 'PP p', { locale: dateFnsLocale(locale) })
}
