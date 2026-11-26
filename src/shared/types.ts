/**
 * Shared data model for Perch. Imported by main, preload and every renderer.
 * This file is the cross-module contract: types only, no runtime code.
 */

export interface Point {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export type DeepPartial<T> = T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T

// ---------------------------------------------------------------------------
// Wallpapers
// ---------------------------------------------------------------------------

/**
 * - `web`:    `entry` is an HTML file, shown in a sandboxed iframe. May load `/__perch/sdk.js`.
 * - `video`:  `entry` is a video file (mp4/webm/mkv/mov), looped.
 * - `image`:  `entry` is an image file (png/jpg/webp/gif/avif).
 * - `shader`: `entry` is a Shadertoy-style GLSL fragment shader (`mainImage`).
 */
export type WallpaperType = 'web' | 'video' | 'image' | 'shader'

/** A user-tweakable wallpaper option, declared in `wallpaper.json`. */
export type PropertyDef =
  | { type: 'color'; label: string; default: string } // "#rrggbb"
  | { type: 'slider'; label: string; default: number; min: number; max: number; step?: number }
  | { type: 'bool'; label: string; default: boolean }
  | { type: 'select'; label: string; default: string; options: { value: string; label: string }[] }
  | { type: 'text'; label: string; default: string }

export type PropertyValue = string | number | boolean
export type PropertyValues = Record<string, PropertyValue>

/** Contents of `<wallpaper folder>/wallpaper.json`. */
export interface WallpaperManifest {
  name: string
  author?: string
  description?: string
  version?: string
  type: WallpaperType
  /** Path relative to the wallpaper folder. */
  entry: string
  /** Optional preview image, relative to the wallpaper folder. */
  preview?: string
  /** True if the wallpaper wants the system-audio spectrum. */
  audio?: boolean
  properties?: Record<string, PropertyDef>
}

/**
 * A wallpaper known to the library.
 *
 * `id` is `builtin-<slug>` or `user-<slug>` where slug matches `[a-z0-9][a-z0-9-]*`.
 * Its files are served from an origin of its own, `perch-wp://<id>.<tag>/`; use `entryUrl`, never build one.
 */
export interface WallpaperInfo {
  id: string
  source: 'builtin' | 'user'
  manifest: WallpaperManifest
  /** URL of the manifest's `entry` on the wallpaper's origin. */
  entryUrl: string
  /** URL of a preview image (manifest preview or an auto-captured one), or null. */
  previewUrl: string | null
}

export type FitMode = 'cover' | 'contain' | 'stretch' | 'center'

// ---------------------------------------------------------------------------
// Mates
// ---------------------------------------------------------------------------

/** Contents of `<mate folder>/mate.json`. */
export interface MateManifest {
  name: string
  author?: string
  description?: string
  /** `procedural`: drawn by a built-in renderer (`renderer`). `vrm`: a 3D VRM model (`entry`). */
  kind: 'procedural' | 'vrm'
  /** For `procedural`: id of the built-in renderer, e.g. "bird". */
  renderer?: string
  /** For `vrm`: model file relative to the mate folder. */
  entry?: string
  preview?: string
}

/** `id` is `builtin-<slug>` or `user-<slug>`; assets are served from `perch-mate://<id>.<tag>/`. */
export interface MateInfo {
  id: string
  source: 'builtin' | 'user'
  manifest: MateManifest
  /** URL of the manifest's `entry` for vrm mates, otherwise null. */
  entryUrl: string | null
  previewUrl: string | null
}

export type MateCommand =
  | { type: 'comeHere' } // walk/jump towards the cursor
  | { type: 'sleep' }
  | { type: 'wake' }
  | { type: 'say'; text: string }
  | { type: 'reset' } // drop back in from the top of the screen

// ---------------------------------------------------------------------------
// Settings (persisted as JSON in userData/settings.json)
// ---------------------------------------------------------------------------

export interface WallpaperSettings {
  /** Master switch for live wallpapers. */
  enabled: boolean
  /** displayKey -> wallpaperId. Displays without an entry use `defaultWallpaperId`. */
  assignments: Record<string, string>
  defaultWallpaperId: string | null
  /** wallpaperId -> user-chosen property values (only overrides; defaults come from the manifest). */
  propertyValues: Record<string, PropertyValues>
  /** How image/video wallpapers fill the display. */
  fit: FitMode
  /** Max frames per second for wallpapers. 0 = uncapped (display refresh rate). */
  fpsLimit: number
  /** 0..1 volume for video wallpapers. 0 = muted. */
  volume: number
  /** Feed the system-audio spectrum to wallpapers that ask for it. */
  audioReactive: boolean
  /** Feed cursor position / clicks on the desktop to wallpapers. */
  interactive: boolean
  pauseOnFullscreen: boolean
  pauseOnMaximized: boolean
  pauseOnBattery: boolean
  rotation: {
    enabled: boolean
    intervalMinutes: number
    order: 'sequential' | 'shuffle'
  }
}

export interface MateSettings {
  enabled: boolean
  mateId: string
  /** Display the mate lives on. null = primary display. */
  displayKey: string | null
  /** Size multiplier, 0.5..2. */
  scale: number
  /** How lively the mate is, 0 (calm, sits a lot) .. 1 (always on the move). */
  activity: number
  /** Wander around on its own. */
  roam: boolean
  /** Stand/walk on top of open windows, not just the taskbar. */
  perchOnWindows: boolean
  /** Turn its head / eyes towards the cursor. */
  followCursor: boolean
  /** Occasional speech bubbles. */
  speech: boolean
  /** Hide while a fullscreen app is in front. */
  hideOnFullscreen: boolean
}

export interface GeneralSettings {
  launchAtStartup: boolean
  /** Start in the tray without opening the control panel. */
  startMinimized: boolean
}

export interface Settings {
  version: 1
  general: GeneralSettings
  wallpaper: WallpaperSettings
  mate: MateSettings
}

// ---------------------------------------------------------------------------
// App state shown in the control panel
// ---------------------------------------------------------------------------

export interface DisplayInfo {
  /** Stable-ish identifier: `String(electronDisplay.id)`. */
  key: string
  label: string
  /** DIP bounds in the virtual desktop. */
  bounds: Rect
  primary: boolean
  scaleFactor: number
}

export type PauseReason = 'user' | 'fullscreen' | 'maximized' | 'battery' | 'locked'

export interface DisplayRuntime {
  wallpaperId: string | null
  paused: boolean
  pauseReason: PauseReason | null
}

export interface RuntimeStatus {
  /** The user paused wallpapers from the tray / control panel. */
  userPaused: boolean
  /** displayKey -> what is running there. */
  displays: Record<string, DisplayRuntime>
  /** False if Perch could not get behind the desktop icons (wallpapers are not shown). */
  desktopAttached: boolean
  /** Last non-fatal problem worth showing to the user, or null. */
  lastError: string | null
}

export interface AppState {
  settings: Settings
  wallpapers: WallpaperInfo[]
  mates: MateInfo[]
  displays: DisplayInfo[]
  runtime: RuntimeStatus
  appVersion: string
}

// ---------------------------------------------------------------------------
// Wallpaper host page (src/renderer/wallpaper)
// ---------------------------------------------------------------------------

/** Everything the wallpaper host page needs; re-sent in full whenever any part changes. */
export interface WallpaperHostState {
  wallpaper: WallpaperInfo | null
  /** Manifest defaults merged with the user's overrides. */
  values: PropertyValues
  paused: boolean
  fit: FitMode
  fpsLimit: number
  volume: number
  /** True only if the setting is on AND the wallpaper's manifest asks for audio. */
  audio: boolean
}

export interface PointerState {
  /** CSS px relative to the wallpaper's top-left. */
  x: number
  y: number
  /** Bitmask: 1 = left, 2 = right, 4 = middle. Only set while the cursor is over the bare desktop. */
  buttons: number
  /** True while the cursor is over this display AND directly over the desktop (no window in between). */
  overDesktop: boolean
}

// ---------------------------------------------------------------------------
// Mate overlay page (src/renderer/mate)
// ---------------------------------------------------------------------------

export interface MateHostState {
  mate: MateInfo
  settings: MateSettings
  /** False while hidden (fullscreen app, disabled); the page should stop simulating/rendering. */
  active: boolean
}

/** A top-level window the mate can stand on. Coordinates are overlay-local CSS px. */
export interface MateWindow {
  /** Opaque stable id for the window (its HWND as a string). */
  id: string
  rect: Rect
  maximized: boolean
  fullscreen: boolean
  foreground: boolean
}

/** Sent to the mate page ~10x per second while active. All coordinates are overlay-local CSS px. */
export interface MateEnvironment {
  /** Overlay size == the display's full bounds. */
  size: Size
  /** The display's work area (excludes the taskbar). `workArea.y + workArea.height` is the floor. */
  workArea: Rect
  /** Visible, non-minimized top-level windows intersecting this display, front-most first. */
  windows: MateWindow[]
  /** Cursor position; may lie outside the overlay. */
  cursor: Point
}
