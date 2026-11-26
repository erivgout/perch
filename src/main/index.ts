import { app, dialog, screen, session, type BrowserWindow } from 'electron'
import { IPC } from '@shared/ipc'
import type { AppState, DisplayInfo, RuntimeStatus } from '@shared/types'
import type { ManagerDeps, MateManager, WallpaperManager } from './contracts'
import { createControlWindow } from './core/controlWindow'
import { registerControlIpc } from './core/ipc'
import { resourcesDir, userLibraryDir } from './core/paths'
import { createSettingsStore } from './core/settings'
import { createTray } from './core/tray'
import { createLibrary, installProtocolHandlers, registerSchemes } from './library'
import { createMateManager } from './mate'
import { createWallpaperManager } from './wallpaper'

const HIDDEN_FLAG = '--hidden'

let quitting = false

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function displayInfos(): DisplayInfo[] {
  const primaryId = screen.getPrimaryDisplay().id
  return screen.getAllDisplays().map((d, i) => ({
    key: String(d.id),
    label: d.label || `Display ${i + 1}`,
    bounds: { ...d.bounds },
    primary: d.id === primaryId,
    scaleFactor: d.scaleFactor
  }))
}

function applyLaunchAtStartup(openAtLogin: boolean): void {
  // In dev this would register the bare electron.exe as a login item.
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin, args: [HIDDEN_FLAG] })
}

/** Brings the whole app up; resolves with a function that opens the control panel. */
async function start(): Promise<() => void> {
  // Deny everything except screen capture, which audio-reactive wallpapers need for system audio.
  // Third-party wallpaper content only ever runs in sub-frames, so only main frames (our own pages)
  // qualify; which of those may actually capture is decided by the wallpaper manager's handler.
  const allowed = (permission: string, isMainFrame: boolean): boolean => permission === 'display-capture' && isMainFrame
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) =>
    callback(allowed(permission, details.isMainFrame))
  )
  session.defaultSession.setPermissionCheckHandler((_wc, permission, _origin, details) =>
    allowed(permission, details.isMainFrame)
  )

  const settings = createSettingsStore(app.getPath('userData'))
  const library = createLibrary({ resourcesDir: resourcesDir(), userDir: userLibraryDir() })
  await library.refresh()
  installProtocolHandlers(library)

  let controlWin: BrowserWindow | null = null
  const controlWindow = () => (controlWin && !controlWin.isDestroyed() ? controlWin : null)

  function showControl(): void {
    const win = controlWindow()
    if (!win) {
      controlWin = createControlWindow(() => quitting) // shows itself when ready
      return
    }
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }

  let deps: ManagerDeps | null = null
  let nativeError: string | null = null
  try {
    // Imported lazily so a broken koffi binary lands in this catch instead of crashing main.
    const { createDesktopWatcher, loadNative } = await import('./native')
    const native = loadNative()
    deps = { native, watcher: createDesktopWatcher(native), settings, library }
  } catch (err) {
    console.error('[core] native module failed to load', err)
    nativeError = `Live wallpapers and the mate are unavailable: ${errorMessage(err)}`
  }
  const wallpaper: WallpaperManager | null = deps && createWallpaperManager(deps)
  const mate: MateManager | null = deps && createMateManager({ ...deps, openControlPanel: showControl })

  function runtime(): RuntimeStatus {
    return wallpaper
      ? wallpaper.getRuntime()
      : { userPaused: false, displays: {}, desktopAttached: false, lastError: nativeError }
  }

  function buildState(): AppState {
    return {
      settings: settings.get(),
      wallpapers: library.listWallpapers(),
      mates: library.listMates(),
      displays: displayInfos(),
      runtime: runtime(),
      appVersion: app.getVersion()
    }
  }

  const tray = createTray({
    openControlPanel: showControl,
    setPaused: (paused) => wallpaper?.setUserPaused(paused),
    nextWallpaper: () => wallpaper?.next(),
    setMateEnabled: (enabled) => settings.update({ mate: { enabled } }),
    quit: () => app.quit()
  })

  function updateTray(state: AppState): void {
    tray.update({
      wallpapersAvailable: wallpaper !== null && state.settings.wallpaper.enabled,
      paused: state.runtime.userPaused,
      mateAvailable: mate !== null,
      mateEnabled: state.settings.mate.enabled
    })
  }

  // Coalesce bursts (a settings change usually triggers runtime changes right after it).
  let pushTimer: NodeJS.Timeout | null = null
  function schedulePush(): void {
    pushTimer ??= setTimeout(() => {
      pushTimer = null
      const state = buildState()
      updateTray(state)
      controlWindow()?.webContents.send(IPC.stateChanged, state)
    }, 30)
  }

  settings.onChange((next, previous) => {
    if (next.general.launchAtStartup !== previous.general.launchAtStartup) {
      applyLaunchAtStartup(next.general.launchAtStartup)
    }
    schedulePush()
  })
  library.onChange(schedulePush)
  wallpaper?.onRuntimeChanged(schedulePush)
  screen.on('display-added', schedulePush)
  screen.on('display-removed', schedulePush)
  screen.on('display-metrics-changed', schedulePush)

  registerControlIpc({ settings, library, wallpaper, mate, buildState, controlWindow })

  app.once('before-quit', () => {
    quitting = true
    for (const manager of [wallpaper, mate]) {
      try {
        manager?.dispose()
      } catch (err) {
        console.error('[core] dispose failed', err)
      }
    }
    tray.destroy()
  })

  wallpaper?.start()
  mate?.start()
  applyLaunchAtStartup(settings.get().general.launchAtStartup)
  updateTray(buildState())

  if (!settings.get().general.startMinimized && !process.argv.includes(HIDDEN_FLAG)) showControl()
  return showControl
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  registerSchemes()

  const started = app.whenReady().then(start)
  started.catch((err: unknown) => {
    console.error('[core] startup failed', err)
    dialog.showErrorBox('Perch could not start', errorMessage(err))
    app.exit(1)
  })

  app.on('second-instance', (_event, argv) => {
    if (!argv.includes(HIDDEN_FLAG)) started.then((showControl) => showControl(), () => {})
  })

  // Tray app: keep running with no windows open.
  app.on('window-all-closed', () => {})
}
