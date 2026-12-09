import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useRepositoryStore } from '@/stores/repository'
import { useProcessingLock } from './useProcessingLock'

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('useProcessingLock', () => {
  it('is unlocked when no action is running', () => {
    const { processing, lock } = useProcessingLock()

    expect(processing.value).toBe(false)
    expect(lock.value).toEqual({ inert: undefined, 'aria-busy': undefined, class: undefined })
  })

  it('dims and disables the bound subtree while an action runs', () => {
    const repo = useRepositoryStore()
    const { processing, lock } = useProcessingLock()

    repo.busyAction = 'stash'

    expect(processing.value).toBe(true)
    expect(lock.value).toEqual({ inert: true, 'aria-busy': true, class: 'processing-lock' })
  })
})
