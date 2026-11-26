import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, type MateHostApi, type Unsubscribe } from '@shared/ipc'

function listen<T>(channel: string, cb: (value: T) => void): Unsubscribe {
  const listener = (_e: IpcRendererEvent, value: T) => cb(value)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: MateHostApi = {
  ready: () => ipcRenderer.send(IPC.mateReady),
  onState: (cb) => listen(IPC.mateState, cb),
  onEnvironment: (cb) => listen(IPC.mateEnvironment, cb),
  onCommand: (cb) => listen(IPC.mateCommandPush, cb),
  setInteractive: (interactive) => ipcRenderer.send(IPC.mateSetInteractive, interactive),
  showContextMenu: () => ipcRenderer.send(IPC.mateContextMenu),
  reportError: (message) => ipcRenderer.send(IPC.mateError, message)
}

contextBridge.exposeInMainWorld('perchMate', api)
