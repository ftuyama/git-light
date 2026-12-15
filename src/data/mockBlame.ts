import type { BlameResult, FileHistoryEntry, WireBlameLine } from '@shared/git/models'
import { guessLanguage } from '@shared/diff/guessLanguage'
import type { Author } from '@/types/git'

const DAY_MS = 24 * 60 * 60 * 1000

interface MockCommit {
  sha: string
  subject: string
  authorIndex: number
  ageDays: number
}

const COMMITS = {
  client: {
    sha: '7c1e9a4f1b2c3d4e5f60718293a4b5c6d7e8f901',
    subject: 'Add payment authorization client',
    authorIndex: 0,
    ageDays: 52,
  },
  types: {
    sha: '3b84d61a2f4e5c7d8b90a1c2d3e4f5061728394a',
    subject: 'Type payment intent and receipt models',
    authorIndex: 1,
    ageDays: 24,
  },
  retry: {
    sha: 'c59f2e0b6a1d4c8e9f0a1b2c3d4e5f60718293a4',
    subject: 'Retry authorization with a request timeout',
    authorIndex: 2,
    ageDays: 6,
  },
  logging: {
    sha: '2d71b9f4e8a6c2d0b1e3f5a7c9d0e2f4a6b8c0d2',
    subject: 'Log authorization failures before throwing',
    authorIndex: 3,
    ageDays: 2,
  },
  receipt: {
    sha: 'e4a6c83f0d2b4a6c8e0f1a3b5c7d9e1f3a5b7c9d',
    subject: 'Return the payment receipt from authorize',
    authorIndex: 0,
    ageDays: 12,
  },
  refund: {
    sha: 'f02d7b5c8e1a3f5d7b9c0e2a4f6d8b0c2e4a6f8b',
    subject: 'Add refundPayment helper',
    authorIndex: 1,
    ageDays: 9,
  },
} satisfies Record<string, MockCommit>

type MockCommitKey = keyof typeof COMMITS

const BLOCKS: Array<{ commit: MockCommitKey; lines: string[] }> = [
  {
    commit: 'client',
    lines: [
      "import { createHmac } from 'node:crypto'",
      "import { request } from '../lib/http'",
      "import { logger } from '../lib/logger'",
      "import { PaymentError } from './errors'",
      '',
      'const MAX_ATTEMPTS = 4',
      'const TIMEOUT_MS = 15_000',
    ],
  },
  {
    commit: 'types',
    lines: [
      '',
      'export interface PaymentIntent {',
      '  amount: number',
      '  currency: string',
      '  customerId: string',
      '  cardToken: string',
      '}',
      '',
      'export interface PaymentReceipt {',
      '  id: string',
      "  status: 'authorized' | 'declined'",
      '  authorizedAt: string',
      '}',
    ],
  },
  {
    commit: 'retry',
    lines: [
      '',
      'export async function authorizePayment(',
      '  intent: PaymentIntent,',
      '): Promise<PaymentReceipt> {',
      '  const response = await request(',
      "    '/v1/payments/authorize',",
      '    {',
      '      body: intent,',
      '      timeout: TIMEOUT_MS,',
      '      attempts: MAX_ATTEMPTS,',
      '    },',
      '  )',
    ],
  },
  {
    commit: 'logging',
    lines: [
      '',
      '  if (!response.ok) {',
      "    logger.error('authorize failed', { status: response.status })",
      '    throw new PaymentError(response.status, response.message)',
      '  }',
    ],
  },
  {
    commit: 'receipt',
    lines: ['', '  return response.data', '}'],
  },
  {
    commit: 'refund',
    lines: [
      '',
      'export function refundPayment(id: string, amount: number) {',
      '  return request(',
      '    `/v1/payments/${id}/refund`,',
      "    { method: 'POST', body: { amount } },",
      '  )',
      '}',
    ],
  },
]

export interface MockBlameData {
  blame: BlameResult
  history: FileHistoryEntry[]
}

export function buildMockBlame(
  path: string,
  authors: Author[],
  now = Date.now(),
): MockBlameData {
  const used: MockCommit[] = []
  const lines: WireBlameLine[] = []
  let lineNumber = 1

  for (const block of BLOCKS) {
    const commit = COMMITS[block.commit]
    const author = authors[commit.authorIndex % authors.length] ?? authors[0]
    const authorTime = Math.floor((now - commit.ageDays * DAY_MS) / 1000)
    if (!used.includes(commit)) used.push(commit)
    for (const content of block.lines) {
      lines.push({
        lineNumber,
        commitSha: commit.sha,
        shortSha: commit.sha.slice(0, 7),
        author: author?.name ?? 'Unknown',
        authorEmail: author?.email ?? '',
        authorTime,
        summary: commit.subject,
        content,
      })
      lineNumber += 1
    }
  }

  const history: FileHistoryEntry[] = [...used]
    .sort((a, b) => a.ageDays - b.ageDays)
    .map((commit) => {
      const author = authors[commit.authorIndex % authors.length] ?? authors[0]
      return {
        sha: commit.sha,
        shortSha: commit.sha.slice(0, 7),
        subject: commit.subject,
        author: author?.name ?? 'Unknown',
        date: new Date(now - commit.ageDays * DAY_MS).toISOString(),
      }
    })

  return {
    blame: {
      path,
      language: guessLanguage(path),
      lines,
    },
    history,
  }
}
