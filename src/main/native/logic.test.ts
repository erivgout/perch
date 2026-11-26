import { describe, expect, it } from 'vitest'
import type { NativeWindowInfo } from '../contracts'
import {
  WS_EX_LAYERED,
  WS_EX_TRANSPARENT,
  compensateFrame,
  covers,
  fromLtrb,
  isUserWindow,
  logicalButtons,
  sameWindows,
  toClient
} from './logic'

const rect = { x: 10, y: 20, width: 300, height: 200 }

describe('isUserWindow', () => {
  const base = { className: 'Notepad', exStyle: 0, rect, layeredAlpha: null }

  it('accepts an ordinary window', () => {
    expect(isUserWindow(base)).toBe(true)
  })

  it('rejects empty rects', () => {
    expect(isUserWindow({ ...base, rect: { ...rect, width: 0 } })).toBe(false)
    expect(isUserWindow({ ...base, rect: { ...rect, height: -5 } })).toBe(false)
  })

  it('rejects shell windows', () => {
    for (const className of ['Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd']) {
      expect(isUserWindow({ ...base, className })).toBe(false)
    }
  })

  it('rejects click-through and fully transparent layered windows, keeps opaque layered ones', () => {
    expect(isUserWindow({ ...base, exStyle: WS_EX_LAYERED | WS_EX_TRANSPARENT })).toBe(false)
    expect(isUserWindow({ ...base, exStyle: WS_EX_LAYERED, layeredAlpha: 0 })).toBe(false)
    expect(isUserWindow({ ...base, exStyle: WS_EX_LAYERED, layeredAlpha: 255 })).toBe(true)
    expect(isUserWindow({ ...base, exStyle: WS_EX_LAYERED })).toBe(true)
  })
})

describe('geometry', () => {
  it('converts LTRB to a rect', () => {
    expect(fromLtrb(-1920, 0, 0, 1080)).toEqual({ x: -1920, y: 0, width: 1920, height: 1080 })
  })

  it('detects a rect covering an area, including overhang', () => {
    const monitor = { x: -1920, y: 0, width: 1920, height: 1080 }
    expect(covers(monitor, monitor)).toBe(true)
    expect(covers({ x: -1928, y: -8, width: 1936, height: 1096 }, monitor)).toBe(true)
    expect(covers({ ...monitor, height: 1032 }, monitor)).toBe(false)
  })

  it('maps screen rects into a parent whose origin is negative', () => {
    expect(toClient({ x: -1720, y: 150, width: 800, height: 500 }, { x: -1920, y: 0 })).toEqual({
      x: 200,
      y: 150,
      width: 800,
      height: 500
    })
  })

  it('grows the window by the frame insets so the client area hits the target', () => {
    const target = { x: 200, y: 150, width: 800, height: 500 }
    expect(compensateFrame(target, { x: 207, y: 150, width: 786, height: 493 })).toEqual({
      x: 193,
      y: 150,
      width: 814,
      height: 507
    })
    expect(compensateFrame(target, { ...target })).toBe(target)
  })
})

describe('logicalButtons', () => {
  it('passes through when not swapped', () => {
    expect(logicalButtons(1 | 4, false)).toBe(5)
  })

  it('swaps left and right, keeps middle', () => {
    expect(logicalButtons(1, true)).toBe(2)
    expect(logicalButtons(2, true)).toBe(1)
    expect(logicalButtons(1 | 2 | 4, true)).toBe(7)
    expect(logicalButtons(4, true)).toBe(4)
  })
})

describe('sameWindows', () => {
  const w: NativeWindowInfo = {
    hwnd: '123',
    title: 'a',
    className: 'c',
    pid: 1,
    rect,
    maximized: false,
    fullscreen: false,
    foreground: true,
    topmost: false
  }

  it('compares by value', () => {
    expect(sameWindows([w], [{ ...w, rect: { ...rect } }])).toBe(true)
    expect(sameWindows([w], [])).toBe(false)
    expect(sameWindows([w], [{ ...w, foreground: false }])).toBe(false)
    expect(sameWindows([w], [{ ...w, rect: { ...rect, x: 11 } }])).toBe(false)
  })
})
