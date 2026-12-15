import type { ConflictBlock, ConflictResult } from '@shared/git/models'
import type { RepositoryData, WorkingTreeFile } from '@/types/git'

export const MOCK_CONFLICT_PATH = 'src/features/payment/checkout.ts'

const OURS = `import { request } from '../lib/http'
import { logger } from '../lib/logger'

const MAX_ATTEMPTS = 4
const TIMEOUT_MS = 15_000

export async function calculateTotal(items: CartItem[]): Promise<number> {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const discount = await loadDiscount(options.customerId)
  const total = subtotal - discount
  return Math.max(0, Math.round(total * 100) / 100)
}

export async function submitCheckout(cartId: string, total: number) {
  const response = await request(\`/v1/carts/\${cartId}/checkout\`, {
    method: 'POST',
    body: { total },
    timeout: TIMEOUT_MS,
    attempts: MAX_ATTEMPTS,
  })
  if (!response.ok) {
    logger.error('checkout failed', { status: response.status })
    throw new CheckoutError(response.status, response.message)
  }
  return response.data
}`

const THEIRS = `import { request } from '../lib/http'
import { logger } from '../lib/logger'

const MAX_ATTEMPTS = 3
const TIMEOUT_MS = 30_000
const RETRY_BACKOFF_MS = 250

export async function calculateTotal(items: CartItem[]): Promise<number> {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const coupon = await loadCoupon(options.customerId)
  const discount = await loadDiscount(options.customerId)
  const total = subtotal - coupon - discount
  return Math.max(0, Math.round(total * 100) / 100)
}

export async function submitCheckout(cartId: string, total: number) {
  const response = await request(\`/v1/carts/\${cartId}/checkout\`, {
    method: 'POST',
    body: { total },
    timeout: TIMEOUT_MS,
    attempts: MAX_ATTEMPTS,
    backoffMs: RETRY_BACKOFF_MS,
  })
  if (!response.ok) {
    logger.error('checkout failed', { status: response.status })
    throw new CheckoutError(response.status, response.message)
  }
  return response.data
}`

const WORKTREE = `import { request } from '../lib/http'
import { logger } from '../lib/logger'

<<<<<<< HEAD
const MAX_ATTEMPTS = 4
const TIMEOUT_MS = 15_000
=======
const MAX_ATTEMPTS = 3
const TIMEOUT_MS = 30_000
const RETRY_BACKOFF_MS = 250
>>>>>>> feature/checkout

export async function calculateTotal(items: CartItem[]): Promise<number> {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
<<<<<<< HEAD
  const discount = await loadDiscount(options.customerId)
  const total = subtotal - discount
  return Math.max(0, Math.round(total * 100) / 100)
=======
  const coupon = await loadCoupon(options.customerId)
  const discount = await loadDiscount(options.customerId)
  const total = subtotal - coupon - discount
  return Math.max(0, Math.round(total * 100) / 100)
>>>>>>> feature/checkout
}

export async function submitCheckout(cartId: string, total: number) {
  const response = await request(\`/v1/carts/\${cartId}/checkout\`, {
    method: 'POST',
    body: { total },
    timeout: TIMEOUT_MS,
    attempts: MAX_ATTEMPTS,
    backoffMs: RETRY_BACKOFF_MS,
  })
  if (!response.ok) {
    logger.error('checkout failed', { status: response.status })
    throw new CheckoutError(response.status, response.message)
  }
  return response.data
}`

/** Mirrors the Rust conflict parser for the static mock payload. */
export function parseMockConflictBlocks(content: string): ConflictBlock[] {
  const lines = content.split('\n')
  const blocks: ConflictBlock[] = []
  let i = 0
  while (i < lines.length) {
    const start = lines[i].match(/^<<<<<<< (.+)$/)
    if (!start) {
      i += 1
      continue
    }
    const oursLabel = start[1].trim()
    const startLine = i + 1
    i += 1
    const oursLines: string[] = []
    while (i < lines.length && !lines[i].startsWith('=======')) {
      oursLines.push(lines[i])
      i += 1
    }
    if (i >= lines.length) break
    i += 1
    const theirsLines: string[] = []
    while (i < lines.length && !lines[i].startsWith('>>>>>>> ')) {
      theirsLines.push(lines[i])
      i += 1
    }
    const endLabel = lines[i]?.slice('>>>>>>> '.length).trim()
    if (!endLabel) break
    blocks.push({
      index: blocks.length,
      oursLabel,
      theirsLabel: endLabel,
      ours: oursLines.join('\n'),
      theirs: theirsLines.join('\n'),
      startLine,
      endLine: i + 1,
    })
    i += 1
  }
  return blocks
}

export function mockConflictResult(path: string): ConflictResult {
  return {
    path,
    binary: false,
    hasMarkers: true,
    blocks: parseMockConflictBlocks(WORKTREE),
    versions: { base: null, ours: OURS, theirs: THEIRS },
    oursCommit: '9c41f2a',
    theirsCommit: '6b28e73',
    worktree: WORKTREE,
  }
}

export function mockConflictFile(): WorkingTreeFile {
  return {
    id: `file:conflict:${MOCK_CONFLICT_PATH}`,
    path: MOCK_CONFLICT_PATH,
    fileName: 'checkout.ts',
    directory: 'src/features/payment',
    status: 'conflicted',
    staged: false,
    additions: 5,
    deletions: 3,
  }
}

/** Switches the generated AwesomeShop snapshot into an in-progress conflicted merge. */
export function applyMockConflict(data: RepositoryData): RepositoryData {
  return {
    ...data,
    repository: {
      ...data.repository,
      state: {
        detachedHead: false,
        merging: true,
        rebasing: false,
        cherryPicking: false,
        reverting: false,
        bisecting: false,
        operationLabel: 'MERGING',
        operationSource: 'feature/checkout',
      },
    },
    workingTree: [
      mockConflictFile(),
      ...data.workingTree.filter((file) => file.path !== MOCK_CONFLICT_PATH),
    ],
  }
}
