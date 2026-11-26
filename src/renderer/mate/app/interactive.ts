/**
 * Decides when the overlay stops being click-through. The window is interactive only while the
 * page is enabled AND (the cursor is over the mate/bubble OR a press on the mate is held).
 * Every input defaults to the safe side, and `send` is called only when the result changes.
 */
export interface InteractiveTracker {
  readonly interactive: boolean
  setHover(hover: boolean): void
  setHolding(holding: boolean): void
  setEnabled(enabled: boolean): void
  /** Drop hover and holding, e.g. on an error or when the cursor leaves the window. */
  release(): void
}

export function createInteractiveTracker(send: (interactive: boolean) => void): InteractiveTracker {
  let hover = false
  let holding = false
  let enabled = false
  let current = false

  function apply(): void {
    const next = enabled && (hover || holding)
    if (next === current) return
    current = next
    send(next)
  }

  // Assert the safe state once at start, whatever main believes (e.g. after a page reload).
  send(false)

  return {
    get interactive() {
      return current
    },
    setHover(v) {
      hover = v
      apply()
    },
    setHolding(v) {
      holding = v
      apply()
    },
    setEnabled(v) {
      enabled = v
      if (!v) {
        hover = false
        holding = false
      }
      apply()
    },
    release() {
      hover = false
      holding = false
      apply()
    }
  }
}
