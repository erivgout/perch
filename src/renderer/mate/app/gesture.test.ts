import { describe, expect, it } from 'vitest'
import { DRAG_SLOP, HOLD_MS, createGesture } from './gesture'

describe('gesture', () => {
  it('a quick still press is a pet', () => {
    const g = createGesture()
    g.down({ x: 10, y: 10 }, 0)
    expect(g.move({ x: 12, y: 11 }, 50)).toEqual([])
    expect(g.tick(100)).toEqual([])
    expect(g.up({ x: 12, y: 11 }, 120)).toEqual([{ type: 'pet' }])
    expect(g.pressed).toBe(false)
  })

  it('moving past the slop starts a drag from the press point', () => {
    const g = createGesture()
    g.down({ x: 10, y: 10 }, 0)
    expect(g.move({ x: 10 + DRAG_SLOP + 1, y: 10 }, 30)).toEqual([
      { type: 'startDrag', at: { x: 10, y: 10 } },
      { type: 'dragTo', at: { x: 16, y: 10 } }
    ])
    expect(g.move({ x: 40, y: 20 }, 40)).toEqual([{ type: 'dragTo', at: { x: 40, y: 20 } }])
    expect(g.up({ x: 50, y: 20 }, 60)).toEqual([{ type: 'dragTo', at: { x: 50, y: 20 } }, { type: 'endDrag' }])
  })

  it('holding still picks the mate up, and releasing then throws instead of petting', () => {
    const g = createGesture()
    g.down({ x: 0, y: 0 }, 0)
    expect(g.tick(HOLD_MS + 1)).toEqual([{ type: 'startDrag', at: { x: 0, y: 0 } }])
    expect(g.up({ x: 0, y: 0 }, HOLD_MS + 100)).toEqual([{ type: 'dragTo', at: { x: 0, y: 0 } }, { type: 'endDrag' }])
  })

  it('a slow release without a tick is still not a pet', () => {
    const g = createGesture()
    g.down({ x: 0, y: 0 }, 0)
    expect(g.up({ x: 0, y: 0 }, HOLD_MS + 50).at(-1)).toEqual({ type: 'endDrag' })
  })

  it('a fast flick released in the same event still drags and throws', () => {
    const g = createGesture()
    g.down({ x: 0, y: 0 }, 0)
    expect(g.up({ x: 30, y: 0 }, 40)).toEqual([
      { type: 'startDrag', at: { x: 0, y: 0 } },
      { type: 'dragTo', at: { x: 30, y: 0 } },
      { type: 'endDrag' }
    ])
  })

  it('cancel ends a drag but never pets', () => {
    const g = createGesture()
    g.down({ x: 0, y: 0 }, 0)
    expect(g.cancel()).toEqual([])
    g.down({ x: 0, y: 0 }, 0)
    g.move({ x: 20, y: 0 }, 10)
    expect(g.cancel()).toEqual([{ type: 'endDrag' }])
    expect(g.move({ x: 30, y: 0 }, 20)).toEqual([])
  })
})
