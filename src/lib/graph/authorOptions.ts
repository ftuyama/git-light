import type { Author, Commit } from '@/types/git'
import { authorKey } from './authorKey'
import { resolveAuthor } from '../resolveAuthor'

export interface AuthorOption {
  key: string
  author: Author
  label: string
}

/** Authors in the loaded commits, plus hidden ones no longer on screen. */
export function graphAuthorOptions(
  commits: Commit[],
  hiddenAuthors: ReadonlyArray<{ key: string; label: string }>,
): AuthorOption[] {
  const seen = new Map<string, Author>()
  for (const commit of commits) {
    const key = authorKey(commit.author)
    if (!seen.has(key)) seen.set(key, commit.author)
  }
  for (const author of hiddenAuthors) {
    if (!seen.has(author.key)) seen.set(author.key, resolveAuthor(author.label, author.key))
  }
  return [...seen.entries()]
    .map(([key, author]) => ({ key, author, label: author.name || key }))
    .sort((a, b) => a.label.localeCompare(b.label))
}
