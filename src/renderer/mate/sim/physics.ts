import { clamp, type Surface, type World } from './surfaces'
import { TUNING } from './tuning'

export interface Body {
  x: number
  y: number
  vx: number
  vy: number
}

export interface Landing {
  surface: Surface
  x: number
  impactSpeed: number
}

/**
 * One step of free fall: gravity, terminal velocity, soft bounce off the side bounds, a ceiling at
 * the top. Surfaces are one-way: hit when the feet cross one's height going down within its span,
 * tested along the whole step so no speed can tunnel through.
 */
export function stepFall(b: Body, dt: number, world: World): Landing | null {
  const px = b.x
  const py = b.y
  b.vy = Math.min(b.vy + TUNING.gravity * dt, TUNING.terminalVelocity)
  b.x += b.vx * dt
  b.y += b.vy * dt
  if (b.x < world.minX) {
    b.x = world.minX
    b.vx = Math.abs(b.vx) * TUNING.wallRestitution
  } else if (b.x > world.maxX) {
    b.x = world.maxX
    b.vx = -Math.abs(b.vx) * TUNING.wallRestitution
  }
  if (b.y < world.minY) {
    b.y = world.minY
    b.vy = Math.max(b.vy, 0)
  }
  // The floor is the lowest surface; never pass it.
  b.y = Math.min(b.y, world.maxY)
  if (b.y < py) return null

  let hit: Landing | null = null
  let hitT = Infinity
  for (const s of world.surfaces) {
    if (py > s.y || b.y < s.y) continue
    const t = b.y === py ? 0 : (s.y - py) / (b.y - py)
    const x = px + t * (b.x - px)
    if (x >= s.left && x <= s.right && t < hitT) {
      hitT = t
      hit = { surface: s, x, impactSpeed: Math.abs(b.vy) }
    }
  }
  return hit
}

export interface JumpPlan {
  vx: number
  vy: number
  /** Flight time (s); at it the arc passes exactly through the target. */
  duration: number
}

/** Ballistic arc under `TUNING.gravity` from (x0, y0) to (x1, y1), its apex above both ends but not above y = 0. */
export function planJump(x0: number, y0: number, x1: number, y1: number): JumpPlan {
  const g = TUNING.gravity
  const arc = clamp(TUNING.jumpArcMin + TUNING.jumpArcPerPx * Math.abs(x1 - x0), 0, TUNING.jumpArcMax)
  const apex = Math.max(0, Math.min(y0, y1) - arc)
  const up = Math.max(0, y0 - apex)
  const down = Math.max(0, y1 - apex)
  const duration = Math.max(Math.sqrt((2 * up) / g) + Math.sqrt((2 * down) / g), 1e-3)
  return { vx: (x1 - x0) / duration, vy: -Math.sqrt(2 * g * up), duration }
}
