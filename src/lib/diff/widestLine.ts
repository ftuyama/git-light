/** Default tab stop distance, matching the editor's default `tab-size: 4`. */
const DEFAULT_TAB_WIDTH = 4

/** Monospace column width: tabs advance to the next tab stop, like CSS `tab-size`. */
function visualWidth(text: string, tabWidth: number): number {
  let width = 0
  for (const char of text) {
    width += char === '\t' ? tabWidth - (width % tabWidth) : 1
  }
  return width
}

/**
 * Picks the line that establishes the content width. Diff rows are sized by
 * their own text, so the view needs the widest line to give every row the same
 * block background (GitKraken-style) instead of a ragged right edge.
 */
export function widestLine(contents: Iterable<string>, tabWidth = DEFAULT_TAB_WIDTH): string {
  let best = ''
  let bestWidth = -1
  for (const content of contents) {
    const width = visualWidth(content, tabWidth)
    if (width > bestWidth) {
      bestWidth = width
      best = content
    }
  }
  return best
}
