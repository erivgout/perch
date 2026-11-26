import type { Point, Rect } from '@shared/types'

/** A display with its bounds in PHYSICAL screen pixels. */
export interface PhysicalDisplay {
  key: string
  rect: Rect
}

function contains(rect: Rect, p: Point): boolean {
  return p.x >= rect.x && p.x < rect.x + rect.width && p.y >= rect.y && p.y < rect.y + rect.height
}

export function displayAt(displays: readonly PhysicalDisplay[], p: Point): string | null {
  return displays.find((d) => contains(d.rect, p))?.key ?? null
}

/** The display a window belongs to: the one containing its centre point. */
export function displayOfWindow(displays: readonly PhysicalDisplay[], rect: Rect): string | null {
  return displayAt(displays, { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 })
}
