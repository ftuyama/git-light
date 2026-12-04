import { createI18n } from 'vue-i18n'
import { isTauri } from '@/lib/backend'
import {
  DEFAULT_LOCALE,
  detectBrowserLocale,
  normalizeLocale,
  registerLocaleApplier,
  type AppLocale,
} from '@/lib/locales'

import enBranches from './en/branches.json'
import enCommon from './en/common.json'
import enConflicts from './en/conflicts.json'
import enDiff from './en/diff.json'
import enErrors from './en/errors.json'
import enGraph from './en/graph.json'
import enMenu from './en/menu.json'
import enPalette from './en/palette.json'
import enRebase from './en/rebase.json'
import enSettings from './en/settings.json'
import enShell from './en/shell.json'
import enShortcuts from './en/shortcuts.json'
import enWorkingTree from './en/workingTree.json'

import ptBRBranches from './pt-BR/branches.json'
import ptBRCommon from './pt-BR/common.json'
import ptBRConflicts from './pt-BR/conflicts.json'
import ptBRDiff from './pt-BR/diff.json'
import ptBRErrors from './pt-BR/errors.json'
import ptBRGraph from './pt-BR/graph.json'
import ptBRMenu from './pt-BR/menu.json'
import ptBRPalette from './pt-BR/palette.json'
import ptBRRebase from './pt-BR/rebase.json'
import ptBRSettings from './pt-BR/settings.json'
import ptBRShell from './pt-BR/shell.json'
import ptBRShortcuts from './pt-BR/shortcuts.json'
import ptBRWorkingTree from './pt-BR/workingTree.json'

import zhCNBranches from './zh-CN/branches.json'
import zhCNCommon from './zh-CN/common.json'
import zhCNConflicts from './zh-CN/conflicts.json'
import zhCNDiff from './zh-CN/diff.json'
import zhCNErrors from './zh-CN/errors.json'
import zhCNGraph from './zh-CN/graph.json'
import zhCNMenu from './zh-CN/menu.json'
import zhCNPalette from './zh-CN/palette.json'
import zhCNRebase from './zh-CN/rebase.json'
import zhCNSettings from './zh-CN/settings.json'
import zhCNShell from './zh-CN/shell.json'
import zhCNShortcuts from './zh-CN/shortcuts.json'
import zhCNWorkingTree from './zh-CN/workingTree.json'

import deBranches from './de/branches.json'
import deCommon from './de/common.json'
import deConflicts from './de/conflicts.json'
import deDiff from './de/diff.json'
import deErrors from './de/errors.json'
import deGraph from './de/graph.json'
import deMenu from './de/menu.json'
import dePalette from './de/palette.json'
import deRebase from './de/rebase.json'
import deSettings from './de/settings.json'
import deShell from './de/shell.json'
import deShortcuts from './de/shortcuts.json'
import deWorkingTree from './de/workingTree.json'

import esBranches from './es/branches.json'
import esCommon from './es/common.json'
import esConflicts from './es/conflicts.json'
import esDiff from './es/diff.json'
import esErrors from './es/errors.json'
import esGraph from './es/graph.json'
import esMenu from './es/menu.json'
import esPalette from './es/palette.json'
import esRebase from './es/rebase.json'
import esSettings from './es/settings.json'
import esShell from './es/shell.json'
import esShortcuts from './es/shortcuts.json'
import esWorkingTree from './es/workingTree.json'

import frBranches from './fr/branches.json'
import frCommon from './fr/common.json'
import frConflicts from './fr/conflicts.json'
import frDiff from './fr/diff.json'
import frErrors from './fr/errors.json'
import frGraph from './fr/graph.json'
import frMenu from './fr/menu.json'
import frPalette from './fr/palette.json'
import frRebase from './fr/rebase.json'
import frSettings from './fr/settings.json'
import frShell from './fr/shell.json'
import frShortcuts from './fr/shortcuts.json'
import frWorkingTree from './fr/workingTree.json'

