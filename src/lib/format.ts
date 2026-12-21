import { format, formatDistanceToNowStrict } from 'date-fns'
import {
  ar as arLocale,
  bg as bgLocale,
  bn as bnLocale,
  ca as caLocale,
  cs as csLocale,
  da as daLocale,
  de as deLocale,
  enUS,
  el as elLocale,
  es,
  faIR,
  fi as fiLocale,
  fr,
  he as heLocale,
  hi as hiLocale,
  hr as hrLocale,
  hu as huLocale,
  id as idLocale,
  it as itLocale,
  ja,
  ko,
  ms as msLocale,
  nb as nbLocale,
  nl as nlLocale,
  pl as plLocale,
  pt as ptLocale,
  ptBR,
  ro as roLocale,
  ru as ruLocale,
  sk as skLocale,
  sr as srLocale,
  sv as svLocale,
  th as thLocale,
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
  'pt-PT': ptLocale,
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
  fa: faIR,
  he: heLocale,
  th: thLocale,
  el: elLocale,
  ro: roLocale,
  hu: huLocale,
  da: daLocale,
  fi: fiLocale,
  nb: nbLocale,
  bg: bgLocale,
  ca: caLocale,
  hr: hrLocale,
  sr: srLocale,
  sk: skLocale,
  bn: bnLocale,
  ms: msLocale,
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
