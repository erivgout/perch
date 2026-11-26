import { describe, expect, it } from 'vitest'
import type { WallpaperHostState, WallpaperInfo } from '@shared/types'
import { diffState } from './state'

const wp = (id: string, entry = 'a.glsl'): WallpaperInfo => ({
  id,
  source: 'builtin',
  manifest: { name: id, type: 'shader', entry },
  entryUrl: `perch-wp://${id}/${entry}`,
  previewUrl: null
})

const base: WallpaperHostState = {
  wallpaper: wp('builtin-a'),
  values: { speed: 1, tint: '#fff' },
  paused: false,
  fit: 'cover',
  fpsLimit: 60,
  volume: 0,
  audio: false
}

const none = { wallpaper: false, values: false, paused: false, fit: false, fpsLimit: false, volume: false }

describe('diffState', () => {
  it('flags everything on the first state', () => {
    expect(Object.values(diffState(null, base)).every(Boolean)).toBe(true)
  })

  it('flags nothing for an identical copy', () => {
    expect(diffState(base, structuredClone(base))).toEqual(none)
  })

  it('remounts when the id or the entry URL changes, or to/from null', () => {
    expect(diffState(base, { ...base, wallpaper: wp('builtin-b') }).wallpaper).toBe(true)
    expect(diffState(base, { ...base, wallpaper: wp('builtin-a', 'b.glsl') }).wallpaper).toBe(true)
    expect(diffState(base, { ...base, wallpaper: null }).wallpaper).toBe(true)
    expect(diffState({ ...base, wallpaper: null }, { ...base, wallpaper: null }).wallpaper).toBe(false)
  })

  it('flags individual settings', () => {
    expect(diffState(base, { ...base, paused: true })).toEqual({ ...none, paused: true })
    expect(diffState(base, { ...base, fit: 'contain' })).toEqual({ ...none, fit: true })
    expect(diffState(base, { ...base, fpsLimit: 30 })).toEqual({ ...none, fpsLimit: true })
    expect(diffState(base, { ...base, volume: 0.5 })).toEqual({ ...none, volume: true })
  })

  it('compares values shallowly, including added and removed keys', () => {
    expect(diffState(base, { ...base, values: { speed: 2, tint: '#fff' } }).values).toBe(true)
    expect(diffState(base, { ...base, values: { speed: 1 } }).values).toBe(true)
    expect(diffState(base, { ...base, values: { speed: 1, tint: '#fff', x: 0 } }).values).toBe(true)
    expect(diffState(base, { ...base, values: { tint: '#fff', speed: 1 } }).values).toBe(false)
  })
})