import jaBranches from './ja/branches.json'
import jaCommon from './ja/common.json'
import jaConflicts from './ja/conflicts.json'
import jaDiff from './ja/diff.json'
import jaErrors from './ja/errors.json'
import jaGraph from './ja/graph.json'
import jaMenu from './ja/menu.json'
import jaPalette from './ja/palette.json'
import jaRebase from './ja/rebase.json'
import jaSettings from './ja/settings.json'
import jaShell from './ja/shell.json'
import jaShortcuts from './ja/shortcuts.json'
import jaWorkingTree from './ja/workingTree.json'

import itBranches from './it/branches.json'
import itCommon from './it/common.json'
import itConflicts from './it/conflicts.json'
import itDiff from './it/diff.json'
import itErrors from './it/errors.json'
import itGraph from './it/graph.json'
import itMenu from './it/menu.json'
import itPalette from './it/palette.json'
import itRebase from './it/rebase.json'
import itSettings from './it/settings.json'
import itShell from './it/shell.json'
import itShortcuts from './it/shortcuts.json'
import itWorkingTree from './it/workingTree.json'

import koBranches from './ko/branches.json'
import koCommon from './ko/common.json'
import koConflicts from './ko/conflicts.json'
import koDiff from './ko/diff.json'
import koErrors from './ko/errors.json'
import koGraph from './ko/graph.json'
import koMenu from './ko/menu.json'
import koPalette from './ko/palette.json'
import koRebase from './ko/rebase.json'
import koSettings from './ko/settings.json'
import koShell from './ko/shell.json'
import koShortcuts from './ko/shortcuts.json'
import koWorkingTree from './ko/workingTree.json'

import ruBranches from './ru/branches.json'
import ruCommon from './ru/common.json'
import ruConflicts from './ru/conflicts.json'
import ruDiff from './ru/diff.json'
import ruErrors from './ru/errors.json'
import ruGraph from './ru/graph.json'
import ruMenu from './ru/menu.json'
import ruPalette from './ru/palette.json'
import ruRebase from './ru/rebase.json'
import ruSettings from './ru/settings.json'
import ruShell from './ru/shell.json'
import ruShortcuts from './ru/shortcuts.json'
import ruWorkingTree from './ru/workingTree.json'

import trBranches from './tr/branches.json'
import trCommon from './tr/common.json'
import trConflicts from './tr/conflicts.json'
import trDiff from './tr/diff.json'
import trErrors from './tr/errors.json'
import trGraph from './tr/graph.json'
import trMenu from './tr/menu.json'
import trPalette from './tr/palette.json'
import trRebase from './tr/rebase.json'
import trSettings from './tr/settings.json'
import trShell from './tr/shell.json'
import trShortcuts from './tr/shortcuts.json'
import trWorkingTree from './tr/workingTree.json'

import plBranches from './pl/branches.json'
import plCommon from './pl/common.json'
import plConflicts from './pl/conflicts.json'
import plDiff from './pl/diff.json'
import plErrors from './pl/errors.json'
import plGraph from './pl/graph.json'
import plMenu from './pl/menu.json'
import plPalette from './pl/palette.json'
import plRebase from './pl/rebase.json'
import plSettings from './pl/settings.json'
import plShell from './pl/shell.json'
import plShortcuts from './pl/shortcuts.json'
import plWorkingTree from './pl/workingTree.json'

import nlBranches from './nl/branches.json'
import nlCommon from './nl/common.json'
import nlConflicts from './nl/conflicts.json'
import nlDiff from './nl/diff.json'
import nlErrors from './nl/errors.json'
import nlGraph from './nl/graph.json'
import nlMenu from './nl/menu.json'
import nlPalette from './nl/palette.json'
import nlRebase from './nl/rebase.json'
import nlSettings from './nl/settings.json'
import nlShell from './nl/shell.json'
import nlShortcuts from './nl/shortcuts.json'
import nlWorkingTree from './nl/workingTree.json'

import idBranches from './id/branches.json'
import idCommon from './id/common.json'
import idConflicts from './id/conflicts.json'
import idDiff from './id/diff.json'
import idErrors from './id/errors.json'
import idGraph from './id/graph.json'
import idMenu from './id/menu.json'
import idPalette from './id/palette.json'
import idRebase from './id/rebase.json'
import idSettings from './id/settings.json'
import idShell from './id/shell.json'
import idShortcuts from './id/shortcuts.json'
import idWorkingTree from './id/workingTree.json'

