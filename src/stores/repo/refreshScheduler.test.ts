import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scheduleSnapshotRefresh, suppressWatcherRefresh } from './refreshScheduler'

describe('refreshScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    suppressWatcherRefresh(0)
  })

  afterEach(() => {
    vi.runOnlyPendingTimers()
    vi.useRealTimers()
  })

  it('suppresses every watcher scope for the quiet window after an action', () => {
    const refresh = vi.fn(async () => {})
    suppressWatcherRefresh(1_000)

    scheduleSnapshotRefresh(refresh, ['commits', 'branches', 'status'])
    vi.advanceTimersByTime(200)
    expect(refresh).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1_000)
    scheduleSnapshotRefresh(refresh, ['commits', 'branches', 'status'])
    vi.advanceTimersByTime(200)
    expect(refresh).toHaveBeenCalledWith(['commits', 'branches', 'status'])
  })

  it('merges scopes while debouncing', () => {
    const refresh = vi.fn(async () => {})
    scheduleSnapshotRefresh(refresh, ['status'])
    scheduleSnapshotRefresh(refresh, ['commits'])
    vi.advanceTimersByTime(200)
    expect(refresh).toHaveBeenCalledWith(['status', 'commits'])
  })
})
