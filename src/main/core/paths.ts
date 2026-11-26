import { join } from 'node:path'
import { app, type BrowserWindow } from 'electron'

export type PageName = 'control' | 'wallpaper' | 'mate'

/** Load one of the renderer pages (dev server in `npm run dev`, built files otherwise). */
export function loadPage(win: BrowserWindow, page: PageName): Promise<void> {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) return win.loadURL(`${devUrl}/${page}/index.html`)
  return win.loadFile(join(__dirname, `../renderer/${page}/index.html`))
}

/** Absolute path of a built preload script. */
export function preloadPath(page: PageName): string {
  return join(__dirname, `../preload/${page}.js`)
}

/** Read-only content shipped with the app (built-in wallpapers, mates, sdk, icons). */
export function resourcesDir(): string {
  return app.isPackaged ? process.resourcesPath : join(app.getAppPath(), 'resources')
}

/** Writable user library (imported wallpapers and mates, captured previews). */
export function userLibraryDir(): string {
  return join(app.getPath('userData'), 'library')
}
