import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NativeApi, NativeWindowInfo } from '../contracts'
import { createDesktopWatcher } from './index'

const win = (x: number): NativeWindowInfo => ({
  hwnd: '1',
  title: 't',
  className: 'c',
  pid: 1,
  rect: { x, y: 0, width: 10, height: 10 },
  maximized: false,
  fullscreen: false,
  foreground: false,
  topmost: false
})

function fakeNative(snapshots: NativeWindowInfo[][]) {
  let i = 0
  const listWindows = vi.fn(() => snapshots[Math.min(i++, snapshots.length - 1)])
  return { native: { listWindows } as unknown as NativeApi, listWindows }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('createDesktopWatcher', () => {
  it('polls only while subscribed and notifies only on change', () => {
    vi.useFakeTimers()
    const { native, listWindows } = fakeNative([[win(0)], [win(0)], [win(5)], [win(5)]])
    const watcher = createDesktopWatcher(native, 100)

    vi.advanceTimersByTime(1000)
    expect(listWindows).not.toHaveBeenCalled()

    const cb = vi.fn()
    const unsubscribe = watcher.subscribe(cb)
    expect(cb).toHaveBeenCalledTimes(1)
    expect(watcher.getWindows()).toEqual([win(0)])

    vi.advanceTimersByTime(100)
    expect(cb).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(100)
    expect(cb).toHaveBeenCalledTimes(2)
    expect(cb).toHaveBeenLastCalledWith([win(5)])
    vi.advanceTimersByTime(100)
    expect(cb).toHaveBeenCalledTimes(2)

    unsubscribe()
    const calls = listWindows.mock.calls.length
    vi.advanceTimersByTime(1000)
    expect(listWindows).toHaveBeenCalledTimes(calls)
  })

  it('keeps polling until the last subscriber leaves', () => {
    vi.useFakeTimers()
    const { native, listWindows } = fakeNative([[]])
    const watcher = createDesktopWatcher(native, 100)
    const a = watcher.subscribe(() => {})
    const b = watcher.subscribe(() => {})
    a()
    vi.advanceTimersByTime(300)
    expect(listWindows).toHaveBeenCalledTimes(4)
    b()
    vi.advanceTimersByTime(300)
    expect(listWindows).toHaveBeenCalledTimes(4)
  })
})
