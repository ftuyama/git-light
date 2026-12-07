import { describe, expect, it } from 'vitest'
import { changeBlockStarts } from './changeBlockStarts'

describe('changeBlockStarts', () => {
  it('returns nothing when no row changed', () => {
    expect(changeBlockStarts([false, false])).toEqual([])
    expect(changeBlockStarts([])).toEqual([])
  })

  it('collapses adjacent changed rows into one block', () => {
    expect(changeBlockStarts([false, true, true, false, true])).toEqual([1, 4])
  })

  it('treats changes at the edges as blocks', () => {
    expect(changeBlockStarts([true, false, true])).toEqual([0, 2])
  })
})
