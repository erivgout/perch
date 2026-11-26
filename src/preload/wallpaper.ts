import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type Unsubscribe, type WallpaperHostApi } from '@shared/ipc'

function subscribe<T>(channel: string, cb: (value: T) => void): Unsubscribe {
  const listener = (_event: IpcRendererEvent, value: T): void => cb(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: WallpaperHostApi = {
  ready: () => ipcRenderer.send(IPC.wallpaperReady),
  onState: (cb) => subscribe(IPC.wallpaperState, cb),
  onPointer: (cb) => subscribe(IPC.wallpaperPointer, cb),
  reportError: (message) => ipcRenderer.send(IPC.wallpaperError, String(message))
}

contextBridge.exposeInMainWorld('perchWallpaper', api)