import viBranches from './vi/branches.json'
import viCommon from './vi/common.json'
import viConflicts from './vi/conflicts.json'
import viDiff from './vi/diff.json'
import viErrors from './vi/errors.json'
import viGraph from './vi/graph.json'
import viMenu from './vi/menu.json'
import viPalette from './vi/palette.json'
import viRebase from './vi/rebase.json'
import viSettings from './vi/settings.json'
import viShell from './vi/shell.json'
import viShortcuts from './vi/shortcuts.json'
import viWorkingTree from './vi/workingTree.json'

/**
 * Catalogs are split by feature domain so a change to the commit graph never
 * touches the settings file (and so parallel work stays conflict-free).
 * They are imported statically: the whole catalog is a few tens of KB, and
 * non-component code (`appMenu`, `format`, toasts) needs `t()` synchronously.
 */
const messages = {
  en: {
    common: enCommon,
    shell: enShell,
    graph: enGraph,
    branches: enBranches,
    workingTree: enWorkingTree,
    diff: enDiff,
    conflicts: enConflicts,
    rebase: enRebase,
    palette: enPalette,
    settings: enSettings,
    menu: enMenu,
    shortcuts: enShortcuts,
    errors: enErrors,
  },
  'pt-BR': {
    common: ptBRCommon,
    shell: ptBRShell,
    graph: ptBRGraph,
    branches: ptBRBranches,
    workingTree: ptBRWorkingTree,
    diff: ptBRDiff,
    conflicts: ptBRConflicts,
    rebase: ptBRRebase,
    palette: ptBRPalette,
    settings: ptBRSettings,
    menu: ptBRMenu,
    shortcuts: ptBRShortcuts,
    errors: ptBRErrors,
  },
  'zh-CN': {
    common: zhCNCommon,
    shell: zhCNShell,
    graph: zhCNGraph,
    branches: zhCNBranches,
    workingTree: zhCNWorkingTree,
    diff: zhCNDiff,
    conflicts: zhCNConflicts,
    rebase: zhCNRebase,
    palette: zhCNPalette,
    settings: zhCNSettings,
    menu: zhCNMenu,
    shortcuts: zhCNShortcuts,
    errors: zhCNErrors,
  },
  de: {
    common: deCommon,
    shell: deShell,
    graph: deGraph,
    branches: deBranches,
    workingTree: deWorkingTree,
    diff: deDiff,
    conflicts: deConflicts,
    rebase: deRebase,
    palette: dePalette,
    settings: deSettings,
    menu: deMenu,
    shortcuts: deShortcuts,
    errors: deErrors,
  },
  es: {
    common: esCommon,
    shell: esShell,
    graph: esGraph,
    branches: esBranches,
    workingTree: esWorkingTree,
    diff: esDiff,
    conflicts: esConflicts,
    rebase: esRebase,
    palette: esPalette,
    settings: esSettings,
    menu: esMenu,
    shortcuts: esShortcuts,
    errors: esErrors,
  },
  fr: {
    common: frCommon,
    shell: frShell,
    graph: frGraph,
    branches: frBranches,
    workingTree: frWorkingTree,
    diff: frDiff,
    conflicts: frConflicts,
    rebase: frRebase,
    palette: frPalette,
    settings: frSettings,
    menu: frMenu,
    shortcuts: frShortcuts,
    errors: frErrors,
  },
  ja: {
    common: jaCommon,
    shell: jaShell,
    graph: jaGraph,
    branches: jaBranches,
    workingTree: jaWorkingTree,
    diff: jaDiff,
    conflicts: jaConflicts,
    rebase: jaRebase,
    palette: jaPalette,
    settings: jaSettings,
    menu: jaMenu,
    shortcuts: jaShortcuts,
    errors: jaErrors,
  },
  it: {
    common: itCommon,
    shell: itShell,
    graph: itGraph,
    branches: itBranches,
    workingTree: itWorkingTree,
    diff: itDiff,
    conflicts: itConflicts,
    rebase: itRebase,
    palette: itPalette,
    settings: itSettings,
    menu: itMenu,
    shortcuts: itShortcuts,
    errors: itErrors,
  },
  ko: {
    common: koCommon,
    shell: koShell,
    graph: koGraph,
    branches: koBranches,
    workingTree: koWorkingTree,
    diff: koDiff,
    conflicts: koConflicts,
    rebase: koRebase,
    palette: koPalette,
    settings: koSettings,
    menu: koMenu,
    shortcuts: koShortcuts,
    errors: koErrors,
  },
  ru: {
    common: ruCommon,
    shell: ruShell,
    graph: ruGraph,
    branches: ruBranches,
    workingTree: ruWorkingTree,
    diff: ruDiff,
    conflicts: ruConflicts,
    rebase: ruRebase,
    palette: ruPalette,
    settings: ruSettings,
    menu: ruMenu,
    shortcuts: ruShortcuts,
    errors: ruErrors,
  },
  tr: {
    common: trCommon,
    shell: trShell,
    graph: trGraph,
    branches: trBranches,
    workingTree: trWorkingTree,
    diff: trDiff,
    conflicts: trConflicts,
    rebase: trRebase,
    palette: trPalette,
    settings: trSettings,
    menu: trMenu,
    shortcuts: trShortcuts,
    errors: trErrors,
  },
  pl: {
    common: plCommon,
    shell: plShell,
    graph: plGraph,
    branches: plBranches,
    workingTree: plWorkingTree,
    diff: plDiff,
    conflicts: plConflicts,
    rebase: plRebase,
    palette: plPalette,
    settings: plSettings,
    menu: plMenu,
    shortcuts: plShortcuts,
    errors: plErrors,
  },
  nl: {
    common: nlCommon,
    shell: nlShell,
    graph: nlGraph,
    branches: nlBranches,
    workingTree: nlWorkingTree,
    diff: nlDiff,
    conflicts: nlConflicts,
    rebase: nlRebase,
    palette: nlPalette,
    settings: nlSettings,
    menu: nlMenu,
    shortcuts: nlShortcuts,
    errors: nlErrors,
  },
  id: {
    common: idCommon,
    shell: idShell,
    graph: idGraph,
    branches: idBranches,
    workingTree: idWorkingTree,
    diff: idDiff,
    conflicts: idConflicts,
    rebase: idRebase,
    palette: idPalette,
    settings: idSettings,
    menu: idMenu,
    shortcuts: idShortcuts,
    errors: idErrors,
  },
  vi: {
    common: viCommon,
    shell: viShell,
    graph: viGraph,
    branches: viBranches,
    workingTree: viWorkingTree,
    diff: viDiff,
    conflicts: viConflicts,
    rebase: viRebase,
    palette: viPalette,
    settings: viSettings,
    menu: viMenu,
    shortcuts: viShortcuts,
    errors: viErrors,
  },
}

