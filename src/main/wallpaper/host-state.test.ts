import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@shared/defaults'
import type { WallpaperInfo } from '@shared/types'
import { buildHostState, buildPointer, samePointer, wallpaperIdFor } from './host-state'

const ws = DEFAULT_SETTINGS.wallpaper

function info(audio?: boolean): WallpaperInfo {
  return {
    id: 'builtin-x',
    source: 'builtin',
    entryUrl: 'perch-wp://builtin-x/index.html',
    previewUrl: null,
    manifest: { name: 'X', type: 'web', entry: 'index.html', audio }
  }
}

describe('host state', () => {
  it('picks the assignment, else the default', () => {
    const s = { ...ws, assignments: { '2': 'user-b' }, defaultWallpaperId: 'builtin-a' }
    expect(wallpaperIdFor(s, '2')).toBe('user-b')
    expect(wallpaperIdFor(s, '1')).toBe('builtin-a')
    expect(wallpaperIdFor({ ...s, defaultWallpaperId: null }, '1')).toBeNull()
  })

  it('copies display settings and gates audio on setting and manifest', () => {
    const s = { ...ws, fit: 'contain' as const, fpsLimit: 30, volume: 0.5, audioReactive: true }
    expect(buildHostState(info(true), { k: 1 }, true, s)).toEqual({
      wallpaper: info(true),
      values: { k: 1 },
      paused: true,
      fit: 'contain',
      fpsLimit: 30,
      volume: 0.5,
      audio: true
    })
    expect(buildHostState(info(), {}, false, s).audio).toBe(false)
    expect(buildHostState(info(true), {}, false, { ...s, audioReactive: false }).audio).toBe(false)
    expect(buildHostState(null, {}, false, s).audio).toBe(false)
  })

  it('converts the cursor to display-local CSS px', () => {
    const rect = { x: 2560, y: -200, width: 3840, height: 2160 }
    expect(buildPointer({ x: 2660, y: 100 }, rect, 2, true, 1)).toEqual({ x: 50, y: 150, buttons: 1, overDesktop: true })
  })

  it('compares pointer states', () => {
    const p = { x: 1, y: 2, buttons: 0, overDesktop: true }
    expect(samePointer(null, p)).toBe(false)
    expect(samePointer({ ...p }, p)).toBe(true)
    expect(samePointer({ ...p, buttons: 1 }, p)).toBe(false)
  })
})
