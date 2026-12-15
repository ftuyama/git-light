import { describe, expect, it } from 'vitest'
import { buildConflictLayout, buildConflictDraft } from '@/lib/conflicts/model'
import { applyMockConflict, mockConflictResult } from './mockConflict'
import { generateAwesomeShop } from './generateAwesomeShop'

describe('mockConflict', () => {
  it('parses both conflicts with marker line ranges', () => {
    const result = mockConflictResult('a.ts')
    expect(result.hasMarkers).toBe(true)
    expect(result.blocks).toHaveLength(2)
    const lines = (result.worktree ?? '').split('\n')
    for (const block of result.blocks) {
      expect(lines[block.startLine - 1]).toMatch(/^<<<<<<< /)
      expect(lines[block.endLine - 1]).toMatch(/^>>>>>>> /)
    }
  })

  it('builds a valid resolution layout and draft', () => {
    const result = mockConflictResult('a.ts')
    const layout = buildConflictLayout(result)
    const draft = buildConflictDraft(result, layout)
    expect(layout.regions).toHaveLength(2)
    expect(draft.blocks).toHaveLength(2)
  })

  it('turns the generated repository into a merging snapshot', () => {
    const data = applyMockConflict(generateAwesomeShop(20))
    expect(data.repository.state?.merging).toBe(true)
    expect(data.repository.state?.operationSource).toBe('feature/checkout')
    expect(data.workingTree[0].status).toBe('conflicted')
  })
})
