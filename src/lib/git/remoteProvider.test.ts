import { describe, expect, it } from 'vitest'
import type { Repository } from '@/types/git'
import { remoteProvider, remoteProviderFor } from './remoteProvider'

describe('remoteProvider', () => {
  it.each([
    ['https://github.com/owner/repo.git', 'github'],
    ['git@github.com:owner/repo.git', 'github'],
    ['ssh://git@gitlab.com/owner/repo.git', 'gitlab'],
    ['https://gitlab.com/owner/repo.git', 'gitlab'],
    ['git@bitbucket.org:owner/repo.git', 'bitbucket'],
    ['https://codeberg.org/owner/repo.git', 'gitea'],
  ])('detects the provider for %s', (url, expected) => {
    expect(remoteProvider(url)).toBe(expected)
  })

  it('detects self-hosted instances from their hostname', () => {
    expect(remoteProvider('git@gitlab.example.com:owner/repo.git')).toBe('gitlab')
  })

  it('returns null for unknown or empty remotes', () => {
    expect(remoteProvider('git@example.com:owner/repo.git')).toBeNull()
    expect(remoteProvider('')).toBeNull()
    expect(remoteProvider(null)).toBeNull()
  })
})

describe('remoteProviderFor', () => {
  const repository = {
    remoteUrl: 'git@github.com:owner/repo.git',
    remotes: [
      { name: 'origin', fetchUrl: 'git@github.com:owner/repo.git', pushUrl: '' },
      { name: 'upstream', fetchUrl: 'https://gitlab.com/owner/repo.git', pushUrl: '' },
    ],
  } as unknown as Repository

  it('resolves the provider from the matching named remote', () => {
    expect(remoteProviderFor(repository, 'upstream')).toBe('gitlab')
  })

  it('falls back to remoteUrl for origin when the remotes list is missing', () => {
    const withoutRemotes = { remoteUrl: 'git@github.com:owner/repo.git' } as unknown as Repository
    expect(remoteProviderFor(withoutRemotes, 'origin')).toBe('github')
  })

  it('returns null without a repository', () => {
    expect(remoteProviderFor(undefined, 'origin')).toBeNull()
  })
})
