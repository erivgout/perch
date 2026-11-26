import { describe, expect, it } from 'vitest'
import type { NativeWindowInfo } from '../contracts'
import { pauseReasons, type PauseInput } from './pause'

const displays = [
  { key: 'a', rect: { x: 0, y: 0, width: 1920, height: 1080 } },
  { key: 'b', rect: { x: 1920, y: 0, width: 1920, height: 1080 } }
]

function win(over: Partial<NativeWindowInfo>): NativeWindowInfo {
  return {
    hwnd: '1',
    title: '',
    className: '',
    pid: 100,
    rect: { x: 0, y: 0, width: 1920, height: 1080 },
    maximized: false,
    fullscreen: false,
    foreground: false,
    topmost: false,
    ...over
  }
}

function input(over: Partial<PauseInput>): PauseInput {
  return {
    userPaused: false,
    locked: false,
    onBattery: false,
    settings: { pauseOnFullscreen: true, pauseOnMaximized: true, pauseOnBattery: true },
    displays,
    windows: [],
    ownPid: 1,
    ...over
  }
}

describe('pauseReasons', () => {
  it('is null everywhere with nothing going on', () => {
    expect(pauseReasons(input({}))).toEqual({ a: null, b: null })
  })

  it('follows priority user > locked > fullscreen > maximized > battery', () => {
    const windows = [win({ fullscreen: true, maximized: true })]
    expect(pauseReasons(input({ userPaused: true, locked: true, windows, onBattery: true })).a).toBe('user')
    expect(pauseReasons(input({ locked: true, windows, onBattery: true })).a).toBe('locked')
    expect(pauseReasons(input({ windows, onBattery: true }))).toEqual({ a: 'fullscreen', b: 'battery' })
    expect(pauseReasons(input({ windows: [win({ maximized: true })] }))).toEqual({ a: 'maximized', b: null })
  })

  it('respects the settings switches', () => {
    const windows = [
      win({ fullscreen: true }),
      win({ maximized: true, rect: { x: 1920, y: 0, width: 1920, height: 1040 } })
    ]
    const settings = { pauseOnFullscreen: false, pauseOnMaximized: false, pauseOnBattery: false }
    expect(pauseReasons(input({ windows, settings, onBattery: true }))).toEqual({ a: null, b: null })
    expect(pauseReasons(input({ windows, settings: { ...settings, pauseOnMaximized: true } }))).toEqual({
      a: null,
      b: 'maximized'
    })
  })

  it('assigns windows by centre and ignores our own process', () => {
    const spanning = win({ fullscreen: true, rect: { x: 1000, y: 0, width: 1920, height: 1080 } })
    expect(pauseReasons(input({ windows: [spanning] }))).toEqual({ a: null, b: 'fullscreen' })
    expect(pauseReasons(input({ windows: [win({ fullscreen: true, pid: 1 })] }))).toEqual({ a: null, b: null })
  })
})
