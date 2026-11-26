import { describe, expect, it } from 'vitest'
import type { PropertyDef } from '@shared/types'
import { fitsProperty, parseMateCommand } from './validate'

describe('fitsProperty', () => {
  const cases: [PropertyDef, unknown[], unknown[]][] = [
    [{ type: 'color', label: '', default: '#000000' }, ['#a1B2c3'], ['red', '#fff', 1, '#0000000']],
    [{ type: 'slider', label: '', default: 1, min: 0, max: 2 }, [0, 1.5, 2], [-0.1, 2.1, Number.NaN, '1']],
    [{ type: 'bool', label: '', default: true }, [true, false], [0, 'true']],
    [
      { type: 'select', label: '', default: 'a', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
      ['a', 'b'],
      ['c', 1]
    ],
    [{ type: 'text', label: '', default: '' }, ['', 'hi'], [1, null]]
  ]
  it.each(cases)('%o', (def, good, bad) => {
    for (const v of good) expect(fitsProperty(def, v)).toBe(true)
    for (const v of bad) expect(fitsProperty(def, v)).toBe(false)
  })
})

describe('parseMateCommand', () => {
  it('accepts valid commands and strips extra fields', () => {
    expect(parseMateCommand({ type: 'sleep', extra: 1 })).toEqual({ type: 'sleep' })
    expect(parseMateCommand({ type: 'say', text: 'hi', x: 2 })).toEqual({ type: 'say', text: 'hi' })
  })
  it('rejects anything else', () => {
    for (const v of [null, 'sleep', { type: 'fly' }, { type: 'say' }, { type: 'say', text: 3 }]) {
      expect(() => parseMateCommand(v)).toThrow()
    }
  })
})
