/**
 * IPC contract. Channel names plus the API each preload exposes on `window`.
 *
 * - control panel   -> `window.perch: ControlApi`            (src/preload/control.ts)
 * - wallpaper host  -> `window.perchWallpaper: WallpaperHostApi` (src/preload/wallpaper.ts)
 * - mate overlay    -> `window.perchMate: MateHostApi`       (src/preload/mate.ts)
 *
 * Request/response calls use `ipcRenderer.invoke` / `ipcMain.handle`.
 * Pushes from main use `webContents.send`. One-way renderer->main uses `ipcRenderer.send`.
 */
import type {
  AppState,
  DeepPartial,
  MateCommand,
  MateEnvironment,
  MateHostState,
  MateInfo,
  PointerState,
  PropertyValue,
  Settings,
  WallpaperHostState,
  WallpaperInfo
} from './types'

export const IPC = {
  // control panel: invoke
  getState: 'control:get-state',
  updateSettings: 'control:update-settings',
  setWallpaper: 'control:set-wallpaper',
  setWallpaperProperty: 'control:set-wallpaper-property',
  resetWallpaperProperties: 'control:reset-wallpaper-properties',
  importWallpaperFile: 'control:import-wallpaper-file',
  importWallpaperFolder: 'control:import-wallpaper-folder',
  removeWallpaper: 'control:remove-wallpaper',
  revealWallpaper: 'control:reveal-wallpaper',
  nextWallpaper: 'control:next-wallpaper',
  setPaused: 'control:set-paused',
  importMate: 'control:import-mate',
  removeMate: 'control:remove-mate',
  mateCommand: 'control:mate-command',
  windowAction: 'control:window-action',
  // control panel: push
  stateChanged: 'control:state-changed',

  // wallpaper host: renderer -> main (send)
  wallpaperReady: 'wallpaper:ready',
  wallpaperError: 'wallpaper:error',
  // wallpaper host: push
  wallpaperState: 'wallpaper:state',
  wallpaperPointer: 'wallpaper:pointer',

  // mate overlay: renderer -> main (send)
  mateReady: 'mate:ready',
  mateSetInteractive: 'mate:set-interactive',
  mateContextMenu: 'mate:context-menu',
  mateError: 'mate:error',
  // mate overlay: push
  mateState: 'mate:state',
  mateEnvironment: 'mate:environment',
  mateCommandPush: 'mate:command'
} as const

export type Unsubscribe = () => void

/** `window.perch` in the control panel. */
export interface ControlApi {
  getState(): Promise<AppState>
  /** Fired after anything in AppState changes. */
  onStateChanged(cb: (state: AppState) => void): Unsubscribe
  /** Deep-merges the patch into the settings, validates, persists and applies it. */
  updateSettings(patch: DeepPartial<Settings>): Promise<void>
  /** Assign a wallpaper to one display, or to every display with `'all'`. `null` clears it. */
  setWallpaper(displayKey: string | 'all', wallpaperId: string | null): Promise<void>
  setWallpaperProperty(wallpaperId: string, key: string, value: PropertyValue): Promise<void>
  resetWallpaperProperties(wallpaperId: string): Promise<void>
  /** Opens a file picker for a video or image and adds it to the library. null if cancelled. */
  importWallpaperFile(): Promise<WallpaperInfo | null>
  /** Opens a folder picker for a wallpaper folder (wallpaper.json or index.html). null if cancelled. */
  importWallpaperFolder(): Promise<WallpaperInfo | null>
  /** Removes a user wallpaper from the library (built-ins cannot be removed). */
  removeWallpaper(wallpaperId: string): Promise<void>
  /** Shows the wallpaper's folder in Explorer. */
  revealWallpaper(wallpaperId: string): Promise<void>
  /** Advance every display to the next wallpaper in the rotation order. */
  nextWallpaper(): Promise<void>
  setPaused(paused: boolean): Promise<void>
  /** Opens a file picker for a .vrm model and adds it as a mate. null if cancelled. */
  importMate(): Promise<MateInfo | null>
  removeMate(mateId: string): Promise<void>
  mateCommand(command: MateCommand): Promise<void>
  /** The control panel is frameless; these drive its custom title bar. */
  windowAction(action: 'minimize' | 'close'): Promise<void>
}

/** `window.perchWallpaper` in the wallpaper host page. */
export interface WallpaperHostApi {
  /** Tell main the page is listening; main answers with the current state. */
  ready(): void
  onState(cb: (state: WallpaperHostState) => void): Unsubscribe
  /** Up to 60x/s while `interactive` is on and the cursor is on this display. */
  onPointer(cb: (pointer: PointerState) => void): Unsubscribe
  reportError(message: string): void
}

/** `window.perchMate` in the mate overlay page. */
export interface MateHostApi {
  ready(): void
  onState(cb: (state: MateHostState) => void): Unsubscribe
  onEnvironment(cb: (env: MateEnvironment) => void): Unsubscribe
  onCommand(cb: (command: MateCommand) => void): Unsubscribe
  /**
   * The overlay is click-through by default (mouse moves are still forwarded to the page).
   * Call with `true` while the cursor is over the mate or a bubble so it can be clicked and
   * dragged, and `false` again as soon as it leaves. Keep it `true` for the whole of a drag.
   */
  setInteractive(interactive: boolean): void
  /** Ask main to pop up the mate's native right-click menu at the cursor. */
  showContextMenu(): void
  reportError(message: string): void
}
