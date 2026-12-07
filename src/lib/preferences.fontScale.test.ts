import { describe, expect, it } from 'vitest'
import {
  clampFontScale,
  DEFAULT_FONT_SCALE,
  FONT_SCALE_OPTIONS,
  defaultPreferences,
  mergePreferences,
  stepFontScale,
  ZOOM_MAX,
  ZOOM_MIN,
} from './preferences'

describe('fontScale preference', () => {
  it('defaults to 100%', () => {
    expect(DEFAULT_FONT_SCALE).toBe(1)
    expect(defaultPreferences().fontScale).toBe(1)
    expect(mergePreferences(null).fontScale).toBe(1)
  })

  it('keeps every offered option', () => {
    for (const option of FONT_SCALE_OPTIONS) {
      expect(clampFontScale(option)).toBe(option)
      expect(mergePreferences({ fontScale: option }).fontScale).toBe(option)
    }
  })

  it('accepts any value inside the zoom range', () => {
    expect(clampFontScale(0.67)).toBe(0.67)
    expect(clampFontScale(1.234)).toBe(1.23)
  })

  it('clamps out-of-range values to the zoom bounds', () => {
    expect(clampFontScale(0.2)).toBe(ZOOM_MIN)
    expect(clampFontScale(9)).toBe(ZOOM_MAX)
    expect(mergePreferences({ fontScale: 9 }).fontScale).toBe(ZOOM_MAX)
  })

  it('falls back to the default for non-numeric values', () => {
    expect(clampFontScale('1.25')).toBe(1)
    expect(clampFontScale(undefined)).toBe(1)
    expect(clampFontScale(Number.NaN)).toBe(1)
  })

  it('steps in tenths without float drift', () => {
    expect(stepFontScale(1, 1)).toBe(1.1)
    expect(stepFontScale(1.1, 1)).toBe(1.2)
    expect(stepFontScale(1.1, -1)).toBe(1)
    expect(stepFontScale(ZOOM_MAX, 1)).toBe(ZOOM_MAX)
    expect(stepFontScale(ZOOM_MIN, -1)).toBe(ZOOM_MIN)
  })
})
