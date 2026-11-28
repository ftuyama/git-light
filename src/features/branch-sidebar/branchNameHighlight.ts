export interface BranchNameSegment {
  text: string
  /** True when the segment matched the search query and should be highlighted. */
  match: boolean
}

/**
 * Split a branch name into plain and matched segments for the sidebar search.
 * `query` is expected to be trimmed and lowercased by the caller; every
 * occurrence is highlighted case-insensitively while the original case is kept.
 */
export function highlightBranchName(name: string, query: string): BranchNameSegment[] {
  const term = query.trim().toLowerCase()
  if (!name || !term) return [{ text: name, match: false }]

  const haystack = name.toLowerCase()
  const segments: BranchNameSegment[] = []
  let cursor = 0
  let from = haystack.indexOf(term)

  while (from !== -1) {
    if (from > cursor) segments.push({ text: name.slice(cursor, from), match: false })
    segments.push({ text: name.slice(from, from + term.length), match: true })
    cursor = from + term.length
    from = haystack.indexOf(term, cursor)
  }

  if (cursor < name.length) segments.push({ text: name.slice(cursor), match: false })
  return segments
}
