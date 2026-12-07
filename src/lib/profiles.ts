import { PREFERENCES_KEY, type UserPreferences } from './preferences'

/**
 * Profiles let one install keep independent sets of settings and open
 * repository tabs. The registry lives in its own key; every profile's
 * preferences live in a key derived from its id.
 */
export const PROFILES_KEY = 'git-light:profiles'

/** The migrated, pre-profiles profile keeps the original preferences key. */
export const DEFAULT_PROFILE_ID = 'default'

export const PROFILE_ICON_IDS = [
  'user',
  'briefcase',
  'laptop',
  'folder-git',
  'rocket',
  'star',
  'code',
  'flask',
  'bug',
  'globe',
  'heart',
  'graduation-cap',
  'music',
  'gamepad',
  'camera',
  'book',
] as const

export type ProfileIconId = (typeof PROFILE_ICON_IDS)[number]

export const DEFAULT_PROFILE_ICON: ProfileIconId = 'user'

export interface Profile {
  id: string
  name: string
  icon: ProfileIconId
}

export interface ProfilesState {
  version: 1
  activeId: string
  profiles: Profile[]
}

/**
 * Active profile id for code that reads/writes preferences without a store
 * (the UI store). Kept module-level so `stores/ui.ts` does not depend on the
 * profiles store.
 */
let activeProfileId: string = DEFAULT_PROFILE_ID

export function currentProfileId(): string {
  return activeProfileId
}

export function setCurrentProfileId(id: string): void {
  activeProfileId = id || DEFAULT_PROFILE_ID
}

export function preferencesKeyFor(profileId: string): string {
  return profileId === DEFAULT_PROFILE_ID ? PREFERENCES_KEY : `${PREFERENCES_KEY}:${profileId}`
}

export function currentPreferencesKey(): string {
  return preferencesKeyFor(activeProfileId)
}

export function isProfileIcon(value: unknown): value is ProfileIconId {
  return typeof value === 'string' && (PROFILE_ICON_IDS as readonly string[]).includes(value)
}

export function sanitizeProfiles(value: unknown): ProfilesState | null {
  if (value == null || typeof value !== 'object') return null
  const raw = value as Partial<ProfilesState>
  if (!Array.isArray(raw.profiles)) return null

  const profiles: Profile[] = []
  const seen = new Set<string>()
  for (const entry of raw.profiles) {
    if (entry == null || typeof entry !== 'object') continue
    const id = typeof entry.id === 'string' ? entry.id.trim() : ''
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    profiles.push({ id, name, icon: isProfileIcon(entry.icon) ? entry.icon : DEFAULT_PROFILE_ICON })
  }
  if (profiles.length === 0) return null

  const activeId =
    typeof raw.activeId === 'string' && profiles.some((profile) => profile.id === raw.activeId)
      ? raw.activeId
      : profiles[0]!.id
  return { version: 1, activeId, profiles }
}

export function createProfileId(): string {
  // `randomUUID` needs a secure context, which Tauri's custom protocol may not
  // provide; `getRandomValues` is available everywhere the app runs.
  if (typeof crypto.randomUUID === 'function') return `profile-${crypto.randomUUID()}`
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return `profile-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Registry read; also points the module at the persisted active profile. */
export function readProfiles(): ProfilesState | null {
  const store = storage()
  if (!store) return null
  try {
    const raw = store.getItem(PROFILES_KEY)
    if (!raw) return null
    const parsed = sanitizeProfiles(JSON.parse(raw))
    if (parsed) setCurrentProfileId(parsed.activeId)
    return parsed
  } catch {
    return null
  }
}

export function writeProfiles(state: ProfilesState): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(PROFILES_KEY, JSON.stringify(state))
  } catch {
    /* ignore quota/privacy failures */
  }
}

export function readProfilePreferences(profileId: string): Partial<UserPreferences> | null {
  const store = storage()
  if (!store) return null
  try {
    const raw = store.getItem(preferencesKeyFor(profileId))
    return raw ? (JSON.parse(raw) as Partial<UserPreferences>) : null
  } catch {
    return null
  }
}

export function writeProfilePreferences(profileId: string, prefs: UserPreferences): void {
  const store = storage()
  if (!store) return
  try {
    store.setItem(preferencesKeyFor(profileId), JSON.stringify(prefs))
  } catch {
    /* ignore */
  }
}

export function removeProfilePreferences(profileId: string): void {
  const store = storage()
  if (!store) return
  try {
    store.removeItem(preferencesKeyFor(profileId))
  } catch {
    /* ignore */
  }
}
