import type {
  MateManifest,
  PropertyDef,
  PropertyValue,
  PropertyValues,
  WallpaperManifest,
  WallpaperType
} from '@shared/types'
import { isSafeRelPath } from './paths'

const WALLPAPER_TYPES: readonly WallpaperType[] = ['web', 'video', 'image', 'shader']
const PROPERTY_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/
const COLOR = /^#[0-9a-fA-F]{6}$/

type Obj = Record<string, unknown>

function isObject(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function fail(message: string): never {
  throw new Error(message)
}

function requireString(o: Obj, key: string, where: string): string {
  const v = o[key]
  if (typeof v !== 'string' || v.trim() === '') fail(`${where}: "${key}" must be a non-empty string`)
  return v
}

function optionalString(o: Obj, key: string, where: string): string | undefined {
  const v = o[key]
  if (v !== undefined && typeof v !== 'string') fail(`${where}: "${key}" must be a string`)
  return v
}

function relPath(o: Obj, key: string, where: string, required: true): string
function relPath(o: Obj, key: string, where: string, required: false): string | undefined
function relPath(o: Obj, key: string, where: string, required: boolean): string | undefined {
  if (!required && o[key] === undefined) return undefined
  const v = requireString(o, key, where)
  if (!isSafeRelPath(v)) {
    fail(`${where}: "${key}" must be a relative path inside the folder using "/" (got "${v}")`)
  }
  return v
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function parseProperty(key: string, raw: unknown): PropertyDef {
  const where = `property "${key}"`
  if (!isObject(raw)) fail(`${where} must be an object`)
  const label = requireString(raw, 'label', where)
  const d = raw.default
  switch (raw.type) {
    case 'color':
      if (typeof d !== 'string' || !COLOR.test(d)) fail(`${where}: default must be a "#rrggbb" colour`)
      return { type: 'color', label, default: d }
    case 'slider': {
      const { min, max, step } = raw
      if (!isFiniteNumber(min) || !isFiniteNumber(max)) fail(`${where}: min and max must be numbers`)
      if (min >= max) fail(`${where}: min must be less than max`)
      if (!isFiniteNumber(d) || d < min || d > max) fail(`${where}: default must be a number in ${min}..${max}`)
      if (step !== undefined && !(isFiniteNumber(step) && step > 0)) fail(`${where}: step must be a positive number`)
      return step === undefined
        ? { type: 'slider', label, default: d, min, max }
        : { type: 'slider', label, default: d, min, max, step }
    }
    case 'bool':
      if (typeof d !== 'boolean') fail(`${where}: default must be true or false`)
      return { type: 'bool', label, default: d }
    case 'select': {
      if (!Array.isArray(raw.options) || raw.options.length === 0) fail(`${where}: options must be a non-empty array`)
      const options = raw.options.map((o: unknown, i: number) => {
        if (!isObject(o) || typeof o.value !== 'string' || typeof o.label !== 'string') {
          fail(`${where}: option ${i} must be { "value": string, "label": string }`)
        }
        return { value: o.value, label: o.label }
      })
      const values = options.map((o) => o.value)
      if (new Set(values).size !== values.length) fail(`${where}: option values must be unique`)
      if (typeof d !== 'string' || !values.includes(d)) fail(`${where}: default must be one of the option values`)
      return { type: 'select', label, default: d, options }
    }
    case 'text':
      if (typeof d !== 'string') fail(`${where}: default must be a string`)
      return { type: 'text', label, default: d }
    default:
      fail(`${where}: unknown type ${JSON.stringify(raw.type)} (expected color, slider, bool, select or text)`)
  }
}

/** Validate a parsed `wallpaper.json`, returning a copy with only the known fields. */
export function parseWallpaperManifest(json: unknown): WallpaperManifest {
  const where = 'wallpaper.json'
  if (!isObject(json)) fail(`${where} must contain a JSON object`)
  const type = json.type as WallpaperType
  if (!WALLPAPER_TYPES.includes(type)) {
    fail(`${where}: "type" must be one of ${WALLPAPER_TYPES.join(', ')} (got ${JSON.stringify(json.type)})`)
  }
  const manifest: WallpaperManifest = { name: requireString(json, 'name', where), type, entry: relPath(json, 'entry', where, true) }
  const author = optionalString(json, 'author', where)
  const description = optionalString(json, 'description', where)
  const version = optionalString(json, 'version', where)
  const preview = relPath(json, 'preview', where, false)
  if (author !== undefined) manifest.author = author
  if (description !== undefined) manifest.description = description
  if (version !== undefined) manifest.version = version
  if (preview !== undefined) manifest.preview = preview
  if (json.audio !== undefined) {
    if (typeof json.audio !== 'boolean') fail(`${where}: "audio" must be true or false`)
    manifest.audio = json.audio
  }
  if (json.properties !== undefined) {
    if (!isObject(json.properties)) fail(`${where}: "properties" must be an object`)
    // fromEntries defines own properties, so a "__proto__" key cannot touch the prototype.
    manifest.properties = Object.fromEntries(
      Object.entries(json.properties).map(([key, def]) => {
        if (!PROPERTY_KEY.test(key)) fail(`${where}: property key "${key}" must match [A-Za-z_][A-Za-z0-9_]*`)
        return [key, parseProperty(key, def)]
      })
    )
  }
  return manifest
}

/** Validate a parsed `mate.json`, returning a copy with only the known fields. */
export function parseMateManifest(json: unknown): MateManifest {
  const where = 'mate.json'
  if (!isObject(json)) fail(`${where} must contain a JSON object`)
  const kind = json.kind
  if (kind !== 'procedural' && kind !== 'vrm') {
    fail(`${where}: "kind" must be "procedural" or "vrm" (got ${JSON.stringify(kind)})`)
  }
  const manifest: MateManifest = { name: requireString(json, 'name', where), kind }
  const author = optionalString(json, 'author', where)
  const description = optionalString(json, 'description', where)
  const preview = relPath(json, 'preview', where, false)
  if (author !== undefined) manifest.author = author
  if (description !== undefined) manifest.description = description
  if (kind === 'procedural') manifest.renderer = requireString(json, 'renderer', where)
  else manifest.entry = relPath(json, 'entry', where, true)
  if (preview !== undefined) manifest.preview = preview
  return manifest
}

function validValue(def: PropertyDef, v: unknown): PropertyValue | undefined {
  switch (def.type) {
    case 'color':
      return typeof v === 'string' && COLOR.test(v) ? v : undefined
    case 'slider':
      return isFiniteNumber(v) ? Math.min(def.max, Math.max(def.min, v)) : undefined
    case 'bool':
      return typeof v === 'boolean' ? v : undefined
    case 'select':
      return typeof v === 'string' && def.options.some((o) => o.value === v) ? v : undefined
    case 'text':
      return typeof v === 'string' ? v : undefined
  }
}

/** Manifest defaults overlaid with the overrides that are valid for their definition. */
export function resolvePropertyValues(
  properties: Record<string, PropertyDef> | undefined,
  overrides: PropertyValues | undefined
): PropertyValues {
  return Object.fromEntries(
    Object.entries(properties ?? {}).map(([key, def]) => {
      const override = overrides && Object.hasOwn(overrides, key) ? validValue(def, overrides[key]) : undefined
      return [key, override ?? def.default]
    })
  )
}
