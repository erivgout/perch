import { describe, expect, it } from 'vitest'
import {
  type CanvasLayout,
  MAX_PIXEL_RATIO,
  STAND_HEIGHT_PX,
  hitCapsules,
  layoutCanvas,
  metresPerPx,
  pixelRatio,
  segmentDistanceSq
} from './layout'

const fresh = (): CanvasLayout => ({ left: 0, top: 0, width: 0, height: 0, pixelWidth: 0, pixelHeight: 0 })

describe('layoutCanvas', () => {
  it('contains the standing character with room above and below the feet', () => {
    const l = layoutCanvas(500, 400, 1, 1, fresh())
    expect(l.left).toBeLessThan(500 - STAND_HEIGHT_PX / 2)
    expect(l.left + l.width).toBeGreaterThan(500 + STAND_HEIGHT_PX / 2)
    expect(l.top).toBeLessThan(400 - STAND_HEIGHT_PX * 1.2)
    expect(l.top + l.height).toBeGreaterThan(400 + STAND_HEIGHT_PX * 0.4)
  })

  it('snaps the origin to whole device pixels and keeps the backing store integral', () => {
    const dpr = 1.5
    const l = layoutCanvas(123.37, 456.81, 1.3, dpr, fresh())
    expect(Number.isInteger(l.left * dpr)).toBe(true)
    expect(Number.isInteger(l.top * dpr)).toBe(true)
    expect(Number.isInteger(l.pixelWidth)).toBe(true)
    expect(l.width * dpr).toBeCloseTo(l.pixelWidth)
  })

  it('scales with the user scale', () => {
    const a = layoutCanvas(0, 0, 1, 1, fresh())
    const b = layoutCanvas(0, 0, 2, 1, fresh())
    expect(b.pixelWidth).toBeCloseTo(a.pixelWidth * 2, -1)
    expect(b.pixelHeight).toBeCloseTo(a.pixelHeight * 2, -1)
  })
})

describe('pixelRatio', () => {
  it('caps and floors the device pixel ratio', () => {
    expect(pixelRatio(3)).toBe(MAX_PIXEL_RATIO)
    expect(pixelRatio(0)).toBe(1)
    expect(pixelRatio(1.25)).toBe(1.25)
  })
})

describe('metresPerPx', () => {
  it('maps the model height to the standing height in px', () => {
    expect(metresPerPx(1.6, 1) * STAND_HEIGHT_PX).toBeCloseTo(1.6)
    expect(metresPerPx(1.6, 0.5) * STAND_HEIGHT_PX * 0.5).toBeCloseTo(1.6)
  })
})

describe('hit capsules', () => {
  it('measures distance to a segment, clamped to its ends', () => {
    expect(segmentDistanceSq(5, 3, 0, 0, 10, 0)).toBeCloseTo(9)
    expect(segmentDistanceSq(-4, 3, 0, 0, 10, 0)).toBeCloseTo(25)
    expect(segmentDistanceSq(1, 1, 2, 2, 2, 2)).toBeCloseTo(2)
  })

  it('hits inside any capsule and misses outside all', () => {
    const caps = new Float32Array([0, 0, 0, 100, 10, 50, 50, 50, 50, 5])
    expect(hitCapsules(caps, 2, 8, 60)).toBe(true)
    expect(hitCapsules(caps, 2, 53, 52)).toBe(true)
    expect(hitCapsules(caps, 2, 30, 50)).toBe(false)
    expect(hitCapsules(caps, 1, 53, 52)).toBe(false)
  })
})
