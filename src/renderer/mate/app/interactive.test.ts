import { describe, expect, it } from 'vitest'
import { createInteractiveTracker } from './interactive'

function setup() {
  const calls: boolean[] = []
  const t = createInteractiveTracker((v) => calls.push(v))
  return { t, calls }
}

describe('interactive tracker', () => {
  it('asserts false once at start', () => {
    const { t, calls } = setup()
    expect(calls).toEqual([false])
    expect(t.interactive).toBe(false)
  })

  it('stays click-through while disabled, even when hovered or held', () => {
    const { t, calls } = setup()
    t.setHover(true)
    t.setHolding(true)
    expect(calls).toEqual([false])
  })

  it('only sends on change', () => {
    const { t, calls } = setup()
    t.setEnabled(true)
    t.setHover(true)
    t.setHover(true)
    t.setHover(false)
    t.setHover(false)
    expect(calls).toEqual([false, true, false])
  })

  it('stays interactive for a whole drag even when the cursor leaves the mate', () => {
    const { t, calls } = setup()
    t.setEnabled(true)
    t.setHover(true)
    t.setHolding(true)
    t.setHover(false)
    expect(t.interactive).toBe(true)
    t.setHolding(false)
    expect(calls).toEqual([false, true, false])
  })

  it('release and disable always end on false', () => {
    const { t, calls } = setup()
    t.setEnabled(true)
    t.setHolding(true)
    t.release()
    expect(calls.at(-1)).toBe(false)
    t.setHover(true)
    t.setEnabled(false)
    expect(calls.at(-1)).toBe(false)
    // Re-enabling must not resurrect the stale hover.
    t.setEnabled(true)
    expect(t.interactive).toBe(false)
  })
})
