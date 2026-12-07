import { describe, expect, it } from 'vitest'
import {
  clampEditorFontSize,
  clampEditorTabSize,
  DEFAULT_EDITOR_FONT_SIZE,
  DEFAULT_EDITOR_TAB_SIZE,
  defaultPreferences,
  EDITOR_FONT_SIZE_MAX,
  EDITOR_FONT_SIZE_MIN,
  EDITOR_TAB_SIZE_MAX,
  EDITOR_TAB_SIZE_MIN,
  mergePreferences,
  type UserPreferences,
} from './preferences'

describe('editor preferences', () => {
  it('ships the diff-friendly defaults', () => {
    const defaults = defaultPreferences()
    expect(defaults.editorFontFamily).toBe('')
    expect(defaults.editorFontSize).toBe(DEFAULT_EDITOR_FONT_SIZE)
    expect(defaults.editorTabSize).toBe(DEFAULT_EDITOR_TAB_SIZE)
    expect(defaults.editorShowMonospaceFonts).toBe(true)
    expect(defaults.editorSyntaxHighlighting).toBe(true)
    expect(defaults.editorShowLineNumbers).toBe(true)
    expect(defaults.editorWordWrap).toBe(false)
  })

  it('clamps font and tab size to their supported ranges', () => {
    expect(clampEditorFontSize(EDITOR_FONT_SIZE_MIN - 1)).toBe(EDITOR_FONT_SIZE_MIN)
    expect(clampEditorFontSize(EDITOR_FONT_SIZE_MAX + 1)).toBe(EDITOR_FONT_SIZE_MAX)
    expect(clampEditorFontSize(13.6)).toBe(14)
    expect(clampEditorFontSize('12')).toBe(DEFAULT_EDITOR_FONT_SIZE)
    expect(clampEditorTabSize(EDITOR_TAB_SIZE_MIN - 1)).toBe(EDITOR_TAB_SIZE_MIN)
    expect(clampEditorTabSize(EDITOR_TAB_SIZE_MAX + 1)).toBe(EDITOR_TAB_SIZE_MAX)
    expect(clampEditorTabSize(undefined)).toBe(DEFAULT_EDITOR_TAB_SIZE)
  })

  it('keeps a known font family and drops unknown ones', () => {
    expect(mergePreferences({ editorFontFamily: 'Monaco' }).editorFontFamily).toBe('Monaco')
    expect(mergePreferences({ editorFontFamily: 'Comic Sans' }).editorFontFamily).toBe('')
  })

  it('migrates the old diff/blame word wrap flags', () => {
    const legacy = (value: Record<string, boolean>) =>
      mergePreferences(value as unknown as Partial<UserPreferences>).editorWordWrap
    expect(legacy({ diffWordWrap: true })).toBe(true)
    expect(legacy({ blameWordWrap: true })).toBe(true)
    expect(legacy({ editorWordWrap: true, diffWordWrap: false })).toBe(true)
  })
})
