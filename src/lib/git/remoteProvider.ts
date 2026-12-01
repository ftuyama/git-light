import type { Ref, Repository } from '@/types/git'

export type RemoteProvider = 'github' | 'gitlab' | 'bitbucket' | 'gitea'

const HOSTED_PROVIDERS: Record<string, RemoteProvider> = {
  'github.com': 'github',
  'gitlab.com': 'gitlab',
  'bitbucket.org': 'bitbucket',
  'gitea.com': 'gitea',
  'codeberg.org': 'gitea',
}

/** Self-hosted instances usually keep the product name in their hostname. */
const HOST_HINTS: Array<[RemoteProvider, string]> = [
  ['github', 'github'],
  ['gitlab', 'gitlab'],
  ['bitbucket', 'bitbucket'],
  ['gitea', 'gitea'],
]

/** Remote name behind a remote branch ref (e.g. `origin`), or undefined for other refs. */
export function remoteNameFromRef(ref: Ref): string | undefined {
  if (ref.type !== 'remoteBranch') return undefined
  const key = ref.name.startsWith('refs/remotes/')
    ? ref.name.slice('refs/remotes/'.length)
    : ref.name
  const slash = key.indexOf('/')
  return slash === -1 ? undefined : key.slice(0, slash)
}

/** Resolve the hosted Git provider for a named remote (`origin`, `upstream`, ...). */
export function remoteProviderFor(
  repository: Repository | null | undefined,
  remoteName: string,
): RemoteProvider | null {
  if (!repository) return null
  const remote = repository.remotes?.find((entry) => entry.name === remoteName)
  const url =
    remote?.fetchUrl ||
    remote?.pushUrl ||
    (remoteName === 'origin' ? repository.remoteUrl : '')
  return remoteProvider(url)
}

/** Resolve the hosted Git provider for a remote URL, or null when unknown. */
export function remoteProvider(remoteUrl: string | null | undefined): RemoteProvider | null {
  const host = remoteHost(remoteUrl)
  if (!host) return null
  if (HOSTED_PROVIDERS[host]) return HOSTED_PROVIDERS[host]
  const hint = HOST_HINTS.find(([, needle]) => host.includes(needle))
  return hint ? hint[0] : null
}

/** Extract the host from an HTTPS, SSH or scp-like Git remote URL. */
function remoteHost(remoteUrl: string | null | undefined): string {
  const trimmed = remoteUrl?.trim() ?? ''
  if (!trimmed) return ''

  const scpLike = trimmed.match(/^[^/@\s]+@([^:/\s]+):/)
  if (scpLike) return scpLike[1].toLowerCase()

  try {
    return new URL(trimmed).hostname.toLowerCase()
  } catch {
    return ''
  }
}
