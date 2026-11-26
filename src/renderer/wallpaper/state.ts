import type { PropertyValues, WallpaperHostState } from '@shared/types'

export interface StateChanges {
  /** The player must be replaced. */
  wallpaper: boolean
  values: boolean
  paused: boolean
  fit: boolean
  fpsLimit: boolean
  volume: boolean
}

function sameValues(a: PropertyValues, b: PropertyValues): boolean {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => k in b && a[k] === b[k])
}

export function diffState(prev: WallpaperHostState | null, next: WallpaperHostState): StateChanges {
  if (!prev) {
    return { wallpaper: true, values: true, paused: true, fit: true, fpsLimit: true, volume: true }
  }
  return {
    wallpaper: prev.wallpaper?.id !== next.wallpaper?.id || prev.wallpaper?.entryUrl !== next.wallpaper?.entryUrl,
    values: !sameValues(prev.values, next.values),
    paused: prev.paused !== next.paused,
    fit: prev.fit !== next.fit,
    fpsLimit: prev.fpsLimit !== next.fpsLimit,
    volume: prev.volume !== next.volume
  }
}
