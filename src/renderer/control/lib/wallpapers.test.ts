import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import type { AppState, PropertyDef, WallpaperInfo, WallpaperType } from '@shared/types'
import {
  appliedDisplays,
  displayWallpaperId,
  filterWallpapers,
  hasOverrides,
  pauseReasonText,
  readableError,
  resolveValue
} from './wallpapers'

function wp(id: string, name: string, type: WallpaperType): WallpaperInfo {
  return {
    id,
    source: id.startsWith('user-') ? 'user' : 'builtin',
    manifest: { name, type, entry: 'x' },
    entryUrl: `perch-wp://${id}/x`,
    previewUrl: null
  }
}

const list = [
  wp('builtin-aurora', 'Aurora', 'shader'),
  wp('user-rain', 'Rainy Window', 'video'),
  wp('user-fjord', 'Fjord at dusk', 'image'),
  wp('builtin-clock', 'Paper clock', 'web')
]

function state(): AppState {
  const settings = structuredClone(DEFAULT_SETTINGS)
  return {
    settings,
    wallpapers: list,
    mates: [],
    displays: [
      { key: '1', label: 'Display 1', bounds: { x: 0, y: 0, width: 1, height: 1 }, primary: true, scaleFactor: 1 },
      { key: '2', label: 'Display 2', bounds: { x: 1, y: 0, width: 1, height: 1 }, primary: false, scaleFactor: 1 }
    ],
    runtime: { userPaused: false, displays: {}, desktopAttached: true, lastError: null },
    appVersion: '0.1.0'
  }
}

describe('filterWallpapers', () => {
  it('matches names case-insensitively and ignores surrounding space', () => {
    expect(filterWallpapers(list, '  rAIN ', 'all').map((w) => w.id)).toEqual(['user-rain'])
  })
  it('filters by type and combines with the query', () => {
    expect(filterWallpapers(list, '', 'web').map((w) => w.id)).toEqual(['builtin-clock'])
    expect(filterWallpapers(list, 'a', 'image').map((w) => w.id)).toEqual(['user-fjord'])
    expect(filterWallpapers(list, 'zzz', 'all')).toEqual([])
  })
  it('keeps everything, in order, with no criteria', () => {
    expect(filterWallpapers(list, '', 'all')).toEqual(list)
  })
})

describe('resolveValue / hasOverrides', () => {
  const def: PropertyDef = { type: 'slider', label: 'Speed', default: 1, min: 0, max: 3 }
  it('uses the override when set, including falsy values', () => {
    const s = state().settings
    expect(resolveValue(s, 'builtin-aurora', 'speed', def)).toBe(1)
    expect(hasOverrides(s, 'builtin-aurora')).toBe(false)
    s.wallpaper.propertyValues['builtin-aurora'] = { speed: 0 }
    expect(resolveValue(s, 'builtin-aurora', 'speed', def)).toBe(0)
    expect(resolveValue(s, 'builtin-aurora', 'other', def)).toBe(1)
    expect(hasOverrides(s, 'builtin-aurora')).toBe(true)
  })
})

describe('displayWallpaperId / appliedDisplays', () => {
  it('falls back from runtime to assignments to the default', () => {
    const s = state()
    expect(displayWallpaperId(s, '1')).toBe('builtin-aurora')
    s.settings.wallpaper.assignments['2'] = 'user-rain'
    expect(displayWallpaperId(s, '2')).toBe('user-rain')
    s.runtime.displays['2'] = { wallpaperId: 'user-fjord', paused: false, pauseReason: null }
    expect(displayWallpaperId(s, '2')).toBe('user-fjord')
  })
  it('groups displays by wallpaper', () => {
    const s = state()
    expect(appliedDisplays(s)).toEqual(new Map([['builtin-aurora', ['1', '2']]]))
    s.settings.wallpaper.assignments['1'] = 'user-rain'
    expect(appliedDisplays(s)).toEqual(
      new Map([
        ['user-rain', ['1']],
        ['builtin-aurora', ['2']]
      ])
    )
  })
})

describe('text helpers', () => {
  it('words pause reasons', () => {
    expect(pauseReasonText('fullscreen')).toBe('A fullscreen app is in front')
    expect(pauseReasonText(null)).toBe('Paused')
  })
  it('unwraps IPC errors', () => {
    expect(readableError(new Error("Error invoking remote method 'control:import-wallpaper-file': Error: Unsupported file type .exe"))).toBe(
      'Unsupported file type .exe'
    )
    expect(readableError('boom')).toBe('boom')
    expect(readableError(new Error(''))).toBe('Something went wrong.')
  })
})
