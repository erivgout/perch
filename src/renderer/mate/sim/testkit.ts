/** Shared fixtures for the sim tests. */
import type { MateEnvironment, MateWindow, Rect } from '@shared/types'
import type { MateSim, MateSimOptions } from '../types'
import { createMateSim } from './index'

export const OPTIONS: MateSimOptions = {
  bodyWidth: 40,
  bodyHeight: 40,
  activity: 0.5,
  roam: false,
  perchOnWindows: true,
  followCursor: true
}

/** Deterministic rng (mulberry32). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function win(id: string, rect: Rect, extra: Partial<MateWindow> = {}): MateWindow {
  return { id, rect, maximized: false, fullscreen: false, foreground: false, ...extra }
}

/** 1000 x 800 overlay with a 40 px taskbar: the floor is at y = 760. */
export function env(windows: MateWindow[] = [], cursor = { x: -5000, y: -5000 }): MateEnvironment {
  return { size: { width: 1000, height: 800 }, workArea: { x: 0, y: 0, width: 1000, height: 760 }, windows, cursor }
}

export function makeSim(e: MateEnvironment, options: Partial<MateSimOptions> = {}, seed = 1): MateSim {
  const sim = createMateSim({ ...OPTIONS, ...options }, seeded(seed))
  sim.setEnvironment(e)
  return sim
}

/** Steps until the mate stands (not mid-landing) or `seconds` pass. */
export function settle(sim: MateSim, seconds = 10, dt = 1 / 60): void {
  for (let t = 0; t < seconds; t += dt) {
    sim.step(dt)
    if (sim.state.support && sim.state.action !== 'land') return
  }
}

/** Picks the mate up and lets go over (x, y) without throwing it, then lets it settle. */
export function dropAt(sim: MateSim, x: number, y: number): void {
  sim.startDrag({ x: sim.state.x, y: sim.state.y })
  sim.dragTo({ x, y })
  sim.endDrag()
  settle(sim)
}
