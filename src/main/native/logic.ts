import type { Point, Rect } from '@shared/types'
import type { NativeWindowInfo } from '../contracts'

export const WS_EX_TRANSPARENT = 0x20
export const WS_EX_LAYERED = 0x80000

/** Shell and system UI surfaces that are top-level windows but not something a user calls a window. */
const SHELL_CLASSES = new Set([
  'Progman',
  'WorkerW',
  'Shell_TrayWnd',
  'Shell_SecondaryTrayWnd',
  'NotifyIconOverflowWindow',
  'TopLevelWindowForOverflowXamlIsland',
  'XamlExplorerHostIslandWindow',
  'MultitaskingViewFrame',
  'ForegroundStaging',
  'Shell_InputSwitchTopLevelWindow',
  'Windows.UI.Core.CoreWindow',
  'tooltips_class32',
  'SysShadow'
])

export interface WindowCandidate {
  className: string
  exStyle: number
  rect: Rect
  /** Layered-window alpha from GetLayeredWindowAttributes, or null if not set that way. */
  layeredAlpha: number | null
}

export function isUserWindow(w: WindowCandidate): boolean {
  if (w.rect.width <= 0 || w.rect.height <= 0) return false
  if (SHELL_CLASSES.has(w.className)) return false
  if (w.exStyle & WS_EX_LAYERED) {
    if (w.exStyle & WS_EX_TRANSPARENT) return false
    if (w.layeredAlpha === 0) return false
  }
  return true
}

/** RECT (left, top, right, bottom) to Rect. */
export function fromLtrb(left: number, top: number, right: number, bottom: number): Rect {
  return { x: left, y: top, width: right - left, height: bottom - top }
}

export function covers(rect: Rect, area: Rect): boolean {
  return (
    rect.x <= area.x &&
    rect.y <= area.y &&
    rect.x + rect.width >= area.x + area.width &&
    rect.y + rect.height >= area.y + area.height
  )
}

/** Screen rect to a parent's client coordinates, given the parent's client origin in screen coordinates. */
export function toClient(rect: Rect, origin: Point): Rect {
  return { x: rect.x - origin.x, y: rect.y - origin.y, width: rect.width, height: rect.height }
}

/**
 * The window rect that makes the client area equal `target`, given the client rect measured while
 * the window rect was `target` (same coordinate space). Returns `target` itself when there is no frame.
 */
export function compensateFrame(target: Rect, client: Rect): Rect {
  const left = client.x - target.x
  const top = client.y - target.y
  const right = target.x + target.width - (client.x + client.width)
  const bottom = target.y + target.height - (client.y + client.height)
  if (left === 0 && top === 0 && right === 0 && bottom === 0) return target
  return { x: target.x - left, y: target.y - top, width: target.width + left + right, height: target.height + top + bottom }
}

/** GetAsyncKeyState reads physical buttons; swap left/right back to logical when the user swapped them. */
export function logicalButtons(physical: number, swapped: boolean): number {
  if (!swapped) return physical
  return (physical & ~3) | ((physical & 1) << 1) | ((physical & 2) >> 1)
}

export function sameWindows(a: NativeWindowInfo[], b: NativeWindowInfo[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    const y = b[i]
    if (
      x.hwnd !== y.hwnd ||
      x.title !== y.title ||
      x.className !== y.className ||
      x.pid !== y.pid ||
      x.maximized !== y.maximized ||
      x.fullscreen !== y.fullscreen ||
      x.foreground !== y.foreground ||
      x.topmost !== y.topmost ||
      x.rect.x !== y.rect.x ||
      x.rect.y !== y.rect.y ||
      x.rect.width !== y.rect.width ||
      x.rect.height !== y.rect.height
    ) {
      return false
    }
  }
  return true
}
