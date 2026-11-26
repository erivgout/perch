import type { Point } from '@shared/types'

/** Moving further than this (CSS px) turns a press into a drag. */
export const DRAG_SLOP = 5
/** Holding still longer than this (ms) also picks the mate up. */
export const HOLD_MS = 280

export type GestureOutput =
  | { type: 'startDrag'; at: Point }
  | { type: 'dragTo'; at: Point }
  | { type: 'endDrag' }
  | { type: 'pet' }

/**
 * A press on the mate. It stays pending (nothing sent to the sim) until it either moves past
 * DRAG_SLOP or is held past HOLD_MS, which starts a drag; released while pending, it is a pet.
 */
export interface Gesture {
  readonly pressed: boolean
  down(p: Point, now: number): void
  move(p: Point, now: number): GestureOutput[]
  /** Called every frame so a press held perfectly still still becomes a drag. */
  tick(now: number): GestureOutput[]
  up(p: Point, now: number): GestureOutput[]
  /** Abort without petting (lost capture, page inactive, error). */
  cancel(): GestureOutput[]
}

export function createGesture(): Gesture {
  let press: { at: Point; time: number } | null = null
  let dragging = false
  let last: Point = { x: 0, y: 0 }

  function begin(): GestureOutput[] {
    dragging = true
    const out: GestureOutput[] = [{ type: 'startDrag', at: press!.at }]
    if (last.x !== press!.at.x || last.y !== press!.at.y) out.push({ type: 'dragTo', at: last })
    return out
  }

  return {
    get pressed() {
      return press !== null
    },
    down(p, now) {
      press = { at: { ...p }, time: now }
      last = { ...p }
      dragging = false
    },
    move(p, now) {
      if (!press) return []
      last = { ...p }
      if (dragging) return [{ type: 'dragTo', at: last }]
      const moved = Math.hypot(p.x - press.at.x, p.y - press.at.y) > DRAG_SLOP
      return moved || now - press.time > HOLD_MS ? begin() : []
    },
    tick(now) {
      if (!press || dragging || now - press.time <= HOLD_MS) return []
      return begin()
    },
    up(p, now) {
      if (!press) return []
      const out = this.move(p, now)
      const wasDragging = dragging
      press = null
      dragging = false
      return wasDragging ? [...out, { type: 'endDrag' }] : [{ type: 'pet' }]
    },
    cancel() {
      const wasDragging = dragging
      press = null
      dragging = false
      return wasDragging ? [{ type: 'endDrag' }] : []
    }
  }
}
