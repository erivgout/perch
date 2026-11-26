import { describe, expect, it } from 'vitest'
import { clampToPiece, deriveWorld, FLOOR, nearestPoint, pieceAt } from './surfaces'
import { env, win } from './testkit'

const pieces = (e: ReturnType<typeof env>, perch = true) =>
  deriveWorld(e, 40, 40, perch).surfaces.map((s) => [s.id, s.left, s.right, s.y])

describe('deriveWorld', () => {
  it('has a floor along the bottom of the work area', () => {
    const w = deriveWorld(env(), 40, 40, true)
    expect(pieces(env())).toEqual([[FLOOR, 0, 1000, 760]])
    expect([w.minX, w.maxX, w.minY, w.maxY]).toEqual([20, 980, 0, 760])
  })

  it('takes the visible top edge of each window', () => {
    expect(pieces(env([win('a', { x: 100, y: 300, width: 400, height: 200 })]))).toEqual([
      [FLOOR, 0, 1000, 760],
      ['a', 100, 500, 300]
    ])
  })

  it('cuts the part of an edge covered by a window in front', () => {
    const e = env([win('front', { x: 400, y: 200, width: 300, height: 300 }), win('back', { x: 100, y: 300, width: 400, height: 200 })])
    expect(pieces(e).slice(1)).toEqual([
      ['front', 400, 700, 200],
      ['back', 100, 400, 300]
    ])
  })

  it('drops an edge that is fully covered', () => {
    const e = env([win('front', { x: 50, y: 100, width: 600, height: 500 }), win('back', { x: 100, y: 300, width: 400, height: 200 })])
    expect(pieces(e).map((p) => p[0])).toEqual([FLOOR, 'front'])
  })

  it('splits an edge into two pieces around a window in front', () => {
    const e = env([win('front', { x: 250, y: 250, width: 100, height: 100 }), win('back', { x: 100, y: 300, width: 400, height: 200 })])
    expect(pieces(e).slice(2)).toEqual([
      ['back', 100, 250, 300],
      ['back', 350, 500, 300]
    ])
  })

  it('ignores windows in front that do not reach the edge height', () => {
    const e = env([win('front', { x: 100, y: 100, width: 400, height: 200 }), win('back', { x: 100, y: 300, width: 400, height: 200 })])
    expect(pieces(e).slice(2)).toEqual([['back', 100, 500, 300]])
  })

  it('excludes maximized and fullscreen windows, and edges with no room above or below the floor', () => {
    const e = env([
      win('max', { x: 0, y: 200, width: 500, height: 500 }, { maximized: true }),
      win('full', { x: 500, y: 200, width: 500, height: 500 }, { fullscreen: true }),
      win('tooHigh', { x: 0, y: 30, width: 500, height: 100 }),
      win('belowFloor', { x: 0, y: 760, width: 500, height: 100 })
    ])
    expect(pieces(e).map((p) => p[0])).toEqual([FLOOR])
  })

  it('still lets maximized windows hide what is behind them', () => {
    const e = env([win('max', { x: 0, y: 0, width: 1000, height: 760 }, { maximized: true }), win('back', { x: 100, y: 300, width: 400, height: 200 })])
    expect(pieces(e).map((p) => p[0])).toEqual([FLOOR])
  })

  it('only has the floor with perchOnWindows off', () => {
    expect(pieces(env([win('a', { x: 100, y: 300, width: 400, height: 200 })]), false)).toEqual([[FLOOR, 0, 1000, 760]])
  })

  it('drops pieces narrower than the body', () => {
    const e = env([
      win('front', { x: 130, y: 250, width: 340, height: 100 }),
      win('back', { x: 100, y: 300, width: 400, height: 200 }),
      win('thin', { x: 600, y: 300, width: 39, height: 200 })
    ])
    // back is left with 30 px on either side of front; thin is 39 px wide; the body is 40.
    expect(pieces(e).map((p) => p[0])).toEqual([FLOOR, 'front'])
  })

  it('clips edges to the work area span', () => {
    expect(pieces(env([win('a', { x: -100, y: 300, width: 300, height: 200 })]))[1]).toEqual(['a', 0, 200, 300])
  })

  it('survives degenerate input', () => {
    const bad = {
      size: { width: -10, height: Number.NaN },
      workArea: { x: Number.NaN, y: 0, width: -5, height: Infinity },
      windows: [win('a', { x: Number.NaN, y: 10, width: 0, height: -1 })],
      cursor: { x: 0, y: 0 }
    }
    const w = deriveWorld(bad, 40, 40, true)
    expect(w.surfaces).toEqual([{ id: FLOOR, y: 0, left: 0, right: 0 }])
    expect([w.minX, w.maxX, w.minY, w.maxY]).toEqual([0, 0, 0, 0])
  })

  it('falls back to the overlay when the work area is empty', () => {
    const e = { ...env(), workArea: { x: 0, y: 0, width: 0, height: 0 } }
    expect(pieces(e)).toEqual([[FLOOR, 0, 1000, 800]])
  })
})

describe('surface queries', () => {
  const s = { id: 'a', y: 300, left: 100, right: 500 }
  it('finds the piece under the feet', () => {
    expect(pieceAt([s], 'a', 100)).toBe(s)
    expect(pieceAt([s], 'a', 501)).toBeNull()
    expect(pieceAt([s], 'b', 200)).toBeNull()
  })
  it('keeps the body on the piece', () => {
    expect(clampToPiece(s, 0, 40)).toBe(120)
    expect(clampToPiece(s, 900, 40)).toBe(480)
    expect(clampToPiece(s, 250, 40)).toBe(250)
  })
  it('finds the nearest standing point', () => {
    const floor = { id: FLOOR, y: 760, left: 0, right: 1000 }
    expect(nearestPoint([floor, s], { x: 700, y: 310 }, 40)).toEqual({ surface: s, x: 480 })
    expect(nearestPoint([floor, s], { x: 700, y: 700 }, 40)).toEqual({ surface: floor, x: 700 })
  })
})
