import { describe, expect, it } from 'vitest'
import { displayAt, displayOfWindow } from './geometry'

const displays = [
  { key: '1', rect: { x: 0, y: 0, width: 2560, height: 1440 } },
  { key: '2', rect: { x: 2560, y: 0, width: 1920, height: 1080 } }
]

describe('geometry', () => {
  it('finds the display under a point, edges belong to the right/bottom display', () => {
    expect(displayAt(displays, { x: 10, y: 10 })).toBe('1')
    expect(displayAt(displays, { x: 2560, y: 0 })).toBe('2')
    expect(displayAt(displays, { x: 2559, y: 1439 })).toBe('1')
    expect(displayAt(displays, { x: 3000, y: 1200 })).toBeNull()
    expect(displayAt(displays, { x: -1, y: 0 })).toBeNull()
  })

  it('maps a window to the display containing its centre', () => {
    expect(displayOfWindow(displays, { x: 2000, y: 0, width: 1200, height: 500 })).toBe('2')
    expect(displayOfWindow(displays, { x: 2000, y: 0, width: 900, height: 500 })).toBe('1')
  })
})
