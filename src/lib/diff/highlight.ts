import { ref } from 'vue'
import { createHighlighterCoreSync, type HighlighterCore, type ThemedToken } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import bash from '@shikijs/langs/bash'
import css from '@shikijs/langs/css'
import go from '@shikijs/langs/go'
import html from '@shikijs/langs/html'
import java from '@shikijs/langs/java'
import javascript from '@shikijs/langs/javascript'
import json from '@shikijs/langs/json'
import jsx from '@shikijs/langs/jsx'
import markdown from '@shikijs/langs/markdown'
import python from '@shikijs/langs/python'
import ruby from '@shikijs/langs/ruby'
import rust from '@shikijs/langs/rust'
import sql from '@shikijs/langs/sql'
import tsx from '@shikijs/langs/tsx'
import typescript from '@shikijs/langs/typescript'
import vue from '@shikijs/langs/vue'
import xml from '@shikijs/langs/xml'
import yaml from '@shikijs/langs/yaml'
import darkPlus from '@shikijs/themes/dark-plus'
import dracula from '@shikijs/themes/dracula'
import githubDark from '@shikijs/themes/github-dark'
import githubLight from '@shikijs/themes/github-light'
import monokai from '@shikijs/themes/monokai'
import oneDarkPro from '@shikijs/themes/one-dark-pro'

/**
 * Syntax highlighting backed by Shiki (TextMate grammars). Tokens carry an
 * inline color, so diffs pick up far more scopes than the previous
 * highlight.js pass: properties, parameters and types get their own colors.
 */

let highlighter: HighlighterCore | null = null

function getHighlighter(): HighlighterCore {
  if (!highlighter) {
    highlighter = createHighlighterCoreSync({
      themes: [githubDark, githubLight, darkPlus, oneDarkPro, dracula, monokai],
      langs: [
        bash,
        css,
        go,
        html,
        java,
        javascript,
        json,
        jsx,
        markdown,
        python,
        ruby,
        rust,
        sql,
        tsx,
        typescript,
        vue,
        xml,
        yaml,
      ],
      engine: createJavaScriptRegexEngine(),
    })
    watchThemeAttributes()
  }
  return highlighter
}

/** Loads grammars and themes ahead of the first highlighted view. */
export function warmHighlighter(): void {
  getHighlighter()
}

/**
 * Shiki's JS regex engine compiles a grammar's regular expressions lazily on
 * the first tokenization, and that first pass can block for tens of
 * milliseconds per language. Feeding a representative snippet while the user
 * is still choosing a file moves that cost out of the first render.
 */
