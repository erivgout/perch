/**
 * Contracts between main-process modules. Each module exports a factory that returns one of
 * these interfaces; `src/main/index.ts` wires them together. Types only.
 *
 *   src/main/native/index.ts     -> loadNative(): NativeApi
 *                                   createDesktopWatcher(native, intervalMs?): DesktopWatcher
 *   src/main/core/settings.ts    -> createSettingsStore(userDataDir): SettingsStore
 *   src/main/library/index.ts    -> createLibrary(options): Library
 *                                   registerSchemes(): void            (call before app ready)
 *                                   installProtocolHandlers(library): void (call after app ready)
 *   src/main/wallpaper/index.ts  -> createWallpaperManager(deps): WallpaperManager
 *   src/main/mate/index.ts       -> createMateManager(deps): MateManager
 */
import type {
  DeepPartial,
  MateCommand,
  MateInfo,
  Point,
  PropertyValues,
  Rect,
  RuntimeStatus,
  Settings,
  WallpaperInfo
} from '@shared/types'

export type Unsubscribe = () => void

// ---------------------------------------------------------------------------
// Native (Win32 via koffi)
// ---------------------------------------------------------------------------

export interface NativeWindowInfo {
  /** HWND as a decimal string. */
  hwnd: string
  title: string
  className: string
  pid: number
  /** Visible bounds in PHYSICAL screen pixels (DWM extended frame bounds, no invisible resize border). */
  rect: Rect
  maximized: boolean
  /** Covers the whole monitor it is on (borderless or exclusive fullscreen). */
  fullscreen: boolean
  foreground: boolean
  topmost: boolean
}

export interface NativeApi {
  /**
   * Put a top-level window behind the desktop icons (child of the shell's WorkerW) and move it to
   * `rect`, given in PHYSICAL screen pixels. Idempotent: calling it again re-attaches if the
   * shell was restarted and re-applies the bounds. Returns false if the desktop could not be found.
   * `hwnd` is `BrowserWindow.getNativeWindowHandle()`.
   */
  attachToDesktop(hwnd: Buffer, rect: Rect): boolean
  /** Undo attachToDesktop (window becomes top-level again). Safe to call if not attached. */
  detachFromDesktop(hwnd: Buffer): void
  /** Ask the shell to repaint the static wallpaper (call after the last wallpaper window is gone). */
  refreshDesktop(): void
  /**
   * Visible, non-minimized, non-cloaked top-level application windows, front-most first.
   * Excludes the shell's own desktop/taskbar windows (Progman, WorkerW, Shell_TrayWnd, ...),
   * tool windows with no size, and anything fully transparent / click-through-layered that the
   * user would not think of as a window.
   */
  listWindows(): NativeWindowInfo[]
  /** True if the window directly under the cursor is the desktop (icons / wallpaper). */
  isCursorOverDesktop(): boolean
  /** Bitmask of pressed mouse buttons: 1 = left, 2 = right, 4 = middle. */
  getMouseButtons(): number
  /** Cursor position in PHYSICAL screen pixels. */
  getCursorPos(): Point
}

/** Polls `native.listWindows()` on a timer while it has subscribers. */
export interface DesktopWatcher {
  /** Latest snapshot (empty before the first poll). */
  getWindows(): NativeWindowInfo[]
  /** Subscribing starts polling; the last unsubscribe stops it. */
  subscribe(cb: (windows: NativeWindowInfo[]) => void): Unsubscribe
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export interface SettingsStore {
  get(): Settings
  /** Deep-merge, sanitize (clamp numbers, drop unknown keys), persist, notify. Returns the result. */
  update(patch: DeepPartial<Settings>): Settings
  /**
   * Replace a record-valued setting wholesale (deep-merge cannot delete keys).
   * Used for `wallpaper.assignments` and `wallpaper.propertyValues`.
   */
  replace(mutate: (draft: Settings) => void): Settings
  onChange(cb: (settings: Settings, previous: Settings) => void): Unsubscribe
}

// ---------------------------------------------------------------------------
// Library (wallpapers + mates on disk)
// ---------------------------------------------------------------------------

export interface LibraryOptions {
  /** Read-only content shipped with the app: `<dir>/wallpapers/<slug>/`, `<dir>/mates/<slug>/`, `<dir>/sdk/`. */
  resourcesDir: string
  /** Writable: `<dir>/wallpapers/<slug>/`, `<dir>/mates/<slug>/`, `<dir>/previews/<id>.png`. */
  userDir: string
}

export interface Library {
  /** (Re)scan disk. Must be awaited once before use. */
  refresh(): Promise<void>
  onChange(cb: () => void): Unsubscribe

  listWallpapers(): WallpaperInfo[]
  getWallpaper(id: string): WallpaperInfo | null
  /** Absolute folder of a wallpaper, or null if unknown. */
  wallpaperRoot(id: string): string | null
  /** Manifest defaults overlaid with valid overrides (invalid / unknown keys are dropped). */
  resolveValues(id: string, overrides: PropertyValues | undefined): PropertyValues
  /** Copy a video/image file into the user library as a new wallpaper. */
  importWallpaperFile(filePath: string): Promise<WallpaperInfo>
  /** Copy a wallpaper folder (wallpaper.json, or a bare index.html) into the user library. */
  importWallpaperFolder(dirPath: string): Promise<WallpaperInfo>
  /** Delete a user wallpaper. Rejects for built-ins / unknown ids. */
  removeWallpaper(id: string): Promise<void>
  /** Store an auto-captured preview for a wallpaper that has none of its own. */
  setCapturedPreview(id: string, png: Buffer): Promise<void>

  listMates(): MateInfo[]
  getMate(id: string): MateInfo | null
  mateRoot(id: string): string | null
  /** Copy a .vrm file into the user library as a new mate. */
  importMate(filePath: string): Promise<MateInfo>
  removeMate(id: string): Promise<void>
}

// ---------------------------------------------------------------------------
// Wallpaper manager (one window per display, behind the icons)
// ---------------------------------------------------------------------------

export interface ManagerDeps {
  native: NativeApi
  watcher: DesktopWatcher
  settings: SettingsStore
  library: Library
}

export type WallpaperRuntime = Pick<RuntimeStatus, 'userPaused' | 'displays' | 'desktopAttached' | 'lastError'>

export interface WallpaperManager {
  /** Create windows for the current displays and start reacting to settings/display/library changes. */
  start(): void
  /** Close every wallpaper window and restore the static desktop wallpaper. */
  dispose(): void
  getRuntime(): WallpaperRuntime
  onRuntimeChanged(cb: () => void): Unsubscribe
  setUserPaused(paused: boolean): void
  /** Advance every display to the next wallpaper (rotation order from settings). */
  next(): void
}

// ---------------------------------------------------------------------------
// Mate manager (transparent click-through overlay on one display)
// ---------------------------------------------------------------------------

export interface MateManagerDeps extends ManagerDeps {
  /** Called when the user picks "Open Perch" in the mate's right-click menu. */
  openControlPanel(): void
}

export interface MateManager {
  start(): void
  dispose(): void
  sendCommand(command: MateCommand): void
}
