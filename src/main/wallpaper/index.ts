import {
  BrowserWindow,
  desktopCapturer,
  ipcMain,
  powerMonitor,
  screen,
  session,
  webContents,
  type Display,
  type IpcMainEvent,
  type Streams,
  type WebContents
} from 'electron'
import { IPC } from '@shared/ipc'
import type { DisplayRuntime, PauseReason, PointerState, Rect, WallpaperInfo, WallpaperSettings } from '@shared/types'
import type { ManagerDeps, NativeWindowInfo, Unsubscribe, WallpaperManager, WallpaperRuntime } from '../contracts'
import { loadPage, preloadPath } from '../core/paths'
import { displayAt, type PhysicalDisplay } from './geometry'
import { buildHostState, buildPointer, samePointer, wallpaperIdFor } from './host-state'
import { pauseReasons } from './pause'
import { advanceWallpapers } from './rotation'

/** Re-attach period; attaching is idempotent and recovers from an Explorer restart. */
const ATTACH_INTERVAL_MS = 5000
const POINTER_INTERVAL_MS = 16
const PREVIEW_DELAY_MS = 4000
const PREVIEW_WIDTH = 480

interface ScreenDisplay extends PhysicalDisplay {
  display: Display
}

interface Entry {
  key: string
  win: BrowserWindow
  contents: WebContents
  display: ScreenDisplay
  wallpaper: WallpaperInfo
  loaded: boolean
  /** null until the first attach attempt. */
  attached: boolean | null
  ready: boolean
  sentState: string | null
  previewTimer: NodeJS.Timeout | null
}

