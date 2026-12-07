import type { DiffHunk, DiffLine, DiffResult } from '@shared/git/models'
import type { FileStatus } from '@/types/git'

/**
 * Deterministic diff content for the mock backend. Without it the diff panel
 * is always empty when the app runs on generated data, which makes the mock
 * useless for screenshots and manual UI checks.
 */

type DraftLine = { type: DiffLine['type']; content: string }

const TS_CONTEXT: DraftLine[][] = [
  [
    { type: 'context', content: "import { createHmac } from 'node:crypto'" },
    { type: 'context', content: "import { request } from '../lib/http'" },
    { type: 'del', content: "const MAX_ATTEMPTS = 2" },
    { type: 'add', content: "const MAX_ATTEMPTS = 4" },
    { type: 'add', content: 'const TIMEOUT_MS = 15_000' },
    { type: 'context', content: '' },
    { type: 'context', content: 'export async function authorizePayment(' },
    { type: 'context', content: '  intent: PaymentIntent,' },
    { type: 'context', content: '): Promise<PaymentReceipt> {' },
  ],
  [
    { type: 'context', content: '  const response = await request(' },
    { type: 'del', content: "    '/v1/payments/authorize'," },
    { type: 'del', content: '    intent,' },
    { type: 'add', content: "    '/v1/payments/authorize'," },
    { type: 'add', content: '    {' },
    { type: 'add', content: '      body: intent,' },
    { type: 'add', content: '      timeout: TIMEOUT_MS,' },
    { type: 'add', content: '      attempts: MAX_ATTEMPTS,' },
    { type: 'add', content: '    },' },
    { type: 'context', content: '  )' },
    { type: 'context', content: '' },
    { type: 'context', content: '  if (!response.ok) {' },
    { type: 'del', content: "    throw new Error('payment failed')" },
    { type: 'add', content: "    logger.error('authorize failed', { status: response.status })" },
    { type: 'add', content: '    throw new PaymentError(response.status, response.message)' },
    { type: 'context', content: '  }' },
  ],
  [
    { type: 'context', content: '  return response.data' },
    { type: 'context', content: '}' },
    { type: 'add', content: '' },
    { type: 'add', content: 'export function refundPayment(id: string, amount: number) {' },
    { type: 'add', content: '  return request(' },
    { type: 'add', content: '    `/v1/payments/${id}/refund`,' },
    { type: 'add', content: "    { method: 'POST', body: { amount } }," },
    { type: 'add', content: '  )' },
    { type: 'add', content: '}' },
  ],
]

const VUE_CONTEXT: DraftLine[][] = [
  [
    { type: 'context', content: '<script setup lang="ts">' },
    { type: 'del', content: "import { ref } from 'vue'" },
    { type: 'add', content: "import { computed, ref } from 'vue'" },
    { type: 'add', content: "import { usePaymentStore } from '@/stores/payment'" },
    { type: 'context', content: '' },
    { type: 'del', content: 'const total = ref(0)' },
    { type: 'add', content: 'const store = usePaymentStore()' },
    { type: 'add', content: 'const total = computed(() => store.cartTotal)' },
    { type: 'context', content: '</script>' },
  ],
  [
    { type: 'context', content: '<template>' },
    { type: 'del', content: '  <div class="summary">' },
    { type: 'add', content: '  <section class="summary" aria-label="Order summary">' },
    { type: 'context', content: '    <span>{{ total }}</span>' },
    { type: 'del', content: '  </div>' },
    { type: 'add', content: '  </section>' },
    { type: 'context', content: '</template>' },
  ],
]

const CSS_CONTEXT: DraftLine[][] = [
  [
    { type: 'context', content: ':root {' },
    { type: 'del', content: '  --accent: #5b8cff;' },
    { type: 'add', content: '  --accent: #4f7cff;' },
    { type: 'add', content: '  --accent-soft: color-mix(in srgb, var(--accent) 18%, transparent);' },
    { type: 'context', content: '  --surface: #14161c;' },
    { type: 'context', content: '}' },
  ],
  [
    { type: 'context', content: '.card {' },
    { type: 'del', content: '  padding: 12px;' },
    { type: 'add', content: '  padding: 14px 16px;' },
    { type: 'add', content: '  border: 1px solid var(--border-strong);' },
    { type: 'context', content: '  border-radius: 8px;' },
    { type: 'context', content: '}' },
  ],
]

