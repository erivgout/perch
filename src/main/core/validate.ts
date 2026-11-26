import type { MateCommand, PropertyDef, PropertyValue } from '@shared/types'

export function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/** True if `value` has the type the definition expects and lies within its range / options. */
export function fitsProperty(def: PropertyDef, value: unknown): value is PropertyValue {
  switch (def.type) {
    case 'color':
      return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    case 'slider':
      return typeof value === 'number' && Number.isFinite(value) && value >= def.min && value <= def.max
    case 'bool':
      return typeof value === 'boolean'
    case 'select':
      return typeof value === 'string' && def.options.some((o) => o.value === value)
    case 'text':
      return typeof value === 'string'
    default:
      return false
  }
}

const SIMPLE_COMMANDS = ['comeHere', 'sleep', 'wake', 'reset'] as const

/** Rebuild a mate command from untrusted input, or throw. */
export function parseMateCommand(v: unknown): MateCommand {
  if (isObj(v)) {
    const type = v['type']
    if (SIMPLE_COMMANDS.includes(type as (typeof SIMPLE_COMMANDS)[number])) {
      return { type: type as (typeof SIMPLE_COMMANDS)[number] }
    }
    if (type === 'say' && typeof v['text'] === 'string') return { type: 'say', text: v['text'] }
  }
  throw new Error('Invalid mate command')
}
