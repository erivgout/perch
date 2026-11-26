import type { MateEnvironment, MateSettings, MateWindow, Point, Rect } from '@shared/types'

export interface DisplayLike {
  id: number
  bounds: Rect
  workArea: Rect
}

/** The mate's display, falling back to the primary one if the key is null or unknown. */
export function pickDisplay<D extends DisplayLike>(displays: D[], key: string | null, primary: D): D {
  return displays.find((d) => String(d.id) === key) ?? primary
}

/**
 * The overlay covers the display including the taskbar, but one pixel short: at the exact display
 * size Windows treats it as a fullscreen app (the taskbar loses topmost, notifications go quiet).
 */
export function overlayBounds(display: Rect): Rect {
  return { ...display, height: display.height - 1 }
}

function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

const localize = (r: Rect, origin: Point): Rect => ({ ...r, x: r.x - origin.x, y: r.y - origin.y })

/** `windows` are foreign windows with DIP rects, front-most first. */
export function buildEnvironment(display: DisplayLike, windows: MateWindow[], cursor: Point): MateEnvironment {
  const origin = display.bounds
  const overlay = overlayBounds(display.bounds)
  return {
    size: { width: overlay.width, height: overlay.height },
    workArea: localize(display.workArea, origin),
    windows: windows
      .filter((w) => intersects(w.rect, display.bounds))
      .map((w) => ({ ...w, rect: localize(w.rect, origin) })),
    cursor: { x: cursor.x - origin.x, y: cursor.y - origin.y }
  }
}

/**
 * Whether the overlay should be shown and fed. `windows` are foreign, not always-on-top DIP
 * windows, front-most first: the mate hides only while a fullscreen app is what the user sees on
 * its display, not while one merely stays open behind the window they switched to. A window
 * belongs to the display holding its centre, so one spilling over from the next monitor by a few
 * pixels does not count.
 */
export function isActive(settings: MateSettings, display: DisplayLike, windows: MateWindow[]): boolean {
  if (!settings.hideOnFullscreen) return true
  const { x, y, width, height } = display.bounds
  const front = windows.find((w) => {
    const cx = w.rect.x + w.rect.width / 2
    const cy = w.rect.y + w.rect.height / 2
    return cx >= x && cx < x + width && cy >= y && cy < y + height
  })
  return !front?.fullscreen
}
