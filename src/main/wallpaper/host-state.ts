import type { Point, PointerState, PropertyValues, Rect, WallpaperHostState, WallpaperInfo, WallpaperSettings } from '@shared/types'

export function wallpaperIdFor(settings: WallpaperSettings, displayKey: string): string | null {
  return settings.assignments[displayKey] ?? settings.defaultWallpaperId
}

export function buildHostState(
  wallpaper: WallpaperInfo | null,
  values: PropertyValues,
  paused: boolean,
  settings: WallpaperSettings
): WallpaperHostState {
  return {
    wallpaper,
    values,
    paused,
    fit: settings.fit,
    fpsLimit: settings.fpsLimit,
    volume: settings.volume,
    audio: settings.audioReactive && wallpaper?.manifest.audio === true
  }
}

/** Cursor (physical px) relative to a display (physical rect), in that display's CSS px. */
export function buildPointer(
  cursor: Point,
  display: Rect,
  scaleFactor: number,
  overDesktop: boolean,
  buttons: number
): PointerState {
  return {
    x: (cursor.x - display.x) / scaleFactor,
    y: (cursor.y - display.y) / scaleFactor,
    buttons,
    overDesktop
  }
}

export function samePointer(a: PointerState | null, b: PointerState): boolean {
  return a !== null && a.x === b.x && a.y === b.y && a.buttons === b.buttons && a.overDesktop === b.overDesktop
}
