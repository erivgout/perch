import type { ControlApi, MateHostApi, WallpaperHostApi } from '@shared/ipc'

declare global {
  interface Window {
    /** Control panel only. */
    perch: ControlApi
    /** Wallpaper host page only. */
    perchWallpaper: WallpaperHostApi
    /** Mate overlay page only. */
    perchMate: MateHostApi
  }
}

export {}
