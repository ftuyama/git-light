import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_PROFILE_ICON,
  PROFILES_KEY,
  currentProfileId,
  preferencesKeyFor,
  readProfilePreferences,
  readProfiles,
  removeProfilePreferences,
  sanitizeProfiles,
  setCurrentProfileId,
  writeProfilePreferences,
  writeProfiles,
} from './profiles'
import { PREFERENCES_KEY, defaultPreferences } from './preferences'

function fakeStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, value),
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage())
  setCurrentProfileId('default')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('profile icons', () => {
  it('falls back to the default icon for unknown values', () => {
    const state = sanitizeProfiles({
      activeId: 'b',
      profiles: [
        { id: 'a', name: 'A', icon: 'rocket' },
        { id: 'b', name: 'B', icon: 'not-an-icon' },
      ],
    })
    expect(state?.profiles.map((profile) => profile.icon)).toEqual(['rocket', DEFAULT_PROFILE_ICON])
  })
})

describe('sanitizeProfiles', () => {
  it('rejects empty or malformed registries', () => {
    expect(sanitizeProfiles(null)).toBeNull()
    expect(sanitizeProfiles({ profiles: [] })).toBeNull()
    expect(sanitizeProfiles({ profiles: [{ id: '', name: 'x' }] })).toBeNull()
  })

  it('drops invalid entries, unique ids and repairs the active id', () => {
    const state = sanitizeProfiles({
      activeId: 'missing',
      profiles: [
        { id: 'a', name: 'Alpha', icon: 'star' },
        { id: 'a', name: 'Duplicate', icon: 'bug' },
        { id: 'b', name: '  ' },
        { id: 'c', name: ' Gamma ', icon: 'rocket' },
      ],
    })
    expect(state).toEqual({
      version: 1,
      activeId: 'a',
      profiles: [
        { id: 'a', name: 'Alpha', icon: 'star' },
        { id: 'c', name: 'Gamma', icon: 'rocket' },
      ],
    })
  })
})

describe('preferences keys', () => {
  it('keeps the original key for the migrated default profile', () => {
    expect(preferencesKeyFor('default')).toBe(PREFERENCES_KEY)
    expect(preferencesKeyFor('profile-123')).toBe(`${PREFERENCES_KEY}:profile-123`)
  })

  it('round-trips the registry and points at the active profile', () => {
    writeProfiles({
      version: 1,
      activeId: 'profile-2',
      profiles: [{ id: 'profile-2', name: 'Work', icon: 'briefcase' }],
    })
    expect(currentProfileId()).toBe('default')
    expect(readProfiles()).toEqual({
      version: 1,
      activeId: 'profile-2',
      profiles: [{ id: 'profile-2', name: 'Work', icon: 'briefcase' }],
    })
    expect(currentProfileId()).toBe('profile-2')
    expect(localStorage.getItem(PROFILES_KEY)).toContain('profile-2')
  })

  it('reads, writes and removes per-profile preferences', () => {
    const prefs = { ...defaultPreferences(), theme: 'dracula' as const }
    writeProfilePreferences('profile-3', prefs)
    expect(readProfilePreferences('profile-3')?.theme).toBe('dracula')
    expect(readProfilePreferences('default')).toBeNull()
    removeProfilePreferences('profile-3')
    expect(readProfilePreferences('profile-3')).toBeNull()
  })
})
