import type { Commit, Ref } from '@/types/git'

/** Commit row for graph-layout tests. */
export function makeCommit(sha: string, parents: string[], refs: Ref[] = []): Commit {
  return {
    sha,
    shortSha: sha.slice(0, 7),
    parents,
    subject: sha,
    author: {
      name: 'Test',
      email: 't@e.st',
      avatarUrl: '',
      initials: 'TT',
      color: '#fff',
    },
    committer: {
      name: 'Test',
      email: 't@e.st',
      avatarUrl: '',
      initials: 'TT',
      color: '#fff',
    },
    date: new Date(0),
    refs,
    isMerge: parents.length > 1,
  }
}

export function branchRef(
  name: string,
  type: 'localBranch' | 'remoteBranch' = 'localBranch',
  isHead = false,
): Ref {
  return {
    type,
    name: type === 'localBranch' ? `refs/heads/${name}` : `refs/remotes/origin/${name}`,
    label: name,
    isHead,
  }
}
