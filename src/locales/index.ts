import { createI18n } from 'vue-i18n'
import { isTauri } from '@/lib/backend'
import {
  DEFAULT_LOCALE,
  detectBrowserLocale,
  isRtlLocale,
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

import zhTWBranches from './zh-TW/branches.json'
import zhTWCommon from './zh-TW/common.json'
import zhTWConflicts from './zh-TW/conflicts.json'
import zhTWDiff from './zh-TW/diff.json'
import zhTWErrors from './zh-TW/errors.json'
import zhTWGraph from './zh-TW/graph.json'
import zhTWMenu from './zh-TW/menu.json'
import zhTWPalette from './zh-TW/palette.json'
import zhTWRebase from './zh-TW/rebase.json'
import zhTWSettings from './zh-TW/settings.json'
import zhTWShell from './zh-TW/shell.json'
import zhTWShortcuts from './zh-TW/shortcuts.json'
import zhTWWorkingTree from './zh-TW/workingTree.json'

import ukBranches from './uk/branches.json'
import ukCommon from './uk/common.json'
import ukConflicts from './uk/conflicts.json'
import ukDiff from './uk/diff.json'
import ukErrors from './uk/errors.json'
import ukGraph from './uk/graph.json'
import ukMenu from './uk/menu.json'
import ukPalette from './uk/palette.json'
import ukRebase from './uk/rebase.json'
import ukSettings from './uk/settings.json'
import ukShell from './uk/shell.json'
import ukShortcuts from './uk/shortcuts.json'
import ukWorkingTree from './uk/workingTree.json'

import csBranches from './cs/branches.json'
import csCommon from './cs/common.json'
import csConflicts from './cs/conflicts.json'
import csDiff from './cs/diff.json'
import csErrors from './cs/errors.json'
import csGraph from './cs/graph.json'
import csMenu from './cs/menu.json'
import csPalette from './cs/palette.json'
import csRebase from './cs/rebase.json'
import csSettings from './cs/settings.json'
import csShell from './cs/shell.json'
import csShortcuts from './cs/shortcuts.json'
import csWorkingTree from './cs/workingTree.json'

import svBranches from './sv/branches.json'
import svCommon from './sv/common.json'
import svConflicts from './sv/conflicts.json'
import svDiff from './sv/diff.json'
import svErrors from './sv/errors.json'
import svGraph from './sv/graph.json'
import svMenu from './sv/menu.json'
import svPalette from './sv/palette.json'
import svRebase from './sv/rebase.json'
import svSettings from './sv/settings.json'
import svShell from './sv/shell.json'
import svShortcuts from './sv/shortcuts.json'
import svWorkingTree from './sv/workingTree.json'

import arBranches from './ar/branches.json'
import arCommon from './ar/common.json'
import arConflicts from './ar/conflicts.json'
import arDiff from './ar/diff.json'
import arErrors from './ar/errors.json'
import arGraph from './ar/graph.json'
import arMenu from './ar/menu.json'
import arPalette from './ar/palette.json'
import arRebase from './ar/rebase.json'
import arSettings from './ar/settings.json'
import arShell from './ar/shell.json'
import arShortcuts from './ar/shortcuts.json'
import arWorkingTree from './ar/workingTree.json'

import hiBranches from './hi/branches.json'
import hiCommon from './hi/common.json'
import hiConflicts from './hi/conflicts.json'
import hiDiff from './hi/diff.json'
import hiErrors from './hi/errors.json'
import hiGraph from './hi/graph.json'
import hiMenu from './hi/menu.json'
import hiPalette from './hi/palette.json'
import hiRebase from './hi/rebase.json'
import hiSettings from './hi/settings.json'
import hiShell from './hi/shell.json'
import hiShortcuts from './hi/shortcuts.json'
import hiWorkingTree from './hi/workingTree.json'

import ptPTBranches from './pt-PT/branches.json'
import ptPTCommon from './pt-PT/common.json'
import ptPTConflicts from './pt-PT/conflicts.json'
import ptPTDiff from './pt-PT/diff.json'
import ptPTErrors from './pt-PT/errors.json'
import ptPTGraph from './pt-PT/graph.json'
import ptPTMenu from './pt-PT/menu.json'
import ptPTPalette from './pt-PT/palette.json'
import ptPTRebase from './pt-PT/rebase.json'
import ptPTSettings from './pt-PT/settings.json'
import ptPTShell from './pt-PT/shell.json'
import ptPTShortcuts from './pt-PT/shortcuts.json'
import ptPTWorkingTree from './pt-PT/workingTree.json'

import faBranches from './fa/branches.json'
import faCommon from './fa/common.json'
import faConflicts from './fa/conflicts.json'
import faDiff from './fa/diff.json'
import faErrors from './fa/errors.json'
import faGraph from './fa/graph.json'
import faMenu from './fa/menu.json'
import faPalette from './fa/palette.json'
import faRebase from './fa/rebase.json'
import faSettings from './fa/settings.json'
import faShell from './fa/shell.json'
import faShortcuts from './fa/shortcuts.json'
import faWorkingTree from './fa/workingTree.json'

import heBranches from './he/branches.json'
import heCommon from './he/common.json'
import heConflicts from './he/conflicts.json'
import heDiff from './he/diff.json'
import heErrors from './he/errors.json'
import heGraph from './he/graph.json'
import heMenu from './he/menu.json'
import hePalette from './he/palette.json'
import heRebase from './he/rebase.json'
import heSettings from './he/settings.json'
import heShell from './he/shell.json'
import heShortcuts from './he/shortcuts.json'
import heWorkingTree from './he/workingTree.json'

import thBranches from './th/branches.json'
import thCommon from './th/common.json'
import thConflicts from './th/conflicts.json'
import thDiff from './th/diff.json'
import thErrors from './th/errors.json'
import thGraph from './th/graph.json'
import thMenu from './th/menu.json'
import thPalette from './th/palette.json'
import thRebase from './th/rebase.json'
import thSettings from './th/settings.json'
import thShell from './th/shell.json'
import thShortcuts from './th/shortcuts.json'
import thWorkingTree from './th/workingTree.json'

import elBranches from './el/branches.json'
import elCommon from './el/common.json'
import elConflicts from './el/conflicts.json'
import elDiff from './el/diff.json'
import elErrors from './el/errors.json'
import elGraph from './el/graph.json'
import elMenu from './el/menu.json'
import elPalette from './el/palette.json'
import elRebase from './el/rebase.json'
import elSettings from './el/settings.json'
import elShell from './el/shell.json'
import elShortcuts from './el/shortcuts.json'
import elWorkingTree from './el/workingTree.json'

import roBranches from './ro/branches.json'
import roCommon from './ro/common.json'
import roConflicts from './ro/conflicts.json'
import roDiff from './ro/diff.json'
import roErrors from './ro/errors.json'
import roGraph from './ro/graph.json'
import roMenu from './ro/menu.json'
import roPalette from './ro/palette.json'
import roRebase from './ro/rebase.json'
import roSettings from './ro/settings.json'
import roShell from './ro/shell.json'
import roShortcuts from './ro/shortcuts.json'
import roWorkingTree from './ro/workingTree.json'

import huBranches from './hu/branches.json'
import huCommon from './hu/common.json'
import huConflicts from './hu/conflicts.json'
import huDiff from './hu/diff.json'
import huErrors from './hu/errors.json'
import huGraph from './hu/graph.json'
import huMenu from './hu/menu.json'
import huPalette from './hu/palette.json'
import huRebase from './hu/rebase.json'
import huSettings from './hu/settings.json'
import huShell from './hu/shell.json'
import huShortcuts from './hu/shortcuts.json'
import huWorkingTree from './hu/workingTree.json'

/**
 * Catalogs are split by feature domain so a change to the commit graph never
 * touches the settings file (and so parallel work stays conflict-free).
 * They are imported statically: the whole catalog is a few tens of KB, and
 * non-component code (`appMenu`, `format`, toasts) needs `t()` synchronously.
 */
import daBranches from './da/branches.json'
import daCommon from './da/common.json'
import daConflicts from './da/conflicts.json'
import daDiff from './da/diff.json'
import daErrors from './da/errors.json'
import daGraph from './da/graph.json'
import daMenu from './da/menu.json'
import daPalette from './da/palette.json'
import daRebase from './da/rebase.json'
import daSettings from './da/settings.json'
import daShell from './da/shell.json'
import daShortcuts from './da/shortcuts.json'
import daWorkingTree from './da/workingTree.json'

import fiBranches from './fi/branches.json'
import fiCommon from './fi/common.json'
import fiConflicts from './fi/conflicts.json'
import fiDiff from './fi/diff.json'
import fiErrors from './fi/errors.json'
import fiGraph from './fi/graph.json'
import fiMenu from './fi/menu.json'
import fiPalette from './fi/palette.json'
import fiRebase from './fi/rebase.json'
import fiSettings from './fi/settings.json'
import fiShell from './fi/shell.json'
import fiShortcuts from './fi/shortcuts.json'
import fiWorkingTree from './fi/workingTree.json'

import nbBranches from './nb/branches.json'
import nbCommon from './nb/common.json'
import nbConflicts from './nb/conflicts.json'
import nbDiff from './nb/diff.json'
import nbErrors from './nb/errors.json'
import nbGraph from './nb/graph.json'
import nbMenu from './nb/menu.json'
import nbPalette from './nb/palette.json'
import nbRebase from './nb/rebase.json'
import nbSettings from './nb/settings.json'
import nbShell from './nb/shell.json'
import nbShortcuts from './nb/shortcuts.json'
import nbWorkingTree from './nb/workingTree.json'

import bgBranches from './bg/branches.json'
import bgCommon from './bg/common.json'
import bgConflicts from './bg/conflicts.json'
import bgDiff from './bg/diff.json'
import bgErrors from './bg/errors.json'
import bgGraph from './bg/graph.json'
import bgMenu from './bg/menu.json'
import bgPalette from './bg/palette.json'
import bgRebase from './bg/rebase.json'
import bgSettings from './bg/settings.json'
import bgShell from './bg/shell.json'
import bgShortcuts from './bg/shortcuts.json'
import bgWorkingTree from './bg/workingTree.json'

import caBranches from './ca/branches.json'
import caCommon from './ca/common.json'
import caConflicts from './ca/conflicts.json'
import caDiff from './ca/diff.json'
import caErrors from './ca/errors.json'
import caGraph from './ca/graph.json'
import caMenu from './ca/menu.json'
import caPalette from './ca/palette.json'
import caRebase from './ca/rebase.json'
import caSettings from './ca/settings.json'
import caShell from './ca/shell.json'
import caShortcuts from './ca/shortcuts.json'
import caWorkingTree from './ca/workingTree.json'

import hrBranches from './hr/branches.json'
import hrCommon from './hr/common.json'
import hrConflicts from './hr/conflicts.json'
import hrDiff from './hr/diff.json'
import hrErrors from './hr/errors.json'
import hrGraph from './hr/graph.json'
import hrMenu from './hr/menu.json'
import hrPalette from './hr/palette.json'
import hrRebase from './hr/rebase.json'
import hrSettings from './hr/settings.json'
import hrShell from './hr/shell.json'
import hrShortcuts from './hr/shortcuts.json'
import hrWorkingTree from './hr/workingTree.json'

import srBranches from './sr/branches.json'
import srCommon from './sr/common.json'
import srConflicts from './sr/conflicts.json'
import srDiff from './sr/diff.json'
import srErrors from './sr/errors.json'
import srGraph from './sr/graph.json'
import srMenu from './sr/menu.json'
import srPalette from './sr/palette.json'
import srRebase from './sr/rebase.json'
import srSettings from './sr/settings.json'
import srShell from './sr/shell.json'
import srShortcuts from './sr/shortcuts.json'
import srWorkingTree from './sr/workingTree.json'

import skBranches from './sk/branches.json'
import skCommon from './sk/common.json'
import skConflicts from './sk/conflicts.json'
import skDiff from './sk/diff.json'
import skErrors from './sk/errors.json'
import skGraph from './sk/graph.json'
import skMenu from './sk/menu.json'
import skPalette from './sk/palette.json'
import skRebase from './sk/rebase.json'
import skSettings from './sk/settings.json'
import skShell from './sk/shell.json'
import skShortcuts from './sk/shortcuts.json'
import skWorkingTree from './sk/workingTree.json'

import bnBranches from './bn/branches.json'
import bnCommon from './bn/common.json'
import bnConflicts from './bn/conflicts.json'
import bnDiff from './bn/diff.json'
import bnErrors from './bn/errors.json'
import bnGraph from './bn/graph.json'
import bnMenu from './bn/menu.json'
import bnPalette from './bn/palette.json'
import bnRebase from './bn/rebase.json'
import bnSettings from './bn/settings.json'
import bnShell from './bn/shell.json'
import bnShortcuts from './bn/shortcuts.json'
import bnWorkingTree from './bn/workingTree.json'

import msBranches from './ms/branches.json'
import msCommon from './ms/common.json'
import msConflicts from './ms/conflicts.json'
import msDiff from './ms/diff.json'
import msErrors from './ms/errors.json'
import msGraph from './ms/graph.json'
import msMenu from './ms/menu.json'
import msPalette from './ms/palette.json'
import msRebase from './ms/rebase.json'
import msSettings from './ms/settings.json'
import msShell from './ms/shell.json'
import msShortcuts from './ms/shortcuts.json'
import msWorkingTree from './ms/workingTree.json'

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
  'zh-TW': {
    common: zhTWCommon,
    shell: zhTWShell,
    graph: zhTWGraph,
    branches: zhTWBranches,
    workingTree: zhTWWorkingTree,
    diff: zhTWDiff,
    conflicts: zhTWConflicts,
    rebase: zhTWRebase,
    palette: zhTWPalette,
    settings: zhTWSettings,
    menu: zhTWMenu,
    shortcuts: zhTWShortcuts,
    errors: zhTWErrors,
  },
  uk: {
    common: ukCommon,
    shell: ukShell,
    graph: ukGraph,
    branches: ukBranches,
    workingTree: ukWorkingTree,
    diff: ukDiff,
    conflicts: ukConflicts,
    rebase: ukRebase,
    palette: ukPalette,
    settings: ukSettings,
    menu: ukMenu,
    shortcuts: ukShortcuts,
    errors: ukErrors,
  },
  cs: {
    common: csCommon,
    shell: csShell,
    graph: csGraph,
    branches: csBranches,
    workingTree: csWorkingTree,
    diff: csDiff,
    conflicts: csConflicts,
    rebase: csRebase,
    palette: csPalette,
    settings: csSettings,
    menu: csMenu,
    shortcuts: csShortcuts,
    errors: csErrors,
  },
  sv: {
    common: svCommon,
    shell: svShell,
    graph: svGraph,
    branches: svBranches,
    workingTree: svWorkingTree,
    diff: svDiff,
    conflicts: svConflicts,
    rebase: svRebase,
    palette: svPalette,
    settings: svSettings,
    menu: svMenu,
    shortcuts: svShortcuts,
    errors: svErrors,
  },
  ar: {
    common: arCommon,
    shell: arShell,
    graph: arGraph,
    branches: arBranches,
    workingTree: arWorkingTree,
    diff: arDiff,
    conflicts: arConflicts,
    rebase: arRebase,
    palette: arPalette,
    settings: arSettings,
    menu: arMenu,
    shortcuts: arShortcuts,
    errors: arErrors,
  },
  hi: {
    common: hiCommon,
    shell: hiShell,
    graph: hiGraph,
    branches: hiBranches,
    workingTree: hiWorkingTree,
    diff: hiDiff,
    conflicts: hiConflicts,
    rebase: hiRebase,
    palette: hiPalette,
    settings: hiSettings,
    menu: hiMenu,
    shortcuts: hiShortcuts,
    errors: hiErrors,
  },

  'pt-PT': {
    branches: ptPTBranches,
    common: ptPTCommon,
    conflicts: ptPTConflicts,
    diff: ptPTDiff,
    errors: ptPTErrors,
    graph: ptPTGraph,
    menu: ptPTMenu,
    palette: ptPTPalette,
    rebase: ptPTRebase,
    settings: ptPTSettings,
    shell: ptPTShell,
    shortcuts: ptPTShortcuts,
    workingTree: ptPTWorkingTree,
  },
  fa: {
    branches: faBranches,
    common: faCommon,
    conflicts: faConflicts,
    diff: faDiff,
    errors: faErrors,
    graph: faGraph,
    menu: faMenu,
    palette: faPalette,
    rebase: faRebase,
    settings: faSettings,
    shell: faShell,
    shortcuts: faShortcuts,
    workingTree: faWorkingTree,
  },
  he: {
    branches: heBranches,
    common: heCommon,
    conflicts: heConflicts,
    diff: heDiff,
    errors: heErrors,
    graph: heGraph,
    menu: heMenu,
    palette: hePalette,
    rebase: heRebase,
    settings: heSettings,
    shell: heShell,
    shortcuts: heShortcuts,
    workingTree: heWorkingTree,
  },
  th: {
    branches: thBranches,
    common: thCommon,
    conflicts: thConflicts,
    diff: thDiff,
    errors: thErrors,
    graph: thGraph,
    menu: thMenu,
    palette: thPalette,
    rebase: thRebase,
    settings: thSettings,
    shell: thShell,
    shortcuts: thShortcuts,
    workingTree: thWorkingTree,
  },
  el: {
    branches: elBranches,
    common: elCommon,
    conflicts: elConflicts,
    diff: elDiff,
    errors: elErrors,
    graph: elGraph,
    menu: elMenu,
    palette: elPalette,
    rebase: elRebase,
    settings: elSettings,
    shell: elShell,
    shortcuts: elShortcuts,
    workingTree: elWorkingTree,
  },
  ro: {
    branches: roBranches,
    common: roCommon,
    conflicts: roConflicts,
    diff: roDiff,
    errors: roErrors,
    graph: roGraph,
    menu: roMenu,
    palette: roPalette,
    rebase: roRebase,
    settings: roSettings,
    shell: roShell,
    shortcuts: roShortcuts,
    workingTree: roWorkingTree,
  },
  hu: {
    branches: huBranches,
    common: huCommon,
    conflicts: huConflicts,
    diff: huDiff,
    errors: huErrors,
    graph: huGraph,
    menu: huMenu,
    palette: huPalette,
    rebase: huRebase,
    settings: huSettings,
    shell: huShell,
    shortcuts: huShortcuts,
    workingTree: huWorkingTree,
  },
  'da': {
    branches: daBranches,
    common: daCommon,
    conflicts: daConflicts,
    diff: daDiff,
    errors: daErrors,
    graph: daGraph,
    menu: daMenu,
    palette: daPalette,
    rebase: daRebase,
    settings: daSettings,
    shell: daShell,
    shortcuts: daShortcuts,
    workingTree: daWorkingTree,
  },
  'fi': {
    branches: fiBranches,
    common: fiCommon,
    conflicts: fiConflicts,
    diff: fiDiff,
    errors: fiErrors,
    graph: fiGraph,
    menu: fiMenu,
    palette: fiPalette,
    rebase: fiRebase,
    settings: fiSettings,
    shell: fiShell,
    shortcuts: fiShortcuts,
    workingTree: fiWorkingTree,
  },
  'nb': {
    branches: nbBranches,
    common: nbCommon,
    conflicts: nbConflicts,
    diff: nbDiff,
    errors: nbErrors,
    graph: nbGraph,
    menu: nbMenu,
    palette: nbPalette,
    rebase: nbRebase,
    settings: nbSettings,
    shell: nbShell,
    shortcuts: nbShortcuts,
    workingTree: nbWorkingTree,
  },
  'bg': {
    branches: bgBranches,
    common: bgCommon,
    conflicts: bgConflicts,
    diff: bgDiff,
    errors: bgErrors,
    graph: bgGraph,
    menu: bgMenu,
    palette: bgPalette,
    rebase: bgRebase,
    settings: bgSettings,
    shell: bgShell,
    shortcuts: bgShortcuts,
    workingTree: bgWorkingTree,
  },
  'ca': {
    branches: caBranches,
    common: caCommon,
    conflicts: caConflicts,
    diff: caDiff,
    errors: caErrors,
    graph: caGraph,
    menu: caMenu,
    palette: caPalette,
    rebase: caRebase,
    settings: caSettings,
    shell: caShell,
    shortcuts: caShortcuts,
    workingTree: caWorkingTree,
  },
  'hr': {
    branches: hrBranches,
    common: hrCommon,
    conflicts: hrConflicts,
    diff: hrDiff,
    errors: hrErrors,
    graph: hrGraph,
    menu: hrMenu,
    palette: hrPalette,
    rebase: hrRebase,
    settings: hrSettings,
    shell: hrShell,
    shortcuts: hrShortcuts,
    workingTree: hrWorkingTree,
  },
  'sr': {
    branches: srBranches,
    common: srCommon,
    conflicts: srConflicts,
    diff: srDiff,
    errors: srErrors,
    graph: srGraph,
    menu: srMenu,
    palette: srPalette,
    rebase: srRebase,
    settings: srSettings,
    shell: srShell,
    shortcuts: srShortcuts,
    workingTree: srWorkingTree,
  },
  'sk': {
    branches: skBranches,
    common: skCommon,
    conflicts: skConflicts,
    diff: skDiff,
    errors: skErrors,
    graph: skGraph,
    menu: skMenu,
    palette: skPalette,
    rebase: skRebase,
    settings: skSettings,
    shell: skShell,
    shortcuts: skShortcuts,
    workingTree: skWorkingTree,
  },
  'bn': {
    branches: bnBranches,
    common: bnCommon,
    conflicts: bnConflicts,
    diff: bnDiff,
    errors: bnErrors,
    graph: bnGraph,
    menu: bnMenu,
    palette: bnPalette,
    rebase: bnRebase,
    settings: bnSettings,
    shell: bnShell,
    shortcuts: bnShortcuts,
    workingTree: bnWorkingTree,
  },
  'ms': {
    branches: msBranches,
    common: msCommon,
    conflicts: msConflicts,
    diff: msDiff,
    errors: msErrors,
    graph: msGraph,
    menu: msMenu,
    palette: msPalette,
    rebase: msRebase,
    settings: msSettings,
    shell: msShell,
    shortcuts: msShortcuts,
    workingTree: msWorkingTree,
  },
}

