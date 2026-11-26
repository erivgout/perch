import { describe, expect, it } from 'vitest'
import type { MateAction, MateSim } from '../types'
import { chooseAfterIdle } from './behaviour'
import { deriveWorld, FLOOR, pieceAt } from './surfaces'
import { dropAt, env, makeSim, OPTIONS, seeded, settle, win } from './testkit'

const DESK = [
  win('a', { x: 100, y: 300, width: 400, height: 200 }),
  win('b', { x: 550, y: 450, width: 350, height: 200 }),
  win('c', { x: 300, y: 150, width: 250, height: 100 })
]

/** Runs `seconds` of sim time, returning the time spent in each action and every jump's landing. */
function run(sim: MateSim, seconds: number, dt = 1 / 30) {
  const time = new Map<MateAction, number>()
  const jumps: { from: string | null; to: string | null; next: MateAction; x: number; y: number }[] = []
  let launchedFrom: string | null = null
  for (let t = 0; t < seconds; t += dt) {
    const before = sim.state.support
    for (const e of sim.step(dt)) {
      if (e.type !== 'action') continue
      if (e.action === 'jump') launchedFrom = before
      if (e.previous === 'jump') jumps.push({ from: launchedFrom, to: sim.state.support, next: e.action, x: sim.state.x, y: sim.state.y })
    }
    time.set(sim.state.action, (time.get(sim.state.action) ?? 0) + dt)
  }
  return { time, jumps }
}

describe('behaviour', () => {
  it('over a long run walks, sits, sleeps, waves and jumps between surfaces', () => {
    const sim = makeSim(env(DESK), { roam: true }, 7)
    const { time, jumps } = run(sim, 3600)
    for (const a of ['idle', 'walk', 'sit', 'sleep', 'wave', 'jump', 'land'] as const) expect(time.get(a), a).toBeGreaterThan(0)
    expect(jumps.length).toBeGreaterThan(5)
    const surfaces = deriveWorld(env(DESK), 40, 40, true).surfaces
    for (const j of jumps) {
      expect(j.next).toBe('land')
      expect(pieceAt(surfaces, j.to ?? '', j.x)?.y).toBe(j.y)
    }
    expect(jumps.some((j) => j.from !== j.to)).toBe(true)
  })

  it('with roam off never walks or jumps but still rests and sleeps', () => {
    const sim = makeSim(env(DESK), { roam: false }, 3)
    const { time } = run(sim, 3600)
    expect(time.get('walk')).toBeUndefined()
    expect(time.get('jump')).toBeUndefined()
    for (const a of ['idle', 'sit', 'sleep', 'wave'] as const) expect(time.get(a), a).toBeGreaterThan(0)
  })

  it('moves more with higher activity', () => {
    const moving = (activity: number) => {
      const { time } = run(makeSim(env(DESK), { roam: true, activity }, 11), 1800)
      return (time.get('walk') ?? 0) + (time.get('jump') ?? 0)
    }
    expect(moving(1)).toBeGreaterThan(2 * moving(0))
  })

  it('weights idle choices by activity and roam', () => {
    const count = (activity: number, roam: boolean) => {
      const rng = seeded(5)
      const n: Record<string, number> = {}
      for (let i = 0; i < 5000; i++) {
        const c = chooseAfterIdle(rng, activity, roam)
        n[c] = (n[c] ?? 0) + 1
      }
      return n
    }
    expect(count(1, true).walk).toBeGreaterThan(count(0, true).walk * 3)
    expect(count(0, true).sit).toBeGreaterThan(count(1, true).sit * 3)
    expect(count(1, false).walk).toBeUndefined()
    expect(count(1, false).jump).toBeUndefined()
  })

  it('faces the way it walks', () => {
    const sim = makeSim(env([], { x: 0, y: 760 }))
    settle(sim)
    sim.command({ type: 'comeHere' })
    sim.step(1 / 60)
    expect(sim.state.action).toBe('walk')
    expect(sim.state.vx).toBeLessThan(0)
    expect(sim.state.facing).toBe(-1)
  })
})