const LANGUAGE_WARM_SAMPLES: Record<string, string> = {
  bash: `#!/usr/bin/env bash
set -euo pipefail
# deploy helper
name="world"
if [ -f "$1" ]; then
  echo "hello $name" | grep -q "x"
fi
`,
  css: `/* theme */
:root { --color: #fff; }
@media (min-width: 640px) {
  .panel > .item:hover { color: var(--color); background: rgba(0, 0, 0, 0.5); transform: translateX(1px); }
}
`,
  go: `package main

import "fmt"

// Server handles requests.
type Server struct { Name string \`json:"name"\` }

func (s *Server) Run(ctx context.Context) (int, error) {
  if s == nil { return 0, fmt.Errorf("nil %q", "x") }
  return len(s.Name), nil
}
`,
  html: `<!doctype html>
<html lang="en">
  <!-- comment -->
  <head><meta charset="utf-8"><title>Demo</title></head>
  <body><div id="app" class="root" data-value="1">Hello &amp; <span>{{ value }}</span></div></body>
</html>
`,
  java: `package demo;

import java.util.*;

/** Documented helper. */
public class App<T> {
  private final List<String> items = new ArrayList<>();
  public static void main(String[] args) { System.out.println("hi " + 1.5); }
}
`,
  javascript: `import { ref } from 'vue'
// helper
export async function load(url) {
  const re = /^https?:\\/\\//i
  const label = \`user \${url}\`
  const data = await fetch(url).then((res) => res.json()).catch(() => null)
  try { return re.test(url) ? data : null } finally { console.debug(label, 1.5, true, null) }
}
`,
  json: `{ "name": "demo", "version": 1, "enabled": true, "items": [1, 2.5, null], "nested": { "key": "value" } }`,
  jsx: `import { useState } from 'react'
// component
export function App({ count }) {
  const [open, setOpen] = useState(false)
  const items = [1, 2].map((n) => <li key={n}>{n}</li>)
  return <ul className="list" onClick={() => setOpen(!open)}>{count}{items}</ul>
}
`,
  markdown: `# Title

Some **bold** and _italic_ text with a [link](https://example.com).

- item one
- item two

\`\`\`ts
const x = 1
\`\`\`
`,
  python: `import os
from dataclasses import dataclass

# helper
@dataclass
class Item:
    name: str = "demo"

def run(items: list[Item]) -> int:
    return sum(len(i.name) for i in items if i.name)
`,
  ruby: `require 'json'
# helper
class Runner
  def initialize(name)
    @name = name
  end

  def call(items = [])
    items.select { |item| item[:name] == @name }.map { |item| "#{@name}: #{item[:count]}" }
  end
end
`,
  rust: `use std::collections::HashMap;

/// Documented helper.
#[derive(Debug, Clone)]
pub struct Item<'a> { pub name: &'a str, pub count: usize }

impl Item<'_> {
    pub fn run(&self, items: &[usize]) -> Result<usize, String> {
        if items.is_empty() { return Err(format!("empty {}", self.name)); }
        Ok(items.iter().sum())
    }
}
`,
  sql: `-- report
SELECT u.id, u.name, COUNT(o.id) AS total
FROM users u
LEFT JOIN orders o ON o.user_id = u.id
WHERE u.active = TRUE AND o.total > 10
GROUP BY u.id, u.name
ORDER BY total DESC
LIMIT 10;
`,
  tsx: `import type { FC } from 'react'
// component
export const App: FC<{ count: number }> = ({ count }) => {
  const items = [1, 2, 3].map((n) => <li key={n}>{\`item \${n}\`}</li>)
  return <ul className="list">{count}{items}</ul>
}
`,
  typescript: `import { ref, computed } from 'vue'
// helper
export interface User<T extends string = string> {
  readonly id: number
  name?: T
  tags: string[]
}
export async function load<T>(url: string): Promise<T | null> {
  const re = /^https?:\\/\\//i
  const label = \`user \${url}\`
  const data = await fetch(url).then((res) => res.json()).catch(() => null)
  try {
    return re.test(url) ? (data as T) : null
  } finally {
    console.debug(label, 1.5, true, null, /x/g)
  }
}
`,
  vue: `<template>
  <div :class="cls" @click="onClick">{{ message }}</div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
const count = ref(1)
const doubled = computed(() => count.value * 2)
</script>
<style scoped>
.root { color: var(--color-fg); background: rgba(0, 0, 0, 0.5); }
</style>
`,
  xml: `<?xml version="1.0" encoding="UTF-8"?>
<!-- note -->
<root xmlns:h="http://www.w3.org/TR/html4/">
  <item id="1" enabled="true">value &amp; more</item>
</root>
`,
  yaml: `# config
name: demo
version: 1
enabled: true
items:
  - one
  - two
nested: { key: "value", count: 2 }
`,
}

const DEFAULT_WARM_SAMPLE = `// comment\nconst value = 1\nfunction run(arg) { return arg ? "a" : 'b' }\n`

export function warmHighlighterLanguage(language: string): void {
  const lang = resolveLanguage(language)
  if (!lang) return
  const lines = (LANGUAGE_WARM_SAMPLES[lang] ?? DEFAULT_WARM_SAMPLE).split('\n')
  let index = 0
  const step = (): void => {
    try {
      getHighlighter().codeToTokens(lines[index], { lang, theme: currentTheme() })
    } catch {
      // A grammar that fails to warm still gets its normal per-line fallback.
    }
    index += 1
    if (index < lines.length) setTimeout(step, 0)
  }
  setTimeout(step, 0)
}

/**
 * Bumped whenever the resolved theme changes so components re-render the code
 * they already highlighted. Reads inside the highlight helpers make the
 * template a dependency without threading a prop through every view.
 */
export const codeThemeTick = ref(0)

let themeObserver: MutationObserver | undefined

function watchThemeAttributes(): void {
  if (themeObserver || typeof MutationObserver === 'undefined' || typeof document === 'undefined') {
    return
  }
  themeObserver = new MutationObserver(() => {
    codeThemeTick.value += 1
  })
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-syntax'],
  })
}

