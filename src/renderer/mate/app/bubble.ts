import type { Point, Size } from '@shared/types'

const MARGIN = 8
const GAP = 6
const MAX_CHARS = 180

export interface Bubble {
  readonly element: HTMLElement
  readonly visible: boolean
  show(text: string, now: number): void
  hide(): void
  /** Re-position against the anchor (above the head) and auto-hide when its time is up. */
  update(anchor: Point, overlay: Size, now: number): void
  hitTest(p: Point): boolean
}

export function createBubble(): Bubble {
  const element = document.createElement('div')
  element.className = 'bubble'
  const text = document.createElement('span')
  const tail = document.createElement('i')
  element.append(text, tail)

  let hideAt = 0
  let visible = false
  let rect = { x: 0, y: 0, width: 0, height: 0 }

  function hide(): void {
    visible = false
    element.classList.remove('shown')
  }

  return {
    element,
    get visible() {
      return visible
    },
    show(line, now) {
      const clipped = line.length > MAX_CHARS ? `${line.slice(0, MAX_CHARS - 1)}…` : line
      text.textContent = clipped
      hideAt = now + Math.min(7000, 2200 + 55 * clipped.length)
      visible = true
      // Restart the pop-in animation.
      element.classList.remove('shown')
      void element.offsetWidth
      element.classList.add('shown')
    },
    hide,
    update(anchor, overlay, now) {
      if (!visible) return
      if (now >= hideAt) return hide()
      const w = element.offsetWidth
      const h = element.offsetHeight
      const x = Math.max(MARGIN, Math.min(overlay.width - w - MARGIN, anchor.x - w / 2))
      const y = Math.max(MARGIN, Math.min(overlay.height - h - MARGIN, anchor.y - h - GAP))
      rect = { x, y, width: w, height: h }
      element.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
      // Point the tail at the anchor; hide it when the bubble had to be pushed off the head.
      const tailX = Math.max(14, Math.min(w - 14, anchor.x - x))
      tail.style.left = `${tailX}px`
      tail.style.visibility = anchor.y >= y + h ? 'visible' : 'hidden'
    },
    hitTest(p) {
      // While fading out it no longer catches the mouse.
      return (
        visible &&
        p.x >= rect.x &&
        p.x <= rect.x + rect.width &&
        p.y >= rect.y &&
        p.y <= rect.y + rect.height + GAP
      )
    }
  }
}
