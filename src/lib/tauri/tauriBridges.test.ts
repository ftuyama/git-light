import { describe, expect, it, vi } from 'vitest'
import { createTerminalPerfSink } from './perfBridge'
import { loadBranchFavorites, saveBranchFavorites } from './favorites'
import type { InvokeFn } from './invoke'

function invokerFor(map: Record<string, unknown>): InvokeFn {
  return vi.fn(async (cmd: string) => {
    if (!(cmd in map)) throw new Error(`unexpected command ${cmd}`)
    return map[cmd]
  })
}

describe('perf terminal bridge', () => {
  it('forwards a sample to the Rust logger', async () => {
    const invoker = vi.fn(async () => undefined)
    const sink = createTerminalPerfSink(invoker)

    sink({ label: 'switch: click→painted', ms: 1234.56, at: Date.now() })

    expect(invoker).toHaveBeenCalledWith('git_perf_log', {
      label: 'switch: click→painted',
      ms: 1234.56,
    })
  })

  it('never rejects when the backend call fails', async () => {
    const invoker = vi.fn(async () => {
      throw new Error('not a tauri context')
    })
    const sink = createTerminalPerfSink(invoker)

    expect(() => sink({ label: 'switch: x', ms: 1, at: Date.now() })).not.toThrow()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(invoker).toHaveBeenCalled()
  })
})

describe('tauri favorites bridge', () => {
  it('loads favorites for a repo', async () => {
    const invoker = invokerFor({ git_get_favorites: ['main'] })
    await expect(loadBranchFavorites('/repo', invoker)).resolves.toEqual(['main'])
    expect(invoker).toHaveBeenCalledWith('git_get_favorites', { request: { repoPath: '/repo' } })
  })

  it('saves favorites for a repo', async () => {
    const invoker = invokerFor({ git_set_favorites: ['main', 'feat'] })
    await expect(saveBranchFavorites('/repo', ['main', 'feat'], invoker)).resolves.toEqual([
      'main',
      'feat',
    ])
    expect(invoker).toHaveBeenCalledWith('git_set_favorites', {
      request: { repoPath: '/repo', names: ['main', 'feat'] },
    })
  })
})
