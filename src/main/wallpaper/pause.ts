import type { PauseReason, WallpaperSettings } from '@shared/types'
import type { NativeWindowInfo } from '../contracts'
import { displayOfWindow, type PhysicalDisplay } from './geometry'

export interface PauseInput {
  userPaused: boolean
  locked: boolean
  onBattery: boolean
  settings: Pick<WallpaperSettings, 'pauseOnFullscreen' | 'pauseOnMaximized' | 'pauseOnBattery'>
  displays: readonly PhysicalDisplay[]
  windows: readonly NativeWindowInfo[]
  /** Windows of this process (the mate overlay) never pause wallpapers. */
  ownPid: number
}

/** displayKey -> why that display's wallpaper is paused (highest priority first), or null. */
export function pauseReasons(input: PauseInput): Record<string, PauseReason | null> {
  const { settings } = input
  const fullscreen = new Set<string>()
  const maximized = new Set<string>()
  for (const w of input.windows) {
    if (w.pid === input.ownPid || (!w.fullscreen && !w.maximized)) continue
    const key = displayOfWindow(input.displays, w.rect)
    if (key === null) continue
    if (w.fullscreen) fullscreen.add(key)
    if (w.maximized) maximized.add(key)
  }
  const result: Record<string, PauseReason | null> = {}
  for (const { key } of input.displays) {
    result[key] = input.userPaused
      ? 'user'
      : input.locked
        ? 'locked'
        : settings.pauseOnFullscreen && fullscreen.has(key)
          ? 'fullscreen'
          : settings.pauseOnMaximized && maximized.has(key)
            ? 'maximized'
            : settings.pauseOnBattery && input.onBattery
              ? 'battery'
              : null
  }
  return result
}
