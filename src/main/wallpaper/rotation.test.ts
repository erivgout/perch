import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import type { WallpaperSettings } from '@shared/types'
import { advanceWallpapers, nextWallpaperId } from './rotation'

const ids = ['w1', 'w2', 'w3']

describe('nextWallpaperId', () => {
  it('walks library order and wraps', () => {
    expect(nextWallpaperId(ids, 'w1', 'sequential', Math.random)).toBe('w2')
    expect(nextWallpaperId(ids, 'w3', 'sequential', Math.random)).toBe('w1')
    expect(nextWallpaperId(ids, 'gone', 'sequential', Math.random)).toBe('w1')
    expect(nextWallpaperId(ids, null, 'sequential', Math.random)).toBe('w1')
    expect(nextWallpaperId([], 'w1', 'sequential', Math.random)).toBeNull()
  })

  it('shuffles to a different wallpaper', () => {
    expect(nextWallpaperId(ids, 'w1', 'shuffle', () => 0)).toBe('w2')
    expect(nextWallpaperId(ids, 'w1', 'shuffle', () => 0.99)).toBe('w3')
    expect(nextWallpaperId(ids, 'w2', 'shuffle', () => 0.5)).toBe('w3')
    expect(nextWallpaperId(['w1'], 'w1', 'shuffle', () => 0)).toBe('w1')
  })
})

describe('advanceWallpapers', () => {
  function settings(over: Partial<WallpaperSettings>): WallpaperSettings {
    return structuredClone({ ...DEFAULT_SETTINGS.wallpaper, ...over })
  }

  it('advances per-display assignments and the shared default once', () => {
    const s = settings({ assignments: { a: 'w3' }, defaultWallpaperId: 'w1' })
    advanceWallpapers(s, ['a', 'b', 'c'], ids, Math.random)
    expect(s.assignments).toEqual({ a: 'w1' })
    expect(s.defaultWallpaperId).toBe('w2')
  })

  it('leaves the default alone when every display has its own assignment', () => {
    const s = settings({ assignments: { a: 'w1', b: 'w2' }, defaultWallpaperId: 'w1' })
    advanceWallpapers(s, ['a', 'b'], ids, Math.random)
    expect(s.assignments).toEqual({ a: 'w2', b: 'w3' })
    expect(s.defaultWallpaperId).toBe('w1')
  })

  it('does nothing with an empty library', () => {
    const s = settings({ assignments: { a: 'w1' }, defaultWallpaperId: 'w1' })
    advanceWallpapers(s, ['a', 'b'], [], Math.random)
    expect(s.assignments).toEqual({ a: 'w1' })
    expect(s.defaultWallpaperId).toBe('w1')
  })
})
