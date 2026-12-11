import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useSelectionStore } from './selection'

describe('selection.revealCommit', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('selects the commit and asks the graph to scroll to it', () => {
    const selection = useSelectionStore()

    selection.revealCommit('abc1234')

    expect(selection.selectedSha).toBe('abc1234')
    expect(selection.revealRequest).toEqual({ sha: 'abc1234', token: 1 })
  })

  it('bumps the token when the same commit is revealed again', () => {
    const selection = useSelectionStore()

    selection.revealCommit('abc1234')
    selection.revealCommit('abc1234')

    expect(selection.revealRequest).toEqual({ sha: 'abc1234', token: 2 })
  })
})
