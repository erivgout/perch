import { join } from 'node:path'
import { BrowserWindow, shell } from 'electron'
import { loadPage, preloadPath, resourcesDir } from './paths'

function openIfWeb(url: string): void {
  if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
}

/** The control panel. Closing it hides it to the tray unless the app is quitting. */
export function createControlWindow(isQuitting: () => boolean): BrowserWindow {
  const win = new BrowserWindow({
    title: 'Perch',
    width: 1120,
    height: 740,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    show: false,
    icon: join(resourcesDir(), 'icons', 'icon.png'),
    webPreferences: {
      preload: preloadPath('control'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.once('ready-to-show', () => win.show())
  win.on('close', (event) => {
    if (isQuitting()) return
    event.preventDefault()
    win.hide()
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    openIfWeb(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event) => {
    event.preventDefault()
    openIfWeb(event.url)
  })

  void loadPage(win, 'control')
  return win
}
