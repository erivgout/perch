/** Pure layout maths: where the canvas goes and how overlay px map to the 3D world. */

/** Height of a standing character in CSS px at scale 1. */
export const STAND_HEIGHT_PX = 220

/** Canvas extent around the feet anchor, in standing heights (room for raised arms, dangling legs, swinging). */
const BOX = { left: 0.6, right: 0.6, up: 1.3, down: 0.55 }

export const MAX_PIXEL_RATIO = 2

export interface CanvasLayout {
  /** CSS px, snapped to whole device pixels so the canvas is never resampled. */
  left: number
  top: number
  width: number
  height: number
  /** Backing store size in device pixels. */
  pixelWidth: number
  pixelHeight: number
}

export function pixelRatio(devicePixelRatio: number): number {
  return Math.min(Math.max(devicePixelRatio || 1, 1), MAX_PIXEL_RATIO)
}

/** Canvas rect for a character whose feet are at (x, y). `out` is written and returned. */
export function layoutCanvas(x: number, y: number, scale: number, dpr: number, out: CanvasLayout): CanvasLayout {
  const h = STAND_HEIGHT_PX * scale
  out.pixelWidth = Math.ceil((BOX.left + BOX.right) * h * dpr)
  out.pixelHeight = Math.ceil((BOX.up + BOX.down) * h * dpr)
  out.width = out.pixelWidth / dpr
  out.height = out.pixelHeight / dpr
  out.left = Math.floor((x - BOX.left * h) * dpr) / dpr
  out.top = Math.floor((y - BOX.up * h) * dpr) / dpr
  return out
}

/**
 * The world is the overlay itself, scaled: world x = px * metresPerPx, world y = -py * metresPerPx.
 * So the model moves through the world as it moves across the screen, and its spring bones swing.
 */
export function metresPerPx(modelHeight: number, scale: number): number {
  return modelHeight / (STAND_HEIGHT_PX * scale)
}

/** Squared distance from point (px, py) to segment (ax, ay)-(bx, by). */
export function segmentDistanceSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  const t = lenSq > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0
  const ex = px - (ax + t * dx)
  const ey = py - (ay + t * dy)
  return ex * ex + ey * ey
}

/** Capsules packed as [ax, ay, bx, by, radius] * count, in overlay px. */
export function hitCapsules(capsules: Float32Array, count: number, px: number, py: number): boolean {
  for (let i = 0; i < count; i++) {
    const o = i * 5
    const r = capsules[o + 4]
    if (segmentDistanceSq(px, py, capsules[o], capsules[o + 1], capsules[o + 2], capsules[o + 3]) <= r * r) return true
  }
  return false
}
