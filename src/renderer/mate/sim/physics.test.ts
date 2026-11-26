import { describe, expect, it } from 'vitest'
import type { MateSimEvent } from '../types'
import { createMateSim } from './index'
import { planJump, stepFall, type Body } from './physics'
import { deriveWorld, FLOOR } from './surfaces'
import { dropAt, env, makeSim, OPTIONS, seeded, settle, win } from './testkit'
import { TUNING } from './tuning'

const world = (windows = [win('a', { x: 100, y: 300, width: 400, height: 200 })]) => deriveWorld(env(windows), 40, 40, true)

function fallUntilLanded(b: Body, w = world(), dt = 1 / 60) {
  for (let i = 0; i < 10_000; i++) {
    const hit = stepFall(b, dt, w)
    if (hit) return hit
  }
  return null
}

describe('stepFall', () => {
  it('lands on the floor', () => {
    const hit = fallUntilLanded({ x: 700, y: 0, vx: 0, vy: 0 })
    expect(hit?.surface.id).toBe(FLOOR)
    expect(hit?.impactSpeed).toBeGreaterThan(0)
  })

  it('lands on a window top', () => {
    const hit = fallUntilLanded({ x: 300, y: 0, vx: 0, vy: 0 })
    expect(hit?.surface.id).toBe('a')
    expect(hit?.x).toBe(300)
  })

  it('does not tunnel through a surface at full speed and a long step', () => {
    const b = { x: 300, y: 290, vx: 0, vy: 1e9 }
    const hit = stepFall(b, TUNING.maxDt, world())
    expect(hit?.surface.id).toBe('a')
    expect(b.vy).toBe(TUNING.terminalVelocity)
  })

  it('takes the first surface crossed in a step, at the x where it was crossed', () => {
    const w = world([win('high', { x: 0, y: 300, width: 200, height: 100 }), win('low', { x: 0, y: 400, width: 1000, height: 100 })])
    const hit = stepFall({ x: 150, y: 290, vx: 1000, vy: 1600 }, 0.1, w)
    // Crosses y = 300 after 1/16 of the step, at x = 150 + 100/16, over 'high'.
    expect(hit?.surface.id).toBe('high')
    expect(hit?.x).toBeCloseTo(156.25)
  })

  it('passes up through surfaces', () => {
    const b = { x: 300, y: 320, vx: 0, vy: -1000 }
    expect(stepFall(b, 0.05, world())).toBeNull()
    expect(b.y).toBeLessThan(300)
  })

  it('bounces softly off the screen edges and stays in bounds', () => {
    const w = world([])
    const left = { x: 30, y: 100, vx: -1000, vy: 0 }
    stepFall(left, 0.05, w)
    expect(left.x).toBe(w.minX)
    expect(left.vx).toBe(1000 * TUNING.wallRestitution)
    const right = { x: 970, y: 100, vx: 1000, vy: 0 }
    stepFall(right, 0.05, w)
    expect(right.x).toBe(w.maxX)
    expect(right.vx).toBe(-1000 * TUNING.wallRestitution)
    const up = { x: 500, y: 10, vx: 0, vy: -2000 }
    stepFall(up, 0.05, w)
    expect(up.y).toBe(0)
    expect(up.vy).toBeGreaterThanOrEqual(0)
  })
})

describe('planJump', () => {
  it.each([
    [100, 760, 400, 300],
    [400, 300, 100, 760],
    [500, 300, 520, 300],
    [10, 60, 990, 60]
  ])('passes exactly through the target from (%d, %d) to (%d, %d)', (x0, y0, x1, y1) => {
    const p = planJump(x0, y0, x1, y1)
    const t = p.duration
    expect(x0 + p.vx * t).toBeCloseTo(x1, 6)
    expect(y0 + p.vy * t + 0.5 * TUNING.gravity * t * t).toBeCloseTo(y1, 6)
    // Apex stays on screen.
    expect(y0 - (p.vy * p.vy) / (2 * TUNING.gravity)).toBeGreaterThanOrEqual(-1e-6)
  })
})

describe('sim physics', () => {
  it('drops in from the top and lands on the floor', () => {
    const sim = makeSim(env())
    expect(sim.state.y).toBe(0)
    expect(sim.state.action).toBe('fall')
    const events: MateSimEvent[] = []
    for (let i = 0; i < 300 && !sim.state.support; i++) events.push(...sim.step(1 / 60))
    expect(sim.state.support).toBe(FLOOR)
    expect(sim.state.y).toBe(760)
    expect(events).toContainEqual({ type: 'landed', impactSpeed: expect.any(Number) })
    expect(events).toContainEqual({ type: 'action', action: 'land', previous: 'fall' })
    settle(sim)
    expect(sim.state.action).toBe('idle')
  })

  it('lands on a window top', () => {
    const sim = makeSim(env([win('a', { x: 100, y: 300, width: 400, height: 200 })]))
    dropAt(sim, 300, 100)
    expect(sim.state.support).toBe('a')
    expect([sim.state.x, sim.state.y]).toEqual([300, 300])
  })

  it('is inert before the first environment, then drops in', () => {
    const sim = createMateSim(OPTIONS, seeded(1))
    sim.startDrag({ x: 0, y: 0 })
    sim.endDrag()
    sim.pet()
    sim.command({ type: 'comeHere' })
    sim.command({ type: 'reset' })
    for (let i = 0; i < 100; i++) sim.step(1 / 60)
    expect(sim.state).toMatchObject({ x: 0, y: 0, vx: 0, vy: 0, support: null })
    sim.setEnvironment(env())
    expect(sim.state.y).toBe(0)
    settle(sim)
    expect(sim.state.support).toBe(FLOOR)
  })
})
