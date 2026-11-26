import { type BrowserWindow, dialog, ipcMain, screen, shell, type OpenDialogOptions } from 'electron'
import { DEFAULT_MATE_ID, DEFAULT_WALLPAPER_ID } from '@shared/defaults'
import { IPC } from '@shared/ipc'
import type { AppState, DeepPartial, MateInfo, Settings, WallpaperInfo } from '@shared/types'
import type { Library, MateManager, SettingsStore, WallpaperManager } from '../contracts'
import { fitsProperty, isObj, parseMateCommand } from './validate'

export interface ControlIpcDeps {
  settings: SettingsStore
  library: Library
  wallpaper: WallpaperManager | null
  mate: MateManager | null
  buildState(): AppState
  controlWindow(): BrowserWindow | null
}

const MEDIA_EXTENSIONS = ['mp4', 'webm', 'mkv', 'mov', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'avif']

/** Registers a handler for every `control:*` invoke channel. Only the control window may call them. */
export function registerControlIpc(deps: ControlIpcDeps): void {
  const { settings, library } = deps

  function handle(channel: string, fn: (...args: unknown[]) => unknown): void {
    ipcMain.handle(channel, (event, ...args) => {
      const win = deps.controlWindow()
      if (!win || event.sender !== win.webContents) throw new Error('Not allowed')
      return fn(...args)
    })
  }

  function wallpaperById(id: unknown): WallpaperInfo {
    const wp = typeof id === 'string' ? library.getWallpaper(id) : null
    if (!wp) throw new Error(`Unknown wallpaper: ${String(id)}`)
    return wp
  }

  function mateById(id: unknown): MateInfo {
    const mate = typeof id === 'string' ? library.getMate(id) : null
    if (!mate) throw new Error(`Unknown mate: ${String(id)}`)
    return mate
  }

  async function pickPath(options: OpenDialogOptions): Promise<string | null> {
    const win = deps.controlWindow()
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  }

  handle(IPC.getState, () => deps.buildState())

  handle(IPC.updateSettings, (patch) => {
    if (!isObj(patch)) throw new Error('Invalid settings patch')
    const p = patch as DeepPartial<Settings>
    if (p.mate?.mateId !== undefined) mateById(p.mate.mateId)
    if (p.wallpaper?.defaultWallpaperId != null) wallpaperById(p.wallpaper.defaultWallpaperId)
    for (const id of Object.values(p.wallpaper?.assignments ?? {})) wallpaperById(id)
    settings.update(p)
  })

  handle(IPC.setWallpaper, (displayKey, wallpaperId) => {
    if (wallpaperId !== null) wallpaperById(wallpaperId)
    const id = wallpaperId as string | null
    if (displayKey === 'all') {
      settings.replace((d) => {
        d.wallpaper.assignments = {}
        d.wallpaper.defaultWallpaperId = id
      })
      return
    }
    if (typeof displayKey !== 'string' || !screen.getAllDisplays().some((d) => String(d.id) === displayKey)) {
      throw new Error(`Unknown display: ${String(displayKey)}`)
    }
    settings.replace((d) => {
      if (id === null) delete d.wallpaper.assignments[displayKey]
      else d.wallpaper.assignments[displayKey] = id
    })
  })

  handle(IPC.setWallpaperProperty, (wallpaperId, key, value) => {
    const wp = wallpaperById(wallpaperId)
    const props = wp.manifest.properties ?? {}
    if (typeof key !== 'string' || !Object.hasOwn(props, key)) throw new Error(`Unknown property: ${String(key)}`)
    if (!fitsProperty(props[key], value)) throw new Error(`Invalid value for ${key}`)
    settings.replace((d) => {
      d.wallpaper.propertyValues[wp.id] = { ...d.wallpaper.propertyValues[wp.id], [key]: value }
    })
  })

  handle(IPC.resetWallpaperProperties, (wallpaperId) => {
    const { id } = wallpaperById(wallpaperId)
    settings.replace((d) => {
      delete d.wallpaper.propertyValues[id]
    })
  })

  handle(IPC.importWallpaperFile, async () => {
    const path = await pickPath({
      title: 'Import a video or image',
      properties: ['openFile'],
      filters: [{ name: 'Videos and images', extensions: MEDIA_EXTENSIONS }]
    })
    return path === null ? null : library.importWallpaperFile(path)
  })

  handle(IPC.importWallpaperFolder, async () => {
    const path = await pickPath({ title: 'Import a wallpaper folder', properties: ['openDirectory'] })
    return path === null ? null : library.importWallpaperFolder(path)
  })

  handle(IPC.removeWallpaper, async (wallpaperId) => {
    const { id, source } = wallpaperById(wallpaperId)
    if (source !== 'user') throw new Error('Built-in wallpapers cannot be removed')
    // Move every display off the wallpaper first so its files are no longer in use.
    settings.replace((d) => {
      const wp = d.wallpaper
      delete wp.propertyValues[id]
      for (const [key, assigned] of Object.entries(wp.assignments)) if (assigned === id) delete wp.assignments[key]
      if (wp.defaultWallpaperId === id) wp.defaultWallpaperId = DEFAULT_WALLPAPER_ID
    })
    await library.removeWallpaper(id)
  })

  handle(IPC.revealWallpaper, async (wallpaperId) => {
    const root = library.wallpaperRoot(wallpaperById(wallpaperId).id)
    if (!root) throw new Error('Wallpaper folder not found')
    const error = await shell.openPath(root)
    if (error) throw new Error(error)
  })

  handle(IPC.nextWallpaper, () => deps.wallpaper?.next())

  handle(IPC.setPaused, (paused) => {
    if (typeof paused !== 'boolean') throw new Error('Invalid paused flag')
    deps.wallpaper?.setUserPaused(paused)
  })

  handle(IPC.importMate, async () => {
    const path = await pickPath({
      title: 'Import a VRM model',
      properties: ['openFile'],
      filters: [{ name: 'VRM models', extensions: ['vrm'] }]
    })
    return path === null ? null : library.importMate(path)
  })

  handle(IPC.removeMate, async (mateId) => {
    const { id, source } = mateById(mateId)
    if (source !== 'user') throw new Error('Built-in mates cannot be removed')
    if (settings.get().mate.mateId === id) settings.update({ mate: { mateId: DEFAULT_MATE_ID } })
    await library.removeMate(id)
  })

  handle(IPC.mateCommand, (command) => deps.mate?.sendCommand(parseMateCommand(command)))

  handle(IPC.windowAction, (action) => {
    const win = deps.controlWindow()
    if (action === 'minimize') win?.minimize()
    else if (action === 'close') win?.close()
    else throw new Error(`Invalid window action: ${String(action)}`)
  })
}
