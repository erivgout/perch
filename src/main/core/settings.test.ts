import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import { createSettingsStore, sanitizeSettings } from './settings'

describe('sanitizeSettings', () => {
  it('returns the defaults for garbage', () => {
    for (const input of [undefined, null, 42, 'x', [], { version: 7 }]) {
      expect(sanitizeSettings(input)).toEqual(DEFAULT_SETTINGS)
    }
  })

  it('does not share references with DEFAULT_SETTINGS', () => {
    const s = sanitizeSettings({})
    s.wallpaper.assignments['1'] = 'user-x'
    s.wallpaper.propertyValues['user-x'] = { a: 1 }
    expect(DEFAULT_SETTINGS.wallpaper.assignments).toEqual({})
    expect(DEFAULT_SETTINGS.wallpaper.propertyValues).toEqual({})
  })

  it('drops unknown keys and wrong types', () => {
    const s = sanitizeSettings({
      extra: 1,
      general: { launchAtStartup: 'yes', startMinimized: true, junk: 1 },
      wallpaper: { enabled: 0, fit: 'zoom', rotation: { order: 'random', enabled: true } },
      mate: { roam: false, mateId: 'Bad Id', displayKey: 5 }
    })
    expect(s).not.toHaveProperty('extra')
    expect(s.general).toEqual({ launchAtStartup: false, startMinimized: true })
    expect(s.wallpaper.enabled).toBe(true)
    expect(s.wallpaper.fit).toBe('cover')
    expect(s.wallpaper.rotation).toEqual({ enabled: true, intervalMinutes: 30, order: 'sequential' })
    expect(s.mate.roam).toBe(false)
    expect(s.mate.mateId).toBe(DEFAULT_SETTINGS.mate.mateId)
    expect(s.mate.displayKey).toBeNull()
  })

  it('clamps numbers', () => {
    const lo = sanitizeSettings({
      wallpaper: { volume: -1, fpsLimit: -5, rotation: { intervalMinutes: 0 } },
      mate: { scale: 0.1, activity: -2 }
    })
    expect([lo.wallpaper.volume, lo.wallpaper.fpsLimit, lo.wallpaper.rotation.intervalMinutes]).toEqual([0, 0, 1])
    expect([lo.mate.scale, lo.mate.activity]).toEqual([0.5, 0])

    const hi = sanitizeSettings({
      wallpaper: { volume: 3, fpsLimit: 1000, rotation: { intervalMinutes: 1e6 } },
      mate: { scale: 9, activity: 2 }
    })
    expect([hi.wallpaper.volume, hi.wallpaper.fpsLimit, hi.wallpaper.rotation.intervalMinutes]).toEqual([1, 240, 1440])
    expect([hi.mate.scale, hi.mate.activity]).toEqual([2, 1])

    expect(sanitizeSettings({ wallpaper: { fpsLimit: 29.6 } }).wallpaper.fpsLimit).toBe(30)
    expect(sanitizeSettings({ wallpaper: { volume: Number.NaN } }).wallpaper.volume).toBe(0)
  })

  it('validates ids, assignments and property values', () => {
    const s = sanitizeSettings({
      wallpaper: {
        defaultWallpaperId: null,
        assignments: { '1': 'user-ok', '2': 'nope', '3': 7, '': 'user-ok' },
        propertyValues: {
          'builtin-a': { s: 'x', n: 2, b: false, o: {}, inf: Number.POSITIVE_INFINITY, nul: null },
          bad: { s: 'x' },
          'user-b': 'not a record'
        }
      },
      mate: { mateId: 'user-vrm-1', displayKey: '12345' }
    })
    expect(s.wallpaper.defaultWallpaperId).toBeNull()
    expect(s.wallpaper.assignments).toEqual({ '1': 'user-ok' })
    expect(s.wallpaper.propertyValues).toEqual({ 'builtin-a': { s: 'x', n: 2, b: false } })
    expect(s.mate.mateId).toBe('user-vrm-1')
    expect(s.mate.displayKey).toBe('12345')
    expect(sanitizeSettings({ wallpaper: { defaultWallpaperId: 'x' } }).wallpaper.defaultWallpaperId).toBe(
      DEFAULT_SETTINGS.wallpaper.defaultWallpaperId
    )
  })
})

describe('createSettingsStore', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'perch-settings-'))
  })
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  const file = () => join(dir, 'settings.json')

  it('starts from defaults when the file is missing or corrupt', () => {
    expect(createSettingsStore(dir).get()).toEqual(DEFAULT_SETTINGS)
    writeFileSync(file(), '{ not json')
    expect(createSettingsStore(dir).get()).toEqual(DEFAULT_SETTINGS)
  })

  it('creates the directory, persists atomically and reloads', () => {
    const nested = join(dir, 'a', 'b')
    const store = createSettingsStore(nested)
    store.update({ mate: { scale: 1.5 } })
    expect(readdirSync(nested)).toEqual(['settings.json'])
    expect(createSettingsStore(nested).get().mate.scale).toBe(1.5)
  })

  it('sanitizes a stored file on load', () => {
    writeFileSync(file(), JSON.stringify({ mate: { scale: 50 }, bogus: true }))
    const s = createSettingsStore(dir).get()
    expect(s.mate.scale).toBe(2)
    expect(s).not.toHaveProperty('bogus')
  })

  it('update deep-merges, sanitizes and keeps the current value for invalid input', () => {
    const store = createSettingsStore(dir)
    store.update({ wallpaper: { volume: 0.4, assignments: { '1': 'user-a' } } })
    const s = store.update({
      wallpaper: { volume: 'loud' as unknown as number, assignments: { '2': 'user-b' }, rotation: { enabled: true } }
    })
    expect(s.wallpaper.volume).toBe(0.4)
    expect(s.wallpaper.assignments).toEqual({ '1': 'user-a', '2': 'user-b' })
    expect(s.wallpaper.rotation).toEqual({ ...DEFAULT_SETTINGS.wallpaper.rotation, enabled: true })
    expect(store.update({ mate: { activity: 5 } }).mate.activity).toBe(1)
  })

  it('replace can delete record keys and does not touch state on a no-op', () => {
    const store = createSettingsStore(dir)
    store.update({ wallpaper: { assignments: { '1': 'user-a', '2': 'user-b' } } })
    const before = store.get()
    const s = store.replace((d) => {
      delete d.wallpaper.assignments['1']
    })
    expect(s.wallpaper.assignments).toEqual({ '2': 'user-b' })
    expect(before.wallpaper.assignments).toEqual({ '1': 'user-a', '2': 'user-b' })
    expect(JSON.parse(readFileSync(file(), 'utf8')).wallpaper.assignments).toEqual({ '2': 'user-b' })
  })

  it('notifies listeners only on real changes, with the previous value', () => {
    const store = createSettingsStore(dir)
    const cb = vi.fn()
    const off = store.onChange(cb)
    store.update({ mate: { scale: 1 } })
    expect(cb).not.toHaveBeenCalled()
    store.update({ mate: { scale: 1.2 } })
    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb.mock.calls[0][0].mate.scale).toBe(1.2)
    expect(cb.mock.calls[0][1].mate.scale).toBe(1)
    off()
    store.update({ mate: { scale: 1.3 } })
    expect(cb).toHaveBeenCalledTimes(1)
  })
})