const MD_CONTEXT: DraftLine[][] = [
  [
    { type: 'context', content: '# Payment flow' },
    { type: 'context', content: '' },
    { type: 'del', content: 'The checkout posts the card details to the API.' },
    { type: 'add', content: 'The checkout posts a payment intent to the API.' },
    { type: 'add', content: '' },
    { type: 'add', content: 'Retries use exponential backoff and stop after four attempts.' },
  ],
]

function contextForPath(path: string): DraftLine[][] {
  if (path.endsWith('.vue')) return VUE_CONTEXT
  if (path.endsWith('.css')) return CSS_CONTEXT
  if (path.endsWith('.md')) return MD_CONTEXT
  return TS_CONTEXT
}

function languageForPath(path: string): string {
  const ext = path.split('.').pop() ?? ''
  const languages: Record<string, string> = {
    ts: 'typescript',
    tsx: 'tsx',
    js: 'javascript',
    jsx: 'jsx',
    vue: 'vue',
    css: 'css',
    md: 'markdown',
    json: 'json',
    svg: 'xml',
    yml: 'yaml',
    yaml: 'yaml',
  }
  return languages[ext] ?? 'plaintext'
}

function toHunk(
  draft: DraftLine[],
  oldStart: number,
  newStart: number,
  status: FileStatus,
): { hunk: DiffHunk; nextOld: number; nextNew: number } {
  let oldLine = oldStart
  let newLine = newStart
  const lines: DiffLine[] = draft.map((line) => {
    const type = status === 'added' ? 'add' : status === 'deleted' ? 'del' : line.type
    const result: DiffLine = {
      type,
      content: line.content,
      oldLine: type === 'add' ? null : oldLine,
      newLine: type === 'del' ? null : newLine,
    }
    if (type !== 'add') oldLine += 1
    if (type !== 'del') newLine += 1
    return result
  })

  const oldLines = lines.filter((line) => line.oldLine !== null).length
  const newLines = lines.filter((line) => line.newLine !== null).length
  const hunkOldStart = oldLines === 0 ? 0 : oldStart
  const hunkNewStart = newLines === 0 ? 0 : newStart
  return {
    hunk: {
      header: `@@ -${hunkOldStart},${oldLines} +${hunkNewStart},${newLines} @@`,
      oldStart: hunkOldStart,
      oldLines,
      newStart: hunkNewStart,
      newLines,
      lines,
    },
    nextOld: oldLine,
    nextNew: newLine,
  }
}

/** New-side text implied by the hunks, so the whole-file views have content. */
function buildContent(hunks: DiffHunk[]): string {
  const byLine = new Map<number, string>()
  let max = 0
  for (const hunk of hunks) {
    for (const line of hunk.lines) {
      if (line.newLine == null) continue
      byLine.set(line.newLine, line.content)
      max = Math.max(max, line.newLine)
    }
  }
  if (max === 0) return ''
  const lines: string[] = []
  for (let n = 1; n <= max; n++) lines.push(byLine.get(n) ?? '')
  return `${lines.join('\n')}\n`
}

export function mockDiff(path: string, status: FileStatus = 'modified'): DiffResult {
  let oldStart = 1
  let newStart = 1
  const hunks = contextForPath(path).map((draft) => {
    const result = toHunk(draft, oldStart, newStart, status)
    oldStart = result.nextOld
    newStart = result.nextNew
    return result.hunk
  })
  const lines = hunks.flatMap((hunk) => hunk.lines)
  return {
    path,
    binary: false,
    tooLarge: false,
    language: languageForPath(path),
    hunks,
    additions: lines.filter((line) => line.type === 'add').length,
    deletions: lines.filter((line) => line.type === 'del').length,
    content: buildContent(hunks),
  }
}