/**
 * Plural category order per locale, matching the forms used in its catalogs.
 * vue-i18n has no built-in CLDR rules, so locales whose plural categories
 * differ from the default English pair (including zero handled as "one" in
 * French and Persian) declare one here.
 */
export const PLURAL_CATEGORY_ORDER: Record<string, string[]> = {
  ar: ['zero', 'one', 'two', 'few', 'many', 'other'],
  fr: ['one', 'other'],
  uk: ['one', 'few', 'many'],
  ru: ['one', 'few', 'many'],
  pl: ['one', 'few', 'many'],
  cs: ['one', 'few', 'other'],
  hi: ['one', 'other'],
  fa: ['one', 'other'],
  he: ['one', 'two', 'other'],
  ro: ['one', 'few', 'other'],
  hr: ['one', 'few', 'other'],
  sr: ['one', 'few', 'other'],
  sk: ['one', 'few', 'many', 'other'],
  bn: ['one', 'other'],
}

const pluralRules: Record<string, (choice: number, choicesLength: number) => number> =
  Object.fromEntries(
    Object.entries(PLURAL_CATEGORY_ORDER).map(([locale, order]) => {
      const rules = new Intl.PluralRules(locale)
      return [
        locale,
        (choice: number) => {
          const index = order.indexOf(rules.select(choice))
          return index === -1 ? order.length - 1 : index
        },
      ]
    }),
  )

export const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: DEFAULT_LOCALE,
  fallbackLocale: DEFAULT_LOCALE,
  messages,
  pluralRules,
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
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale
    document.documentElement.dir = isRtlLocale(locale) ? 'rtl' : 'ltr'
  }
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
