import { describe, expect, it } from 'vitest'
import { env, makeSim, settle, win } from './testkit'
import { TUNING } from './tuning'

describe('drag and throw', () => {
  it('follows the pointer, keeping the grab offset', () => {
    const sim = makeSim(env())
    settle(sim)
    const { x, y } = sim.state
    sim.startDrag({ x: x + 5, y: y - 20 })
    expect(sim.state.action).toBe('dragged')
    expect(sim.state.support).toBeNull()
    sim.dragTo({ x: 300, y: 300 })
    expect([sim.state.x, sim.state.y]).toEqual([295, 320])
    for (let i = 0; i < 30; i++) sim.step(1 / 60)
    expect([sim.state.x, sim.state.y]).toEqual([295, 320])
  })

  it('is thrown with the velocity of the last drag samples, then comes to rest on a surface', () => {
    const sim = makeSim(env([win('a', { x: 100, y: 300, width: 400, height: 200 })]))
    settle(sim)
    sim.startDrag({ x: 200, y: 600 })
    // Slow drag first, then 10 px right and 5 px up per 1/60 s frame.
    for (let i = 0; i < 20; i++) {
      sim.step(1 / 60)
      sim.dragTo({ x: 200 + i, y: 600 })
    }
    for (let i = 1; i <= 10; i++) {
      sim.step(1 / 60)
      sim.dragTo({ x: 219 + 10 * i, y: 600 - 5 * i })
    }
    sim.endDrag()
    expect(sim.state.action).toBe('fall')
    expect(sim.state.vx).toBeCloseTo(600, 3)
    expect(sim.state.vy).toBeCloseTo(-300, 3)
    expect(sim.state.facing).toBe(1)
    settle(sim)
    expect(sim.state.support).not.toBeNull()
    expect(sim.state.vx).toBe(0)
  })

  it('releases with no velocity when the pointer stopped before letting go', () => {
    const sim = makeSim(env())
    sim.startDrag({ x: sim.state.x, y: sim.state.y })
    for (let i = 0; i < 10; i++) {
      sim.step(1 / 60)
      sim.dragTo({ x: 100 + 20 * i, y: 300 })
    }
    for (let i = 0; i < 20; i++) sim.step(1 / 60)
    sim.endDrag()
    expect([sim.state.vx, sim.state.vy]).toEqual([0, 0])
  })

  it('clamps absurd throws', () => {
    const sim = makeSim(env())
    sim.startDrag({ x: sim.state.x, y: sim.state.y })
    sim.step(0.2)
    sim.dragTo({ x: 0, y: 760 })
    sim.step(0.001)
    sim.dragTo({ x: 1000, y: 0 })
    sim.endDrag()
    expect(Math.hypot(sim.state.vx, sim.state.vy)).toBeCloseTo(TUNING.maxThrowSpeed)
  })

  it('wakes it up when grabbed', () => {
    const sim = makeSim(env())
    settle(sim)
    sim.command({ type: 'sleep' })
    expect(sim.state.action).toBe('sleep')
    sim.startDrag({ x: sim.state.x, y: sim.state.y })
    expect(sim.step(1 / 60)).toEqual([
      { type: 'action', action: 'sleep', previous: 'idle' },
      { type: 'action', action: 'dragged', previous: 'sleep' }
    ])
    sim.endDrag()
    settle(sim)
    expect(sim.state.action).toBe('idle')
  })

  it('stays inside the overlay while dragged beyond it', () => {
    const sim = makeSim(env())
    sim.startDrag({ x: sim.state.x, y: sim.state.y })
    sim.dragTo({ x: -500, y: 5000 })
    expect([sim.state.x, sim.state.y]).toEqual([20, 760])
  })
})
