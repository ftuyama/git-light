import { describe, expect, it } from 'vitest'
import type { Commit } from '@/types/git'
import { EMPTY_TREE_SHA, multiCommitRange } from './multiCommitRange'

function commit(sha: string, parent: string | null): Commit {
  const author = {
    name: sha,
    email: `${sha}@example.com`,
    avatarUrl: '',
    initials: sha.slice(0, 1),
    color: '#000',
  }
  return {
    sha,
    shortSha: sha,
    parents: parent ? [parent] : [],
    subject: sha,
    author,
    committer: author,
    date: new Date(0),
    refs: [],
    isMerge: false,
  }
}

describe('multiCommitRange', () => {
  it('needs at least two commits', () => {
    expect(multiCommitRange([])).toBeNull()
    expect(multiCommitRange([commit('a', 'b')])).toBeNull()
  })

  it('spans from the oldest parent to the newest commit', () => {
    // Graph order is newest first.
    expect(multiCommitRange([commit('a', 'b'), commit('b', 'c'), commit('c', 'd')])).toEqual({
      fromSha: 'd',
      toSha: 'a',
    })
  })

  it('uses the empty tree when the oldest selected commit is a root', () => {
    expect(multiCommitRange([commit('a', 'b'), commit('b', null)])).toEqual({
      fromSha: EMPTY_TREE_SHA,
      toSha: 'a',
    })
  })
})
