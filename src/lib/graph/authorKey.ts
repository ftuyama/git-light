/** Stable identity for an author: email when present, otherwise the name. */
export function authorKey(author: { name: string; email?: string }): string {
  return (author.email?.trim() || author.name.trim()).toLowerCase()
}
