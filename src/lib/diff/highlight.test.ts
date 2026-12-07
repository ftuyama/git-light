import { describe, expect, it } from 'vitest'
import { highlightBlameLines, highlightHunkLines, highlightLine } from './highlight'

/** Shiki paints tokens with an inline color per span. */
const COLORED = /style="color:/

describe('highlightLine', () => {
  it('highlights Ruby code', () => {
    const result = highlightLine('def hello', 'ruby')
    expect(result).toMatch(COLORED)
    expect(result).toContain('def')
  })

  it('highlights JavaScript code', () => {
    const result = highlightLine('const x = 1', 'javascript')
    expect(result).toMatch(COLORED)
    expect(result).toContain('const')
  })

  it('highlights TypeScript code', () => {
    const result = highlightLine('interface User { name: string }', 'typescript')
    expect(result).toMatch(COLORED)
    expect(result).toContain('interface')
  })

  it('resolves language aliases', () => {
    expect(highlightLine('class Foo', 'rb')).toMatch(COLORED)
    expect(highlightLine('let x = 1', 'js')).toMatch(COLORED)
    expect(highlightLine('type T = string', 'ts')).toMatch(COLORED)
  })

  it('escapes plaintext for unknown languages', () => {
    const result = highlightLine('a < b && c > d', 'plaintext')
    expect(result).toBe('a &lt; b &amp;&amp; c &gt; d')
    expect(result).not.toMatch(COLORED)
  })

  it('returns empty string for empty content', () => {
    expect(highlightLine('', 'ruby')).toBe('')
  })

  it('highlights a Vue script line without block context', () => {
    const result = highlightLine("import { computed } from 'vue'", 'vue')
    // github-dark keywords are red; a plain line would only get the foreground.
    expect(result).toContain('color:#F97583')
    expect(result).toContain('import')
  })

  it('keeps a Vue template line as markup', () => {
    const result = highlightLine('<span>{{ total }}</span>', 'vue')
    expect(result).toMatch(COLORED)
    expect(result).toContain('span')
  })
})

describe('highlightBlameLines', () => {
  it('highlights each line with file-level context', () => {
    const lines = ['const foo = 1', 'const bar = 2']
    const result = highlightBlameLines(lines, 'javascript')
    expect(result).toHaveLength(2)
    expect(result[0]).toMatch(COLORED)
    expect(result[1]).toMatch(COLORED)
  })

  it('falls back to per-line highlighting when split counts differ', () => {
    const result = highlightBlameLines(['let x = 1'], 'javascript')
    expect(result[0]).toMatch(COLORED)
  })

  it('escapes plaintext lines', () => {
    const result = highlightBlameLines(['a < b'], 'plaintext')
    expect(result[0]).toBe('a &lt; b')
  })
})

describe('highlightHunkLines', () => {
  it('preserves multi-line block comments across lines', () => {
    const result = highlightHunkLines(['/* block', 'continued */'], 'javascript')
    expect(result).toHaveLength(2)
    expect(result[0]).toMatch(COLORED)
    expect(result[1]).toMatch(COLORED)
  })

  it('highlights Vue SFC script content via embedded sub-language', () => {
    const lines = [
      '<script setup lang="ts">',
      'const x = ref(1);',
      '</script>',
    ]
    const result = highlightHunkLines(lines, 'vue')
    expect(result).toHaveLength(3)
    expect(result[1]).toMatch(COLORED)
  })

  it('falls back to script highlighting for marker-less Vue hunks', () => {
    const result = highlightHunkLines(['const x = ref(1);'], 'vue')
    expect(result[0]).toMatch(COLORED)
  })

  it('highlights marker-less Vue template hunks as markup', () => {
    const result = highlightHunkLines(['  <div :class="foo">Hello</div>'], 'vue')
    expect(result[0]).toMatch(COLORED)
  })

  it('highlights marker-less Vue style hunks as CSS', () => {
    const result = highlightHunkLines(['.foo { color: red; }'], 'vue')
    expect(result[0]).toMatch(COLORED)
  })

  it('prefers script over CSS for arrow callbacks and if-braces', () => {
    const lines = [
      'const highlight = useMemoize((content: string, language: string) =>',
      '  highlightLine(content, language),',
      ')',
      'if (line.type === \'add\') {',
      '  return map',
      '}',
    ]
    const result = highlightHunkLines(lines, 'vue')
    expect(result[0]).toMatch(COLORED)
    expect(result[0]).toContain('const')
    expect(result[3]).toMatch(COLORED)
  })

  it('keeps CSS @import as CSS, not script', () => {
    const result = highlightHunkLines(['@import url("foo.css");'], 'vue')
    // CSS grammar keeps the at-rule whole; the TS grammar would split it.
    expect(result[0]).toContain('@import url(&quot;foo.css&quot;);')
  })
})
