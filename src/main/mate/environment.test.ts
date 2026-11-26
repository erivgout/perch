import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import type { MateWindow, Rect } from '@shared/types'
import { buildEnvironment, isActive, overlayBounds, pickDisplay, type DisplayLike } from './environment'

const left: DisplayLike = {
  id: 1,
  bounds: { x: -1920, y: 0, width: 1920, height: 1080 },
  workArea: { x: -1920, y: 0, width: 1920, height: 1032 }
}
const primary: DisplayLike = {
  id: 2,
  bounds: { x: 0, y: 0, width: 2560, height: 1440 },
  workArea: { x: 0, y: 0, width: 2560, height: 1392 }
}

const win = (id: string, rect: Rect, extra: Partial<MateWindow> = {}): MateWindow => ({
  id,
  rect,
  maximized: false,
  fullscreen: false,
  foreground: false,
  ...extra
})

describe('pickDisplay', () => {
  it('picks the display whose id matches the key', () => {
    expect(pickDisplay([left, primary], '1', primary)).toBe(left)
  })
  it('falls back to the primary display for null or unknown keys', () => {
    expect(pickDisplay([left, primary], null, primary)).toBe(primary)
    expect(pickDisplay([left, primary], '99', primary)).toBe(primary)
  })
})

describe('overlayBounds', () => {
  it('covers the display but stays one pixel short of fullscreen', () => {
    expect(overlayBounds(left.bounds)).toEqual({ x: -1920, y: 0, width: 1920, height: 1079 })
  })
})

describe('buildEnvironment', () => {
  it('keeps intersecting windows in order, translated to overlay-local coordinates', () => {
    const env = buildEnvironment(
      left,
      [
        win('a', { x: -1000, y: 100, width: 400, height: 300 }, { foreground: true }),
        win('b', { x: 100, y: 100, width: 400, height: 300 }), // on the other display
        win('c', { x: -100, y: 50, width: 300, height: 200 }, { maximized: true }), // straddles both
        win('d', { x: 0, y: 0, width: 10, height: 10 }) // touches the edge only
      ],
      { x: -1900, y: 1050 }
    )
    expect(env).toEqual({
      size: { width: 1920, height: 1079 },
      workArea: { x: 0, y: 0, width: 1920, height: 1032 },
      windows: [
        win('a', { x: 920, y: 100, width: 400, height: 300 }, { foreground: true }),
        win('c', { x: 1820, y: 50, width: 300, height: 200 }, { maximized: true })
      ],
      cursor: { x: 20, y: 1050 }
    })
  })

  it('reports the cursor even when it is on another display', () => {
    expect(buildEnvironment(left, [], { x: 500, y: 10 }).cursor).toEqual({ x: 2420, y: 10 })
  })
})

describe('isActive', () => {
  const mate = DEFAULT_SETTINGS.mate
  const fullscreenOnPrimary = win('f', primary.bounds, { fullscreen: true })

  it('hides while a fullscreen window is on the mate display', () => {
    expect(isActive(mate, primary, [fullscreenOnPrimary])).toBe(false)
  })
  it('ignores fullscreen windows on other displays', () => {
    expect(isActive(mate, left, [fullscreenOnPrimary])).toBe(true)
  })
  it('shows again once another window is in front of the fullscreen one', () => {
    expect(isActive(mate, primary, [win('n', { x: 100, y: 100, width: 800, height: 600 }), fullscreenOnPrimary])).toBe(true)
  })
  it('stays hidden when a window on the next display spills a few pixels over', () => {
    const spill = win('s', { x: -1920, y: 0, width: 1924, height: 1032 }, { foreground: true })
    expect(isActive(mate, primary, [spill, fullscreenOnPrimary])).toBe(false)
  })
  it('ignores non-fullscreen windows', () => {
    expect(isActive(mate, primary, [win('m', primary.workArea, { maximized: true })])).toBe(true)
  })
  it('stays active when hideOnFullscreen is off', () => {
    expect(isActive({ ...mate, hideOnFullscreen: false }, primary, [fullscreenOnPrimary])).toBe(true)
  })
})
