import { describe, expect, it } from 'vitest'
import type { MateSimState } from '../types'
import { COOLDOWN_MS, HARD_LANDING_SPEED, LINES, THROW_SPEED, createSpeech, greetingSet, triggersFor } from './speech'

const state = (vx = 0, vy = 0): MateSimState => ({
  x: 0,
  y: 0,
  vx,
  vy,
  facing: 1,
  action: 'fall',
  actionTime: 0,
  support: null,
  lookAt: null
})

/** Deterministic rng cycling through the given values. */
const seq = (...values: number[]) => {
  let i = 0
  return () => values[i++ % values.length]
}

describe('greetingSet', () => {
  it('maps hours to times of day', () => {
    expect(greetingSet(5)).toBe('morning')
    expect(greetingSet(11)).toBe('morning')
    expect(greetingSet(12)).toBe('afternoon')
    expect(greetingSet(18)).toBe('evening')
    expect(greetingSet(23)).toBe('night')
    expect(greetingSet(3)).toBe('night')
  })
})

describe('triggersFor', () => {
  it('recognises pets, wake-ups, throws and hard landings', () => {
    expect(triggersFor([{ type: 'action', action: 'pet', previous: 'idle' }], state())).toEqual(['pet'])
    expect(triggersFor([{ type: 'action', action: 'idle', previous: 'sleep' }], state())).toEqual(['wake'])
    expect(triggersFor([{ type: 'action', action: 'fall', previous: 'dragged' }], state(THROW_SPEED, 0))).toEqual([
      'thrown'
    ])
    expect(triggersFor([{ type: 'landed', impactSpeed: HARD_LANDING_SPEED }], state())).toEqual(['hardLanding'])
  })

  it('ignores gentle drops, soft landings and ordinary action changes', () => {
    expect(triggersFor([{ type: 'action', action: 'fall', previous: 'dragged' }], state(50, 20))).toEqual([])
    expect(triggersFor([{ type: 'landed', impactSpeed: 300 }], state())).toEqual([])
    expect(triggersFor([{ type: 'action', action: 'walk', previous: 'idle' }], state())).toEqual([])
  })
})

describe('speech', () => {
  it('greets with a line for the hour', () => {
    const s = createSpeech(seq(0))
    expect(LINES.morning).toContain(s.react('greeting', 0, 8))
  })

  it('stays quiet during the cooldown', () => {
    const s = createSpeech(seq(0))
    expect(s.react('greeting', 0, 8)).not.toBeNull()
    expect(s.react('thrown', COOLDOWN_MS - 1, 8)).toBeNull()
    expect(s.react('thrown', COOLDOWN_MS, 8)).not.toBeNull()
  })

  it('respects the chance of each trigger', () => {
    expect(createSpeech(seq(0.99)).react('pet', 0, 8)).toBeNull()
    expect(createSpeech(seq(0.1)).react('pet', 0, 8)).not.toBeNull()
  })

  it('does not repeat the same line twice in a row', () => {
    const s = createSpeech(seq(0))
    const a = s.react('pet', 0, 8)
    const b = s.react('pet', COOLDOWN_MS, 8)
    expect(a).not.toBe(b)
  })

  it('makes idle remarks rarely: minutes apart', () => {
    const s = createSpeech(seq(0))
    const said: number[] = []
    for (let t = 0; t <= 60 * 60_000; t += 1000) if (s.idle(t)) said.push(t)
    expect(said.length).toBeGreaterThan(0)
    expect(said.length).toBeLessThanOrEqual(10)
    for (let i = 1; i < said.length; i++) expect(said[i] - said[i - 1]).toBeGreaterThanOrEqual(5 * 60_000)
  })
})
