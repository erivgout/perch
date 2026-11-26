import type { Settings } from './types'

export const DEFAULT_WALLPAPER_ID = 'builtin-aurora'
export const DEFAULT_MATE_ID = 'builtin-pip'

/** Wallpaper / mate ids: `builtin-<slug>` or `user-<slug>`. Also valid as a URL host. */
export const ID_PATTERN = /^(builtin|user)-[a-z0-9][a-z0-9-]*$/

export const WALLPAPER_SCHEME = 'perch-wp'
export const MATE_SCHEME = 'perch-mate'
/** Virtual path served on every wallpaper origin; web wallpapers load it with a script tag. */
export const SDK_PATH = '/__perch/sdk.js'

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  general: {
    launchAtStartup: false,
    startMinimized: false
  },
  wallpaper: {
    enabled: true,
    assignments: {},
    defaultWallpaperId: DEFAULT_WALLPAPER_ID,
    propertyValues: {},
    fit: 'cover',
    fpsLimit: 60,
    volume: 0,
    audioReactive: true,
    interactive: true,
    pauseOnFullscreen: true,
    pauseOnMaximized: false,
    pauseOnBattery: false,
    rotation: { enabled: false, intervalMinutes: 30, order: 'sequential' }
  },
  mate: {
    enabled: true,
    mateId: DEFAULT_MATE_ID,
    displayKey: null,
    scale: 1,
    activity: 0.5,
    roam: true,
    perchOnWindows: true,
    followCursor: true,
    speech: true,
    hideOnFullscreen: true
  }
}