/** Explicit code palettes map to their closest bundled Shiki theme. */
const SYNTAX_THEMES: Record<string, string> = {
  gitkraken: 'dark-plus',
  'github-dark': 'github-dark',
  'one-dark': 'one-dark-pro',
  dracula: 'dracula',
  monokai: 'monokai',
}

const LIGHT_APP_THEMES = new Set(['light', 'solarized-light'])

/** `app` follows the app theme; explicit code palettes keep their own colors. */
function resolveTheme(): string {
  if (typeof document === 'undefined') return 'github-dark'
  const root = document.documentElement
  const syntax = root.dataset.syntax ?? 'app'
  const explicit = SYNTAX_THEMES[syntax]
  if (explicit) return explicit
  return LIGHT_APP_THEMES.has(root.dataset.theme ?? '') ? 'github-light' : 'github-dark'
}

let cachedTick = -1
let cachedTheme = ''

/**
 * Reading the tick registers the theme attributes as a dependency, so a
 * computed that highlights rows re-runs after the palette changes.
 */
function currentTheme(): string {
  const tick = codeThemeTick.value
  if (tick !== cachedTick || !cachedTheme) {
    cachedTick = tick
    cachedTheme = resolveTheme()
  }
  return cachedTheme
}

const aliasMap: Record<string, string> = {
  ts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  jsx: 'jsx',
  md: 'markdown',
  yml: 'yaml',
  sh: 'bash',
  shell: 'bash',
  rb: 'ruby',
  vue: 'vue',
}

function resolveLanguage(language: string): string | null {
  if (language === 'plaintext') return null
  const lang = aliasMap[language] ?? language
  return getHighlighter().getLanguage(lang) ? lang : null
}