export function createWallpaperManager({ native, watcher, settings, library }: ManagerDeps): WallpaperManager {
  const entries = new Map<string, Entry>()
  const runtimeListeners = new Set<() => void>()
  const capturedPreviews = new Set<string>()
  const cleanups: Unsubscribe[] = []
  let displays: ScreenDisplay[] = []
  let reasons: Record<string, PauseReason | null> = {}
  let userPaused = false
  let locked = false
  let lastError: string | null = null
  let sentRuntime = ''
  let disposed = false
  let watching: Unsubscribe | null = null
  let windows: NativeWindowInfo[] = []
  let attachTimer: NodeJS.Timeout | null = null
  let pointerTimer: NodeJS.Timeout | null = null
  let pointerKey: string | null = null
  let lastPointer: PointerState | null = null
  let rotationTimer: NodeJS.Timeout | null = null
  let rotationMinutes: number | null = null

  const isPaused = (e: Entry): boolean => (reasons[e.key] ?? null) !== null
  const entryOf = (sender: WebContents): Entry | undefined =>
    [...entries.values()].find((e) => e.contents === sender)

  function setError(message: string): void {
    lastError = message
    notifyRuntime()
  }

  function reconcile(): void {
    if (disposed) return
    const s = settings.get().wallpaper
    displays = screen.getAllDisplays().map((display) => ({
      key: String(display.id),
      rect: screen.dipToScreenRect(null, display.bounds),
      display
    }))
    for (const d of displays) {
      const id = s.enabled ? wallpaperIdFor(s, d.key) : null
      const wallpaper = id === null ? null : library.getWallpaper(id)
      const entry = entries.get(d.key)
      if (!wallpaper) {
        if (entry) close(entry)
      } else if (!entry) {
        entries.set(d.key, open(d, wallpaper))
      } else {
        if (entry.wallpaper.id !== wallpaper.id) cancelPreview(entry)
        entry.wallpaper = wallpaper
        entry.display = d
        attach(entry)
      }
    }
    for (const entry of entries.values()) {
      if (!displays.some((d) => d.key === entry.key)) close(entry)
    }
    update()
  }

  function open(display: ScreenDisplay, wallpaper: WallpaperInfo): Entry {
    const win = new BrowserWindow({
      ...display.display.bounds,
      show: false,
      frame: false,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      hasShadow: false,
      backgroundColor: '#000000',
      webPreferences: {
        preload: preloadPath('wallpaper'),
        sandbox: true,
        contextIsolation: true,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required'
      }
    })
    const entry: Entry = {
      key: display.key,
      win,
      contents: win.webContents,
      display,
      wallpaper,
      loaded: false,
      attached: null,
      ready: false,
      sentState: null,
      previewTimer: null
    }
    win.webContents.on('will-navigate', (event) => event.preventDefault())
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    // Not via close(): the window died on its own (e.g. its desktop parent went away with Explorer).
    win.on('closed', () => {
      if (disposed || entries.get(entry.key) !== entry) return
      entries.delete(entry.key)
      cancelPreview(entry)
      if (entries.size === 0) native.refreshDesktop()
      reconcile()
    })
    // Dropped here; the next reconcile opens a fresh window.
    win.webContents.on('render-process-gone', () => {
      if (entries.get(entry.key) === entry) close(entry)
    })
    loadPage(win, 'wallpaper')
      .catch((err: unknown) => setError(`Wallpaper page failed to load: ${String(err)}`))
      .finally(() => {
        if (win.isDestroyed()) return
        entry.loaded = true
        attach(entry)
        update()
      })
    return entry
  }

  function attach(e: Entry): void {
    if (!e.loaded || e.win.isDestroyed()) return
    e.attached = native.attachToDesktop(e.win.getNativeWindowHandle(), e.display.rect)
    // Never leave a wallpaper on top of the user's windows, nor a page that failed to start
    // covering the static wallpaper.
    if (!e.attached) e.win.hide()
    else if (e.ready && !e.win.isVisible()) e.win.showInactive()
  }

  function close(e: Entry): void {
    entries.delete(e.key)
    cancelPreview(e)
    if (!e.win.isDestroyed()) {
      e.win.hide()
      native.detachFromDesktop(e.win.getNativeWindowHandle())
      e.win.destroy()
    }
    if (entries.size === 0 && !disposed) native.refreshDesktop()
  }

  function update(): void {
    if (disposed) return
    const s = settings.get().wallpaper
    syncWatcher(s)
    reasons = pauseReasons({
      userPaused,
      locked,
      onBattery: powerMonitor.isOnBatteryPower(),
      settings: s,
      displays,
      windows,
      ownPid: process.pid
    })
    for (const e of entries.values()) {
      pushState(e, s)
      syncPreview(e)
    }
    syncPointer(s)
    syncRotation(s)
    notifyRuntime()
  }

  function syncWatcher(s: WallpaperSettings): void {
    const needed = entries.size > 0 && (s.pauseOnFullscreen || s.pauseOnMaximized) && !userPaused && !locked
    if (needed && !watching) {
      let unsubscribe: Unsubscribe | null = null
      // The watcher may call back synchronously from subscribe(); `watching` must already be set.
      watching = () => unsubscribe?.()
      unsubscribe = watcher.subscribe((list) => {
        windows = list
        update()
      })
    } else if (!needed && watching) {
      watching()
      watching = null
      windows = []
    }
  }

  function pushState(e: Entry, s: WallpaperSettings): void {
    if (!e.ready) return
    const values = library.resolveValues(e.wallpaper.id, s.propertyValues[e.wallpaper.id])
    const state = buildHostState(e.wallpaper, values, isPaused(e), s)
    const json = JSON.stringify(state)
    if (json === e.sentState) return
    e.sentState = json
    e.contents.send(IPC.wallpaperState, state)
  }

  function syncPreview(e: Entry): void {
    const id = e.wallpaper.id
    const wanted =
      e.wallpaper.previewUrl === null && !capturedPreviews.has(id) && e.ready && e.attached === true && !isPaused(e)
    if (!wanted) return cancelPreview(e)
    if (e.previewTimer) return
    e.previewTimer = setTimeout(() => {
      e.previewTimer = null
      // The same wallpaper may be showing on several displays; one capture is enough.
      if (capturedPreviews.has(id)) return
      capturedPreviews.add(id)
      e.contents
        .capturePage()
        .then((image) => {
          if (image.isEmpty()) return
          return library.setCapturedPreview(id, image.resize({ width: PREVIEW_WIDTH }).toPNG())
        })
        .catch((err: unknown) => setError(`Could not capture a preview: ${String(err)}`))
    }, PREVIEW_DELAY_MS)
  }

  function cancelPreview(e: Entry): void {
    if (e.previewTimer) clearTimeout(e.previewTimer)
    e.previewTimer = null
  }

  function syncPointer(s: WallpaperSettings): void {
    const needed = s.interactive && [...entries.values()].some((e) => !isPaused(e))
    if (needed && !pointerTimer) {
      pointerTimer = setInterval(samplePointer, POINTER_INTERVAL_MS)
    } else if (!needed && pointerTimer) {
      clearInterval(pointerTimer)
      pointerTimer = null
      // Otherwise the player keeps reacting to the last hover / button state forever.
      const last = pointerKey === null ? undefined : entries.get(pointerKey)
      if (last && lastPointer) sendPointer(last, { ...lastPointer, buttons: 0, overDesktop: false })
      pointerKey = null
      lastPointer = null
    }
  }

  function samplePointer(): void {
    const cursor = native.getCursorPos()
    const key = displayAt(displays, cursor)
    const entry = key === null ? undefined : entries.get(key)
    if (pointerKey !== null && pointerKey !== entry?.key) {
      const previous = entries.get(pointerKey)
      if (previous && lastPointer) sendPointer(previous, { ...lastPointer, buttons: 0, overDesktop: false })
      lastPointer = null
    }
    pointerKey = entry?.key ?? null
    if (!entry) return
    const over = native.isCursorOverDesktop()
    const pointer = buildPointer(cursor, entry.display.rect, entry.display.display.scaleFactor, over, over ? native.getMouseButtons() : 0)
    if (samePointer(lastPointer, pointer)) return
    lastPointer = pointer
    sendPointer(entry, pointer)
  }

  function sendPointer(e: Entry, pointer: PointerState): void {
    if (e.ready) e.contents.send(IPC.wallpaperPointer, pointer)
  }

  function syncRotation(s: WallpaperSettings): void {
    const minutes = s.enabled && s.rotation.enabled ? s.rotation.intervalMinutes : null
    if (minutes === rotationMinutes) return
    if (rotationTimer) clearInterval(rotationTimer)
    rotationTimer = minutes === null ? null : setInterval(next, minutes * 60_000)
    rotationMinutes = minutes
  }

  function next(): void {
    const ids = library.listWallpapers().map((w) => w.id)
    const keys = displays.map((d) => d.key)
    settings.replace((draft) => advanceWallpapers(draft.wallpaper, keys, ids, Math.random))
  }

  function getRuntime(): WallpaperRuntime {
    const perDisplay: Record<string, DisplayRuntime> = {}
    for (const d of displays) {
      const entry = entries.get(d.key)
      const reason = entry ? (reasons[d.key] ?? null) : null
      perDisplay[d.key] = { wallpaperId: entry?.wallpaper.id ?? null, paused: reason !== null, pauseReason: reason }
    }
    return {
      userPaused,
      displays: perDisplay,
      desktopAttached: ![...entries.values()].some((e) => e.attached === false),
      lastError
    }
  }

  function notifyRuntime(): void {
    const json = JSON.stringify(getRuntime())
    if (json === sentRuntime) return
    sentRuntime = json
    for (const cb of runtimeListeners) cb()
  }

  function onReady(event: IpcMainEvent): void {
    const entry = entryOf(event.sender)
    if (!entry) return
    entry.ready = true
    entry.sentState = null
    attach(entry)
    update()
  }

  function onError(event: IpcMainEvent, message: unknown): void {
    if (entryOf(event.sender)) setError(String(message))
  }

  function on(emitter: NodeJS.EventEmitter, event: string, listener: Parameters<NodeJS.EventEmitter['on']>[1]): void {
    emitter.on(event, listener)
    cleanups.push(() => emitter.removeListener(event, listener))
  }

  return {
    start() {
      on(ipcMain, IPC.wallpaperReady, onReady)
      on(ipcMain, IPC.wallpaperError, onError)
      for (const event of ['display-added', 'display-removed', 'display-metrics-changed']) on(screen, event, reconcile)
      on(powerMonitor, 'lock-screen', () => {
        locked = true
        update()
      })
      on(powerMonitor, 'unlock-screen', () => {
        locked = false
        update()
      })
      on(powerMonitor, 'on-battery', update)
      on(powerMonitor, 'on-ac', update)
      cleanups.push(settings.onChange(reconcile), library.onChange(reconcile))

      session.defaultSession.setDisplayMediaRequestHandler((request, callback) => {
        const reply = (streams: Streams | null): void => {
          try {
            callback(streams)
          } catch {
            // Throws if the requesting frame is gone by now; nothing left to answer.
          }
        }
        const frame = request.frame
        const owner = frame && frame.parent === null ? webContents.fromFrame(frame) : undefined
        if (!owner || !entryOf(owner)) return reply(null)
        desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then(
          (sources) => reply(sources.length > 0 ? { video: sources[0], audio: 'loopback' } : null),
          () => reply(null)
        )
      })
      cleanups.push(() => session.defaultSession.setDisplayMediaRequestHandler(null))

      attachTimer = setInterval(reconcile, ATTACH_INTERVAL_MS)
      reconcile()
    },

    dispose() {
      disposed = true
      for (const timer of [attachTimer, pointerTimer, rotationTimer]) if (timer) clearInterval(timer)
      watching?.()
      for (const cleanup of cleanups.splice(0)) cleanup()
      for (const entry of [...entries.values()]) close(entry)
      native.refreshDesktop()
    },

    getRuntime,

    onRuntimeChanged(cb) {
      runtimeListeners.add(cb)
      return () => runtimeListeners.delete(cb)
    },

    setUserPaused(paused) {
      if (paused === userPaused) return
      userPaused = paused
      update()
    },

    next
  }
}
