import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

/**
 * The packaged webview enforces every CSP it receives, so a second copy in the
 * HTML silently shadowed tauri.conf.json and dropped Shiki's inline token
 * colors in release builds only. Keep one source of truth.
 */
describe('app CSP', () => {
  it('is declared only in tauri.conf.json, not in index.html', () => {
    expect(read('../../index.html')).not.toMatch(/http-equiv=["']Content-Security-Policy/i)
  })

  it('allows the inline styles Shiki emits for tokens', () => {
    const conf = JSON.parse(read('../../src-tauri/tauri.conf.json')) as {
      app: { security: { csp: string } }
    }
    expect(conf.app.security.csp).toContain("style-src 'self' 'unsafe-inline'")
  })

  it('does not put an inline <style> in index.html', () => {
    // Tauri adds a nonce to inline <style> tags at build time and appends it
    // to style-src. A nonce makes the browser ignore 'unsafe-inline', which
    // blocks the style attributes Shiki emits for every token.
    expect(read('../../index.html')).not.toMatch(/<style[\s>]/i)
  })
})
