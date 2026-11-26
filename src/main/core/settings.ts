import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_SETTINGS, ID_PATTERN } from '@shared/defaults'
import type { DeepPartial, FitMode, PropertyValues, Settings } from '@shared/types'
import type { SettingsStore } from '../contracts'
import { isObj } from './validate'

type Obj = Record<string, unknown>

const FIT_MODES: readonly FitMode[] = ['cover', 'contain', 'stretch', 'center']
const ROTATION_ORDERS = ['sequential', 'shuffle'] as const

function obj(v: unknown): Obj {
  return isObj(v) ? v : {}
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback
}

function num(v: unknown, fallback: number, min: number, max: number, integer = false): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback
  return Math.min(max, Math.max(min, integer ? Math.round(v) : v))
}

function oneOf<T extends string>(v: unknown, options: readonly T[], fallback: T): T {
  return options.includes(v as T) ? (v as T) : fallback
}

function isId(v: unknown): v is string {
  return typeof v === 'string' && ID_PATTERN.test(v)
}

function assignments(v: unknown): Record<string, string> {
  return Object.fromEntries(Object.entries(obj(v)).filter(([key, id]) => key !== '' && isId(id))) as Record<string, string>
}

function propertyValues(v: unknown): Record<string, PropertyValues> {
  const out: Record<string, PropertyValues> = {}
  for (const [id, values] of Object.entries(obj(v))) {
    if (!isId(id) || !isObj(values)) continue
    out[id] = Object.fromEntries(
      Object.entries(values).filter(
        ([, x]) => typeof x === 'string' || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x))
      )
    ) as PropertyValues
  }
  return out
}

/** Like `sanitizeSettings`, but invalid values fall back to `base` instead of the defaults. */
function sanitize(input: unknown, base: Settings): Settings {
  const root = obj(input)
  const general = obj(root['general'])
  const wp = obj(root['wallpaper'])
  const rotation = obj(wp['rotation'])
  const mate = obj(root['mate'])
  const b = base

  const defaultWallpaperId = wp['defaultWallpaperId']
  const displayKey = mate['displayKey']

  return {
    version: 1,
    general: {
      launchAtStartup: bool(general['launchAtStartup'], b.general.launchAtStartup),
      startMinimized: bool(general['startMinimized'], b.general.startMinimized)
    },
    wallpaper: {
      enabled: bool(wp['enabled'], b.wallpaper.enabled),
      assignments: isObj(wp['assignments']) ? assignments(wp['assignments']) : { ...b.wallpaper.assignments },
      defaultWallpaperId:
        defaultWallpaperId === null || isId(defaultWallpaperId) ? defaultWallpaperId : b.wallpaper.defaultWallpaperId,
      propertyValues:
        isObj(wp['propertyValues']) ? propertyValues(wp['propertyValues']) : structuredClone(b.wallpaper.propertyValues),
      fit: oneOf(wp['fit'], FIT_MODES, b.wallpaper.fit),
      fpsLimit: num(wp['fpsLimit'], b.wallpaper.fpsLimit, 0, 240, true),
      volume: num(wp['volume'], b.wallpaper.volume, 0, 1),
      audioReactive: bool(wp['audioReactive'], b.wallpaper.audioReactive),
      interactive: bool(wp['interactive'], b.wallpaper.interactive),
      pauseOnFullscreen: bool(wp['pauseOnFullscreen'], b.wallpaper.pauseOnFullscreen),
      pauseOnMaximized: bool(wp['pauseOnMaximized'], b.wallpaper.pauseOnMaximized),
      pauseOnBattery: bool(wp['pauseOnBattery'], b.wallpaper.pauseOnBattery),
      rotation: {
        enabled: bool(rotation['enabled'], b.wallpaper.rotation.enabled),
        intervalMinutes: num(rotation['intervalMinutes'], b.wallpaper.rotation.intervalMinutes, 1, 1440),
        order: oneOf(rotation['order'], ROTATION_ORDERS, b.wallpaper.rotation.order)
      }
    },
    mate: {
      enabled: bool(mate['enabled'], b.mate.enabled),
      mateId: isId(mate['mateId']) ? mate['mateId'] : b.mate.mateId,
      displayKey: displayKey === null || (typeof displayKey === 'string' && displayKey !== '') ? displayKey : b.mate.displayKey,
      scale: num(mate['scale'], b.mate.scale, 0.5, 2),
      activity: num(mate['activity'], b.mate.activity, 0, 1),
      roam: bool(mate['roam'], b.mate.roam),
      perchOnWindows: bool(mate['perchOnWindows'], b.mate.perchOnWindows),
      followCursor: bool(mate['followCursor'], b.mate.followCursor),
      speech: bool(mate['speech'], b.mate.speech),
      hideOnFullscreen: bool(mate['hideOnFullscreen'], b.mate.hideOnFullscreen)
    }
  }
}

/** Validate untrusted input into a complete Settings object, starting from the defaults. */
export function sanitizeSettings(input: unknown): Settings {
  return sanitize(input, DEFAULT_SETTINGS)
}

function deepMerge(target: unknown, patch: unknown): unknown {
  if (!isObj(target) || !isObj(patch)) return patch === undefined ? target : patch
  const out: Obj = { ...target }
  for (const [key, value] of Object.entries(patch)) out[key] = deepMerge(target[key], value)
  return out
}

export function createSettingsStore(userDataDir: string): SettingsStore {
  const file = join(userDataDir, 'settings.json')
  const listeners = new Set<(settings: Settings, previous: Settings) => void>()
  let current = load()

  function load(): Settings {
    try {
      return sanitizeSettings(JSON.parse(readFileSync(file, 'utf8')))
    } catch {
      return structuredClone(DEFAULT_SETTINGS)
    }
  }

  function persist(): void {
    try {
      mkdirSync(userDataDir, { recursive: true })
      const tmp = `${file}.tmp`
      writeFileSync(tmp, JSON.stringify(current, null, 2))
      renameSync(tmp, file)
    } catch (err) {
      // Keep running on the in-memory settings; the next change retries the write.
      console.error('[settings] could not save', err)
    }
  }

  function commit(next: Settings): Settings {
    if (JSON.stringify(next) === JSON.stringify(current)) return current
    const previous = current
    current = next
    persist()
    for (const cb of listeners) cb(current, previous)
    return current
  }

  return {
    get: () => current,
    // Invalid values in the patch keep the current value rather than resetting to the default.
    update: (patch: DeepPartial<Settings>) => commit(sanitize(deepMerge(current, patch), current)),
    replace: (mutate) => {
      const draft = structuredClone(current)
      mutate(draft)
      return commit(sanitize(draft, current))
    },
    onChange: (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    }
  }
}