export const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: DEFAULT_LOCALE,
  fallbackLocale: DEFAULT_LOCALE,
  messages,
  missingWarn: import.meta.env.DEV,
  fallbackWarn: false,
})

/**
 * Imperative translation for non-component code (stores, menus, toasts).
 * Components use the injected `$t` instead.
 */
export function translate(
  key: string,
  named?: Record<string, unknown>,
  locale?: AppLocale,
): string {
  return locale
    ? i18n.global.t(key, named ?? {}, { locale })
    : i18n.global.t(key, named ?? {})
}

function activate(locale: AppLocale): void {
  i18n.global.locale.value = locale
  if (typeof document !== 'undefined') document.documentElement.lang = locale
}

// `applyLocale()` from `@/lib/locales` is what the store calls; this makes it
// actually swap messages and keep <html lang> in sync. Registration applies
// the current locale immediately.
registerLocaleApplier(activate)

/** Resolves the OS locale (Tauri) or the browser locale, with `en` fallback. */
export async function resolveSystemLocale(): Promise<AppLocale> {
  if (isTauri()) {
    try {
      const { locale } = await import('@tauri-apps/plugin-os')
      const resolved = normalizeLocale(await locale())
      if (resolved) return resolved
    } catch {
      /* fall through to navigator */
    }
  }
  return detectBrowserLocale() ?? DEFAULT_LOCALE
}
