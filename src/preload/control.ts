import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type ControlApi } from '@shared/ipc'
import type { AppState } from '@shared/types'

const api: ControlApi = {
  getState: () => ipcRenderer.invoke(IPC.getState),
  onStateChanged: (cb) => {
    const listener = (_event: IpcRendererEvent, state: AppState) => cb(state)
    ipcRenderer.on(IPC.stateChanged, listener)
    return () => {
      ipcRenderer.removeListener(IPC.stateChanged, listener)
    }
  },
  updateSettings: (patch) => ipcRenderer.invoke(IPC.updateSettings, patch),
  setWallpaper: (displayKey, wallpaperId) => ipcRenderer.invoke(IPC.setWallpaper, displayKey, wallpaperId),
  setWallpaperProperty: (wallpaperId, key, value) =>
    ipcRenderer.invoke(IPC.setWallpaperProperty, wallpaperId, key, value),
  resetWallpaperProperties: (wallpaperId) => ipcRenderer.invoke(IPC.resetWallpaperProperties, wallpaperId),
  importWallpaperFile: () => ipcRenderer.invoke(IPC.importWallpaperFile),
  importWallpaperFolder: () => ipcRenderer.invoke(IPC.importWallpaperFolder),
  removeWallpaper: (wallpaperId) => ipcRenderer.invoke(IPC.removeWallpaper, wallpaperId),
  revealWallpaper: (wallpaperId) => ipcRenderer.invoke(IPC.revealWallpaper, wallpaperId),
  nextWallpaper: () => ipcRenderer.invoke(IPC.nextWallpaper),
  setPaused: (paused) => ipcRenderer.invoke(IPC.setPaused, paused),
  importMate: () => ipcRenderer.invoke(IPC.importMate),
  removeMate: (mateId) => ipcRenderer.invoke(IPC.removeMate, mateId),
  mateCommand: (command) => ipcRenderer.invoke(IPC.mateCommand, command),
  windowAction: (action) => ipcRenderer.invoke(IPC.windowAction, action)
}

contextBridge.exposeInMainWorld('perch', api)
