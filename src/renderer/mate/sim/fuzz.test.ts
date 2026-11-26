import { describe, expect, it } from 'vitest'
import type { MateCommand, MateEnvironment, MateWindow } from '@shared/types'
import type { MateSimOptions } from '../types'
import { createMateSim } from './index'
import { deriveWorld, pieceAt } from './surfaces'
import { seeded, win } from './testkit'

function randomEnv(r: () => number, ids: string[], prev: MateEnvironment | null): MateEnvironment {
  // Mostly small changes to the previous layout, sometimes a fresh one, rarely garbage.
  if (prev && r() < 0.7) {
    const windows = prev.windows
      .filter(() => r() > 0.05)
      .map((w) => (r() < 0.3 ? { ...w, rect: { ...w.rect, x: w.rect.x + (r() - 0.5) * 200, y: w.rect.y + (r() - 0.5) * 100 } } : w))
    if (r() < 0.1) windows.reverse()
    return { ...prev, windows, cursor: { x: r() * 2200 - 100, y: r() * 1300 - 100 } }
  }
  const W = r() < 0.03 ? (r() - 0.5) * 100 : 400 + r() * 1600
  const H = r() < 0.03 ? Number.NaN : 300 + r() * 900
  const taskbar = r() * 60
  const windows: MateWindow[] = ids
    .filter(() => r() < 0.6)
    .map((id) =>
      win(
        id,
        {
          x: r() * W - 100,
          y: r() < 0.05 ? Number.NaN : r() * H - 50,
          width: r() < 0.05 ? -20 : 20 + r() * 900,
          height: 20 + r() * 600
        },
        { maximized: r() < 0.08, fullscreen: r() < 0.03 }
      )
    )
  return {
    size: { width: W, height: H },
    workArea: { x: r() < 0.1 ? 50 : 0, y: 0, width: W, height: H - taskbar },
    windows,
    cursor: r() < 0.02 ? { x: Number.NaN, y: 0 } : { x: r() * W, y: r() * H }
  }
}

function randomOptions(r: () => number): MateSimOptions {
  return {
    bodyWidth: 10 + r() * 90,
    bodyHeight: 10 + r() * 120,
    activity: r(),
    roam: r() < 0.8,
    perchOnWindows: r() < 0.85,
    followCursor: r() < 0.7
  }
}

const COMMANDS: MateCommand[] = [{ type: 'comeHere' }, { type: 'sleep' }, { type: 'wake' }, { type: 'reset' }, { type: 'say', text: 'x' }]

describe('fuzz', () => {
  it.each([1, 2, 3, 4, 5, 6])('keeps a sane state under random input (seed %d)', (seed) => {
    const r = seeded(seed * 7919)
    const ids = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6']
    let options = randomOptions(r)
    const sim = createMateSim(options, seeded(seed))
    let e: MateEnvironment | null = null
    let dragging = false
    const seen = new Map<string, number>()

    for (let i = 0; i < 5000; i++) {
      const p = r()
      if (p < 0.08) {
        e = randomEnv(r, ids, e)
        sim.setEnvironment(e)
      } else if (p < 0.09) {
        options = randomOptions(r)
        sim.setOptions(options)
      } else if (p < 0.1) sim.command(COMMANDS[Math.floor(r() * COMMANDS.length)])
      else if (p < 0.105) sim.pet()
      else if (p < 0.11 && !dragging) {
        sim.startDrag({ x: sim.state.x + (r() - 0.5) * 20, y: sim.state.y - r() * 20 })
        dragging = true
      } else if (p < 0.2 && dragging) sim.dragTo({ x: r() * 2200 - 100, y: r() * 1400 - 100 })
      else if (p < 0.22 && dragging) {
        sim.endDrag()
        dragging = false
      }

      const dt = r() < 0.02 ? [0, -1, Number.NaN, Infinity][Math.floor(r() * 4)] : r() * 0.05
      const events = sim.step(dt)
      const s = sim.state
      const key = s.support === null ? s.action : s.support === 'floor' ? `floor:${s.action}` : `window:${s.action}`
      seen.set(key, (seen.get(key) ?? 0) + 1)

      for (const v of [s.x, s.y, s.vx, s.vy, s.actionTime]) expect(Number.isFinite(v), `step ${i}`).toBe(true)
      if (s.lookAt) expect(Number.isFinite(s.lookAt.x) && Number.isFinite(s.lookAt.y)).toBe(true)
      for (const ev of events) if (ev.type === 'landed') expect(Number.isFinite(ev.impactSpeed)).toBe(true)
      if (!e) continue

      const world = deriveWorld(e, options.bodyWidth, options.bodyHeight, options.perchOnWindows)
      expect(s.x, `step ${i}`).toBeGreaterThanOrEqual(world.minX)
      expect(s.x, `step ${i}`).toBeLessThanOrEqual(world.maxX)
      expect(s.y, `step ${i}`).toBeGreaterThanOrEqual(world.minY)
      expect(s.y, `step ${i}`).toBeLessThanOrEqual(world.maxY)
      if (s.support !== null) {
        const piece = pieceAt(world.surfaces, s.support, s.x)
        expect(piece, `step ${i}: ${s.support} at ${s.x}`).not.toBeNull()
        expect(s.y).toBe(piece?.y)
        expect(['dragged', 'fall', 'jump']).not.toContain(s.action)
      }
    }
    // The run must actually have exercised falls, drags, the floor and window tops.
    for (const k of ['fall', 'dragged', 'floor:idle', 'window:land']) expect(seen.get(k), k).toBeGreaterThan(0)
  })

  it('tolerates degenerate body sizes', () => {
    const sim = createMateSim({ bodyWidth: 0, bodyHeight: -5, activity: Number.NaN, roam: true, perchOnWindows: true, followCursor: true }, seeded(1))
    sim.setEnvironment({ size: { width: 0, height: 0 }, workArea: { x: 0, y: 0, width: 0, height: 0 }, windows: [], cursor: { x: 0, y: 0 } })
    for (let i = 0; i < 600; i++) sim.step(1 / 60)
    expect(sim.state).toMatchObject({ x: 0, y: 0, support: 'floor' })
  })
})
