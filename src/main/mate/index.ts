import { BrowserWindow, Menu, ipcMain, screen, type Display, type IpcMainEvent } from 'electron'
import type { MateManager, MateManagerDeps, NativeWindowInfo, Unsubscribe } from '../contracts'
import { loadPage, preloadPath } from '../core/paths'
import { DEFAULT_MATE_ID } from '@shared/defaults'
import { IPC } from '@shared/ipc'
import type { MateCommand, MateHostState, MateInfo, MateWindow } from '@shared/types'
import { buildEnvironment, isActive, overlayBounds, pickDisplay } from './environment'

const FEED_INTERVAL_MS = 100

export function createMateManager(deps: MateManagerDeps): MateManager {
  const { watcher, settings, library } = deps
  let win: BrowserWindow | null = null
  let display: Display | null = null
  let windows: MateWindow[] = []
  let ordinary: MateWindow[] = []
  let active = false
  let lastState = ''
  let unwatch: Unsubscribe | null = null
  let feed: ReturnType<typeof setInterval> | null = null
  const cleanups: Unsubscribe[] = []

  const mateSettings = () => settings.get().mate

  function currentMate(): MateInfo | null {
    return library.getMate(mateSettings().mateId) ?? library.getMate(DEFAULT_MATE_ID)
  }

  function send(channel: string, payload: unknown): void {
    if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, payload)
  }

  function pushState(force = false): void {
    const mate = currentMate()
    if (!win || !mate) return
    const state: MateHostState = { mate, settings: mateSettings(), active }
    const json = JSON.stringify(state)
    if (!force && json === lastState) return
    lastState = json
    send(IPC.mateState, state)
  }

  function pushEnvironment(): void {
    if (!win || !display || !active) return
    send(IPC.mateEnvironment, buildEnvironment(display, windows, screen.getCursorScreenPoint()))
  }

  function setInteractive(interactive: boolean): void {
    if (!win || win.isDestroyed()) return
    if (interactive) win.setIgnoreMouseEvents(false)
    else win.setIgnoreMouseEvents(true, { forward: true })
  }

  function layout(): void {
    display = pickDisplay(screen.getAllDisplays(), mateSettings().displayKey, screen.getPrimaryDisplay())
    // Set after creation too: the constructor clamps the height to the work area.
    win?.setBounds(overlayBounds(display.bounds))
    update()
  }

  /** Recompute whether the overlay is shown and fed. */
  function update(): void {
    if (!win || !display) return
    const next = isActive(mateSettings(), display, ordinary)
    if (next !== active) {
      active = next
      if (active) {
        win.showInactive()
        feed = setInterval(pushEnvironment, FEED_INTERVAL_MS)
      } else {
        setInteractive(false)
        win.hide()
        if (feed) clearInterval(feed)
        feed = null
      }
    }
    pushState()
  }

  function toMateWindows(list: NativeWindowInfo[]): MateWindow[] {
    return list
      .filter((w) => w.pid !== process.pid)
      .map((w) => ({
        id: w.hwnd,
        rect: screen.screenToDipRect(null, w.rect),
        maximized: w.maximized,
        fullscreen: w.fullscreen,
        foreground: w.foreground
      }))
  }

  function setWindows(list: NativeWindowInfo[]): void {
    windows = toMateWindows(list)
    // Small always-on-top windows (picture-in-picture, overlays) do not end a fullscreen session.
    ordinary = toMateWindows(list.filter((w) => !w.topmost || w.fullscreen))
  }

  function onWindows(list: NativeWindowInfo[]): void {
    setWindows(list)
    update()
    pushEnvironment()
  }

  function create(): void {
    const w = new BrowserWindow({
      show: false,
      transparent: true,
      frame: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      hasShadow: false,
      fullscreenable: false,
      webPreferences: { preload: preloadPath('mate'), sandbox: true, contextIsolation: true, backgroundThrottling: false }
    })
    win = w
    setInteractive(false)
    const wc = w.webContents
    wc.on('will-navigate', (e) => e.preventDefault())
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    // Never let a reloading, hung or dead page leave a screen-wide overlay swallowing clicks.
    wc.on('did-start-loading', () => setInteractive(false))
    wc.on('unresponsive', () => setInteractive(false))
    wc.on('render-process-gone', (_e, details) => {
      setInteractive(false)
      console.warn('[mate] overlay renderer gone:', details.reason)
      if (details.reason !== 'clean-exit') load(w)
    })
    load(w)
    active = false
    lastState = ''
    setWindows(watcher.getWindows())
    unwatch = watcher.subscribe(onWindows)
    layout()
  }

  function load(w: BrowserWindow): void {
    loadPage(w, 'mate').catch((err: unknown) => console.warn('[mate] overlay page failed to load:', err))
  }

  function destroy(): void {
    unwatch?.()
    unwatch = null
    if (feed) clearInterval(feed)
    feed = null
    active = false
    if (win && !win.isDestroyed()) win.destroy()
    win = null
  }

  function sync(): void {
    const enabled = mateSettings().enabled
    if (enabled && !win) create()
    else if (!enabled && win) destroy()
    else if (win) layout()
  }

  /** Listener for renderer -> main messages, accepted only from the overlay's own page. */
  function fromOverlay<A extends unknown[]>(channel: string, handler: (...args: A) => void): void {
    const listener = (e: IpcMainEvent, ...args: unknown[]) => {
      if (win && e.sender === win.webContents) handler(...(args as A))
    }
    ipcMain.on(channel, listener)
    cleanups.push(() => ipcMain.removeListener(channel, listener))
  }

  function showContextMenu(): void {
    if (!win) return
    const command = (cmd: MateCommand) => () => send(IPC.mateCommandPush, cmd)
    const menu = Menu.buildFromTemplate([
      { label: 'Come here', click: command({ type: 'comeHere' }) },
      { label: 'Sleep', click: command({ type: 'sleep' }) },
      { label: 'Wake up', click: command({ type: 'wake' }) },
      { type: 'separator' },
      { label: 'Open Perch', click: () => deps.openControlPanel() },
      { label: 'Hide mate', click: () => settings.update({ mate: { enabled: false } }) }
    ])
    // A menu whose owner is not the foreground window ignores clicks outside it and never closes,
    // so the overlay takes the foreground for the menu's lifetime.
    const owner = win
    owner.setFocusable(true)
    owner.focus()
    menu.popup({ window: owner, callback: () => !owner.isDestroyed() && owner.setFocusable(false) })
  }

  return {
    start() {
      fromOverlay(IPC.mateReady, () => {
        pushState(true)
        pushEnvironment()
      })
      fromOverlay(IPC.mateSetInteractive, (interactive: unknown) => setInteractive(interactive === true))
      fromOverlay(IPC.mateContextMenu, showContextMenu)
      fromOverlay(IPC.mateError, (message: unknown) => console.warn('[mate] page error:', message))
      cleanups.push(settings.onChange(sync), library.onChange(() => pushState()))
      const relayout = () => win && layout()
      screen.on('display-added', relayout)
      screen.on('display-removed', relayout)
      screen.on('display-metrics-changed', relayout)
      cleanups.push(() => {
        screen.removeListener('display-added', relayout)
        screen.removeListener('display-removed', relayout)
        screen.removeListener('display-metrics-changed', relayout)
      })
      sync()
    },
    dispose() {
      for (const cleanup of cleanups.splice(0)) cleanup()
      destroy()
    },
    sendCommand(command) {
      send(IPC.mateCommandPush, command)
    }
  }
}
