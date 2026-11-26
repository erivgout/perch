import type { MateEnvironment, Point, Rect } from '@shared/types'

export const FLOOR = 'floor'

/** A walkable horizontal edge. One window top may be split into several pieces sharing its id. */
export interface Surface {
  /** FLOOR or the MateWindow id. */
  id: string
  y: number
  left: number
  right: number
}

export interface World {
  /** The floor comes first. */
  surfaces: Surface[]
  floor: Surface
  /** Range of the feet anchor that keeps the body inside the work area's span and the overlay. */
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi)
const num = (v: number): number => (Number.isFinite(v) ? v : 0)

function validRect(r: Rect): Rect | null {
  return Number.isFinite(r.x) && Number.isFinite(r.y) && r.width > 0 && r.height > 0 && Number.isFinite(r.width) && Number.isFinite(r.height)
    ? r
    : null
}

function subtract(spans: [number, number][], a: number, b: number): [number, number][] {
  const out: [number, number][] = []
  for (const [l, r] of spans) {
    if (b <= l || a >= r) {
      out.push([l, r])
      continue
    }
    if (a > l) out.push([l, a])
    if (b < r) out.push([b, r])
  }
  return out
}

/** Derives the walkable surfaces and movement bounds. `bodyWidth`/`bodyHeight` must be positive. */
export function deriveWorld(env: MateEnvironment, bodyWidth: number, bodyHeight: number, perchOnWindows: boolean): World {
  const W = Math.max(0, num(env.size.width))
  const H = Math.max(0, num(env.size.height))
  const wa = env.workArea
  let left = clamp(num(wa.x), 0, W)
  let right = clamp(num(wa.x) + num(wa.width), 0, W)
  let bottom = clamp(num(wa.y) + num(wa.height), 0, H)
  const top = clamp(num(wa.y), 0, H)
  if (right <= left || bottom <= top) {
    left = 0
    right = W
    bottom = H
  }
  const floor: Surface = { id: FLOOR, y: bottom, left, right }
  const surfaces = [floor]

  if (perchOnWindows) {
    const rects = env.windows.map((w) => validRect(w.rect))
    env.windows.forEach((w, i) => {
      const r = rects[i]
      if (!r || w.maximized || w.fullscreen) return
      const y = r.y
      if (y - bodyHeight < 0 || y >= bottom) return
      let spans: [number, number][] = [[Math.max(r.x, left), Math.min(r.x + r.width, right)]]
      for (let j = 0; j < i && spans.length > 0; j++) {
        const f = rects[j]
        if (f && f.y <= y && f.y + f.height > y) spans = subtract(spans, f.x, f.x + f.width)
      }
      for (const [l, rr] of spans) if (rr - l >= bodyWidth) surfaces.push({ id: w.id, y, left: l, right: rr })
    })
  }

  const hw = bodyWidth / 2
  const mid = (left + right) / 2
  const narrow = right - left < bodyWidth
  return {
    surfaces,
    floor,
    minX: narrow ? mid : left + hw,
    maxX: narrow ? mid : right - hw,
    minY: 0,
    maxY: bottom
  }
}

/** The piece of surface `id` under feet at `x`. */
export function pieceAt(surfaces: readonly Surface[], id: string, x: number): Surface | null {
  for (const s of surfaces) if (s.id === id && x >= s.left && x <= s.right) return s
  return null
}

/** Nearest x on `s` where the whole body stands on it. */
export function clampToPiece(s: Surface, x: number, bodyWidth: number): number {
  const hw = bodyWidth / 2
  return s.right - s.left < bodyWidth ? (s.left + s.right) / 2 : clamp(x, s.left + hw, s.right - hw)
}

/** The first surface straight below `p` (or at its height). */
export function surfaceBelow(surfaces: readonly Surface[], p: Point): Surface | null {
  let best: Surface | null = null
  for (const s of surfaces) if (s.y >= p.y && p.x >= s.left && p.x <= s.right && (!best || s.y < best.y)) best = s
  return best
}

/** The standing point closest to `p` over all surfaces. */
export function nearestPoint(surfaces: readonly Surface[], p: Point, bodyWidth: number): { surface: Surface; x: number } | null {
  let best: { surface: Surface; x: number } | null = null
  let bestD = Infinity
  for (const s of surfaces) {
    const x = clampToPiece(s, p.x, bodyWidth)
    const d = (x - p.x) ** 2 + (s.y - p.y) ** 2
    if (d < bestD) {
      bestD = d
      best = { surface: s, x }
    }
  }
  return best
}
