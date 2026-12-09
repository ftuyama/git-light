import { afterEach, describe, expect, it, vi } from 'vitest'
import { isMacPlatform } from './platform'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('isMacPlatform', () => {
  it('detects macOS from navigator.platform', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel' })
    expect(isMacPlatform()).toBe(true)
  })

  it('treats Windows and Linux as non-mac', () => {
    vi.stubGlobal('navigator', { platform: 'Win32' })
    expect(isMacPlatform()).toBe(false)
    vi.stubGlobal('navigator', { platform: 'Linux x86_64' })
    expect(isMacPlatform()).toBe(false)
  })

  it('prefers the reduced userAgentData platform when present', () => {
    vi.stubGlobal('navigator', { userAgentData: { platform: 'macOS' }, platform: '' })
    expect(isMacPlatform()).toBe(true)
    vi.stubGlobal('navigator', { userAgentData: { platform: 'Windows' }, platform: 'MacIntel' })
    expect(isMacPlatform()).toBe(false)
  })

  it('defaults to mac when no navigator exists (SSR/tests)', () => {
    vi.stubGlobal('navigator', undefined)
    expect(isMacPlatform()).toBe(true)
  })
})