describe('commands', () => {
  function seekAndRest(sim: MateSim) {
    sim.command({ type: 'comeHere' })
    for (let i = 0; i < 60 * 60 && !(sim.state.support && sim.state.action === 'idle'); i++) sim.step(1 / 60)
  }

  it('comeHere walks along the current surface to the cursor', () => {
    const sim = makeSim(env([], { x: 777, y: 700 }))
    settle(sim)
    seekAndRest(sim)
    expect(sim.state).toMatchObject({ x: 777, support: FLOOR, action: 'idle' })
  })

  it('comeHere jumps to the surface under the cursor, lands on it, then walks to the cursor', () => {
    const sim = makeSim(env(DESK, { x: 420, y: 120 }))
    dropAt(sim, 50, 700)
    expect(sim.state.support).toBe(FLOOR)
    const actions: MateAction[] = []
    sim.command({ type: 'comeHere' })
    for (let i = 0; i < 60 * 60 && !(sim.state.support && sim.state.action === 'idle'); i++)
      for (const e of sim.step(1 / 60)) if (e.type === 'action') actions.push(e.action)
    expect(actions[0]).toBe('jump')
    expect(actions[1]).toBe('land')
    expect(sim.state).toMatchObject({ x: 420, y: 150, support: 'c' })
  })

  it('comeHere goes to the standing point nearest the cursor', () => {
    // Cursor just right of window c's top, above b: the nearest standing point is c's right end.
    const sim = makeSim(env(DESK, { x: 600, y: 140 }))
    dropAt(sim, 50, 700)
    expect(sim.state.support).toBe(FLOOR)
    seekAndRest(sim)
    expect(sim.state).toMatchObject({ x: 530, y: 150, support: 'c' })
  })

  it('comeHere walks along a window when the cursor is above it', () => {
    const sim = makeSim(env(DESK, { x: 150, y: 100 }))
    dropAt(sim, 450, 200)
    expect(sim.state.support).toBe('a')
    seekAndRest(sim)
    expect(sim.state).toMatchObject({ x: 150, y: 300, support: 'a' })
  })

  it('comeHere while airborne is carried out after landing', () => {
    const sim = makeSim(env([], { x: 100, y: 700 }))
    sim.command({ type: 'comeHere' })
    seekAndRest(sim)
    expect(sim.state.x).toBe(100)
  })

  it('sleeps and wakes on command, and wakes on its own', () => {
    const sim = makeSim(env())
    settle(sim)
    sim.command({ type: 'sleep' })
    expect(sim.state.action).toBe('sleep')
    sim.command({ type: 'wake' })
    expect(sim.state.action).toBe('idle')
    sim.command({ type: 'sleep' })
    for (let i = 0; i < 61 * 30; i++) sim.step(1 / 30)
    expect(sim.state.action).not.toBe('sleep')
  })

  it('pet makes a short reaction and wakes it', () => {
    const sim = makeSim(env())
    settle(sim)
    sim.command({ type: 'sleep' })
    sim.pet()
    expect(sim.state.action).toBe('pet')
    for (let i = 0; i < 120; i++) sim.step(1 / 60)
    expect(sim.state.action).not.toBe('pet')
    expect(sim.state.action).not.toBe('sleep')
  })

  it('reset drops it in again from the top of the screen', () => {
    const sim = makeSim(env())
    settle(sim)
    sim.command({ type: 'reset' })
    expect(sim.state).toMatchObject({ y: 0, support: null, action: 'fall' })
    settle(sim)
    expect(sim.state.support).toBe(FLOOR)
  })

  it('ignores say', () => {
    const sim = makeSim(env())
    settle(sim)
    const before = { ...sim.state }
    sim.command({ type: 'say', text: 'hi' })
    expect(sim.step(0)).toEqual([])
    expect(sim.state).toEqual(before)
  })
})

describe('lookAt', () => {
  it('watches a nearby cursor while awake and following is on', () => {
    const sim = makeSim(env())
    settle(sim)
    const near = { x: sim.state.x + 100, y: 600 }
    sim.setEnvironment(env([], near))
    expect(sim.state.lookAt).toEqual(near)
    sim.setEnvironment(env([], { x: sim.state.x + 900, y: 0 }))
    expect(sim.state.lookAt).toBeNull()
    sim.setEnvironment(env([], near))
    sim.command({ type: 'sleep' })
    sim.step(1 / 60)
    expect(sim.state.lookAt).toBeNull()
    sim.command({ type: 'wake' })
    sim.setOptions({ ...OPTIONS, followCursor: false })
    sim.step(1 / 60)
    expect(sim.state.lookAt).toBeNull()
  })

  it('returns the same state object every step', () => {
    const sim = makeSim(env())
    const s = sim.state
    sim.step(1 / 60)
    expect(sim.state).toBe(s)
  })
})