/** Escape a raw source line for `v-html` when syntax highlighting is off. */
export function escapeHtmlLine(content: string): string {
  return escapeHtml(content)
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const FONT_ITALIC = 1
const FONT_BOLD = 2
const FONT_UNDERLINE = 4

function tokenHtml(token: ThemedToken): string {
  const styles: string[] = []
  if (token.color) styles.push(`color:${token.color}`)
  if (token.fontStyle) {
    if (token.fontStyle & FONT_ITALIC) styles.push('font-style:italic')
    if (token.fontStyle & FONT_BOLD) styles.push('font-weight:bold')
    if (token.fontStyle & FONT_UNDERLINE) styles.push('text-decoration:underline')
  }
  const content = escapeHtml(token.content)
  return styles.length > 0 ? `<span style="${styles.join(';')}">${content}</span>` : content
}

function renderLine(tokens: ThemedToken[]): string {
  return tokens.map(tokenHtml).join('')
}

/** Small bounded cache: virtualized rows call this on every scroll frame. */
const lineCache = new Map<string, string>()
const LINE_CACHE_LIMIT = 4000

function cachedLine(key: string, render: () => string): string {
  const hit = lineCache.get(key)
  if (hit != null) return hit
  const html = render()
  if (lineCache.size >= LINE_CACHE_LIMIT) lineCache.clear()
  lineCache.set(key, html)
  return html
}

/** Highlights a single line. Multi-line tokens are handled by `highlightHunkLines`. */
export function highlightLine(content: string, language: string): string {
  if (!content) return ''
  const theme = currentTheme()
  const lang = resolveLanguage(language)
  if (!lang) return escapeHtml(content)
  if (lang === 'vue') return highlightVueLine(content, theme)
  return cachedLine(`${theme}|${lang}|${content}`, () => highlightWith(content, lang, theme))
}

function highlightWith(content: string, lang: string, theme: string): string {
  const { tokens } = getHighlighter().codeToTokens(content, { lang, theme })
  return tokens.map(renderLine).join('')
}

/**
 * A single line of a Vue SFC loses its block context. Picking the sub-language
 * from the line itself keeps `<script>` code colored even when the view
 * highlights row by row (the whole-file modes do).
 */
function highlightVueLine(content: string, theme: string): string {
  const lang = vueLineLanguage(content)
  return cachedLine(`${theme}|${lang}|${content}`, () => highlightWith(content, lang, theme))
}

function vueLineLanguage(line: string): string {
  if (VUE_BLOCK_MARKER.test(line) || HTML_TAG.test(line) || hasVueInterpolation(line)) {
    return 'vue'
  }
  if (SCRIPT_SIGNAL.test(line)) return 'typescript'
  if (CSS_LINE.test(line) || CSS_DECLARATION.test(line)) return 'css'
  // Marker-less Vue lines in diffs are overwhelmingly `<script>` code.
  return 'typescript'
}

/** Highlight an entire blame buffer, then split back into per-line HTML. */
export function highlightBlameLines(contents: string[], language: string): string[] {
  return highlightHunkLines(contents, language)
}

/**
 * Highlights joined lines so multi-line tokens (block comments, template
 * strings) stay intact, then returns one HTML fragment per line. Shiki's
 * tokens are already split by line, so no re-balancing is needed.
 */
export function highlightHunkLines(contents: string[], language: string): string[] {
  if (contents.length === 0) return []

  const theme = currentTheme()
  const lang = resolveLanguage(language)
  if (!lang) return contents.map(escapeHtml)

  if (lang === 'vue') return highlightVueLines(contents, theme)

  return joinedLines(contents, lang, theme) ?? contents.map((line) => highlightLine(line, language))
}

function joinedLines(contents: string[], lang: string, theme: string): string[] | null {
  try {
    const { tokens } = getHighlighter().codeToTokens(contents.join('\n'), { lang, theme })
    if (tokens.length !== contents.length) return null
    return tokens.map(renderLine)
  } catch {
    return null
  }
}

function hasColoredTokens(contents: string[], lang: string, theme: string): boolean {
  try {
    const result = getHighlighter().codeToTokens(contents.join('\n'), { lang, theme })
    return result.tokens.some((line) =>
      line.some((token) => token.color && token.color !== result.fg),
    )
  } catch {
    return false
  }
}

const VUE_BLOCK_MARKER = /<\/?(template|script|style)[\s>/]/i
const HTML_TAG = /<\/?[a-z][^>]*>/i
/** `{{ … }}` on the line. Index scanning keeps the check linear in the line length. */
function hasVueInterpolation(line: string): boolean {
  const open = line.indexOf('{{')
  return open !== -1 && line.indexOf('}}', open + 2) !== -1
}
const CSS_LINE = /^\s*([.#@:a-z-][^{};]*\{|@media|@import|@keyframes)/i
const CSS_DECLARATION = /^\s*[a-z-]+\s*:[^;]+;\s*$/i
// Script signals must win over the CSS heuristics: `if (...) {` and arrow
// callbacks like `() => {` match CSS_LINE but are far more likely to be
// `<script>` code in a marker-less hunk. (?<!@) keeps CSS `@import` out.
const SCRIPT_SIGNAL = /(?<!@)\b(const|let|var|function|import|export|return|interface|type|enum|extends|if|for|while|=>)\b/

/**
 * Vue SFC hunks need block-aware highlighting. A hunk spanning `<script>` /
 * `<style>` markers highlights correctly as joined `vue` (the grammar embeds
 * JS/CSS sub-languages). But a hunk fully inside `<script>` has no markers, so
 * joined `vue` yields no colored tokens — fall back to TypeScript (superset of
 * the JS usually found there) or CSS for style-only hunks.
 */
function highlightVueLines(contents: string[], theme: string): string[] {
  if (contents.some((line) => VUE_BLOCK_MARKER.test(line))) {
    return joinedLines(contents, 'vue', theme) ?? contents.map(escapeHtml)
  }

  if (hasColoredTokens(contents, 'vue', theme)) {
    const parts = joinedLines(contents, 'vue', theme)
    if (parts) return parts
  }

  const looksTemplate = contents.some((line) => HTML_TAG.test(line) || hasVueInterpolation(line))
  if (looksTemplate) {
    const parts = joinedLines(contents, 'vue', theme)
    if (parts) return parts
  }

  // Script first: control flow and declarations (`if (…) {`, `() => {`)
  // also match the CSS brace heuristics but are overwhelmingly `<script>`
  // code in a marker-less SFC hunk.
  const looksScript = contents.some((line) => SCRIPT_SIGNAL.test(line))
  if (looksScript) {
    const tsParts = joinedLines(contents, 'typescript', theme)
    if (tsParts) return tsParts
  }

  const looksCss =
    !looksTemplate &&
    contents.some((line) => CSS_LINE.test(line) || CSS_DECLARATION.test(line))
  if (looksCss) {
    const cssParts = joinedLines(contents, 'css', theme)
    if (cssParts) return cssParts
  }

  const tsParts = joinedLines(contents, 'typescript', theme)
  if (tsParts) return tsParts

  return contents.map((line) => highlightLine(line, 'vue'))
}
