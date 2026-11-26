import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { throttle } from './throttle'

describe('throttle', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('calls immediately when idle, then once per window with the latest arguments', () => {
    const fn = vi.fn()
    const t = throttle(fn, 100)
    t(1)
    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenLastCalledWith(1)
    t(2)
    t(3)
    expect(fn).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(100)
    expect(fn).toHaveBeenCalledTimes(2)
    expect(fn).toHaveBeenLastCalledWith(3)
    vi.advanceTimersByTime(500)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('spaces a continuous stream out to the window', () => {
    const fn = vi.fn()
    const t = throttle(fn, 100)
    for (let i = 0; i < 50; i++) {
      t(i)
      vi.advanceTimersByTime(10)
    }
    vi.advanceTimersByTime(100)
    expect(fn.mock.calls.length).toBeGreaterThanOrEqual(5)
    expect(fn.mock.calls.length).toBeLessThanOrEqual(7)
    expect(fn).toHaveBeenLastCalledWith(49)
  })

  it('flush delivers the pending call at once and only once', () => {
    const fn = vi.fn()
    const t = throttle(fn, 100)
    t('a')
    t('b')
    t.flush()
    expect(fn).toHaveBeenCalledTimes(2)
    expect(fn).toHaveBeenLastCalledWith('b')
    vi.advanceTimersByTime(200)
    t.flush()
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
