import koffi from 'koffi'
import type { Rect } from '@shared/types'
import type { DesktopWatcher, NativeApi, NativeWindowInfo } from '../contracts'
import { WS_EX_LAYERED, compensateFrame, covers, fromLtrb, isUserWindow, logicalButtons, sameWindows, toClient } from './logic'

const GWL_STYLE = -16
const GWL_EXSTYLE = -20
const WS_CHILD = 0x40000000
const WS_POPUP = 0x80000000
// Caption, sizing border and system-menu bits: as a child these would become a visible inset frame.
const WS_FRAME_BITS = 0xc00000 | 0x40000 | 0x80000 | 0x20000 | 0x10000
const WS_EX_TOPMOST = 0x8
const WS_EX_NOREDIRECTIONBITMAP = 0x200000
const LWA_ALPHA = 0x2
const GW_HWNDLAST = 1
const GW_CHILD = 5
const GA_PARENT = 1
const GA_ROOT = 2
const HWND_BOTTOM = 1
const SWP_NOSIZE = 0x1
const SWP_NOMOVE = 0x2
const SWP_NOZORDER = 0x4
const SWP_NOACTIVATE = 0x10
const SWP_FRAMECHANGED = 0x20
const SMTO_NORMAL = 0
const DWMWA_EXTENDED_FRAME_BOUNDS = 9
const DWMWA_CLOAKED = 14
const MONITOR_DEFAULTTONEAREST = 2
const SM_SWAPBUTTON = 23
// RDW_INVALIDATE | RDW_ERASE | RDW_ALLCHILDREN | RDW_UPDATENOW
const RDW_REPAINT = 0x1 | 0x4 | 0x80 | 0x100
const DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4

type Hwnd = number | bigint

interface Desktop {
  /** Window our wallpaper becomes a child of. */
  parent: Hwnd
  /** 24H2+ layout only: the icon view (we go right below it) and the WorkerW that must stay at the bottom. */
  raised: { defView: Hwnd; workerW: Hwnd } | null
}

export function loadNative(): NativeApi {
  if (process.platform !== 'win32') throw new Error(`Perch native layer requires Windows (platform is ${process.platform})`)

  const user32 = koffi.load('user32.dll')
  const dwmapi = koffi.load('dwmapi.dll')
  koffi.struct('PERCH_POINT', { x: 'int32_t', y: 'int32_t' })
  const EnumWindowsProc = koffi.proto('bool __stdcall PerchEnumWindowsProc(uintptr_t hwnd, intptr_t lParam)')

  const f = (sig: string) => user32.func(sig)
  const EnumWindows = f('bool __stdcall EnumWindows(PerchEnumWindowsProc *cb, intptr_t lParam)')
  const FindWindowW = f('uintptr_t __stdcall FindWindowW(const char16_t *cls, const char16_t *name)')
  const FindWindowExW = f('uintptr_t __stdcall FindWindowExW(uintptr_t parent, uintptr_t after, const char16_t *cls, const char16_t *name)')
  const GetWindow = f('uintptr_t __stdcall GetWindow(uintptr_t hwnd, uint32_t cmd)')
  const GetAncestor = f('uintptr_t __stdcall GetAncestor(uintptr_t hwnd, uint32_t flags)')
  const IsWindow = f('bool __stdcall IsWindow(uintptr_t hwnd)')
  const IsWindowVisible = f('bool __stdcall IsWindowVisible(uintptr_t hwnd)')
  const IsIconic = f('bool __stdcall IsIconic(uintptr_t hwnd)')
  const IsZoomed = f('bool __stdcall IsZoomed(uintptr_t hwnd)')
  const GetForegroundWindow = f('uintptr_t __stdcall GetForegroundWindow()')
  const GetWindowLongPtrW = f('intptr_t __stdcall GetWindowLongPtrW(uintptr_t hwnd, int index)')
  const SetWindowLongPtrW = f('intptr_t __stdcall SetWindowLongPtrW(uintptr_t hwnd, int index, intptr_t value)')
  const GetClassNameW = f('int __stdcall GetClassNameW(uintptr_t hwnd, void *buf, int max)')
  const GetWindowTextW = f('int __stdcall GetWindowTextW(uintptr_t hwnd, void *buf, int max)')
  const GetWindowThreadProcessId = f('uint32_t __stdcall GetWindowThreadProcessId(uintptr_t hwnd, void *pid)')
  const GetLayeredWindowAttributes = f('bool __stdcall GetLayeredWindowAttributes(uintptr_t hwnd, void *key, void *alpha, void *flags)')
  const SetLayeredWindowAttributes = f('bool __stdcall SetLayeredWindowAttributes(uintptr_t hwnd, uint32_t key, uint8_t alpha, uint32_t flags)')
  const MonitorFromWindow = f('uintptr_t __stdcall MonitorFromWindow(uintptr_t hwnd, uint32_t flags)')
  const GetMonitorInfoW = f('bool __stdcall GetMonitorInfoW(uintptr_t monitor, void *info)')
  const SendMessageTimeoutW = f('intptr_t __stdcall SendMessageTimeoutW(uintptr_t hwnd, uint32_t msg, uintptr_t wParam, intptr_t lParam, uint32_t flags, uint32_t timeout, void *result)')
  const SetParent = f('uintptr_t __stdcall SetParent(uintptr_t child, uintptr_t parent)')
  const SetWindowPos = f('bool __stdcall SetWindowPos(uintptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32_t flags)')
  const GetWindowRect = f('bool __stdcall GetWindowRect(uintptr_t hwnd, void *rect)')
  const GetClientRect = f('bool __stdcall GetClientRect(uintptr_t hwnd, void *rect)')
  const ClientToScreen = f('bool __stdcall ClientToScreen(uintptr_t hwnd, _Inout_ PERCH_POINT *pt)')
  const GetCursorPos = f('bool __stdcall GetCursorPos(_Out_ PERCH_POINT *pt)')
  const WindowFromPoint = f('uintptr_t __stdcall WindowFromPoint(PERCH_POINT pt)')
  const GetAsyncKeyState = f('int16_t __stdcall GetAsyncKeyState(int key)')
  const GetSystemMetrics = f('int __stdcall GetSystemMetrics(int index)')
  const RedrawWindow = f('bool __stdcall RedrawWindow(uintptr_t hwnd, void *rect, uintptr_t region, uint32_t flags)')
  const SetProcessDpiAwarenessContext = f('bool __stdcall SetProcessDpiAwarenessContext(intptr_t value)')
  const DwmGetWindowAttribute = dwmapi.func('int32_t __stdcall DwmGetWindowAttribute(uintptr_t hwnd, uint32_t attr, void *out, uint32_t size)')

  // Coordinates in the contract are physical pixels. Electron already is per-monitor aware (then this
  // call fails harmlessly); a plain Node host would otherwise get DPI-virtualized cursor positions.
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2)

  const text = Buffer.alloc(512)
  const rectBuf = Buffer.alloc(16)
  const u32 = Buffer.alloc(4)
  const alphaBuf = Buffer.alloc(1)
  const flagsBuf = Buffer.alloc(4)
  const monitorInfo = Buffer.alloc(40)
  monitorInfo.writeUInt32LE(40, 0)

  // EnumWindows calls back into JS synchronously; one registered callback for the process lifetime.
  let enumerated: Hwnd[] = []
  const enumProc = koffi.register((hwnd: Hwnd) => {
    enumerated.push(hwnd)
    return true
  }, koffi.pointer(EnumWindowsProc))

  const className = (hwnd: Hwnd) => text.toString('utf16le', 0, GetClassNameW(hwnd, text, 256) * 2)
  const windowText = (hwnd: Hwnd) => text.toString('utf16le', 0, GetWindowTextW(hwnd, text, 256) * 2)
  const exStyleOf = (hwnd: Hwnd) => Number(BigInt.asUintN(32, BigInt(GetWindowLongPtrW(hwnd, GWL_EXSTYLE))))
  const styleOf = (hwnd: Hwnd) => Number(BigInt.asUintN(32, BigInt(GetWindowLongPtrW(hwnd, GWL_STYLE))))
  const sameHwnd = (a: Hwnd, b: Hwnd) => BigInt(a) === BigInt(b)
  const toHwnd = (buf: Buffer): bigint => (buf.length >= 8 ? buf.readBigUInt64LE(0) : BigInt(buf.readUInt32LE(0)))
  const readLtrb = (buf: Buffer, offset: number) =>
    fromLtrb(buf.readInt32LE(offset), buf.readInt32LE(offset + 4), buf.readInt32LE(offset + 8), buf.readInt32LE(offset + 12))

  function findDesktop(): Desktop | null {
    const progman = FindWindowW('Progman', null)
    if (!progman) return null
    // Ask Progman to create the WorkerW that sits between the wallpaper and the icons (no-op if it exists).
    SendMessageTimeoutW(progman, 0x052c, 0xd, 0x1, SMTO_NORMAL, 1000, null)

    // Windows 11 24H2+: Progman is a DirectComposition surface and owns both the icon view and a WorkerW
    // (which paints the static wallpaper). Our window joins them as a sibling, below the icons.
    if (exStyleOf(progman) & WS_EX_NOREDIRECTIONBITMAP) {
      const defView = FindWindowExW(progman, 0, 'SHELLDLL_DefView', null)
      const workerW = FindWindowExW(progman, 0, 'WorkerW', null)
      return defView && workerW ? { parent: progman, raised: { defView, workerW } } : null
    }

    // Classic: the icons move into a top-level WorkerW; the WorkerW right after it is the wallpaper layer.
    let host: Hwnd = FindWindowExW(progman, 0, 'SHELLDLL_DefView', null) ? progman : 0
    for (let w: Hwnd = FindWindowExW(0, 0, 'WorkerW', null); !host && w; w = FindWindowExW(0, w, 'WorkerW', null)) {
      if (FindWindowExW(w, 0, 'SHELLDLL_DefView', null)) host = w
    }
    const workerW = host ? FindWindowExW(0, host, 'WorkerW', null) : 0
    return workerW ? { parent: workerW, raised: null } : null
  }

  /** Original styles of attached windows, restored on detach. */
  const saved = new Map<bigint, { style: number; exStyle: number }>()

  function attachToDesktop(hwndBuf: Buffer, rect: Rect): boolean {
    const hwnd = toHwnd(hwndBuf)
    const desktop = findDesktop()
    if (!desktop || !IsWindow(hwnd)) return false

    if (!sameHwnd(GetAncestor(hwnd, GA_PARENT), desktop.parent)) {
      if (!saved.has(hwnd)) saved.set(hwnd, { style: styleOf(hwnd), exStyle: exStyleOf(hwnd) })
      const original = saved.get(hwnd)!
      SetWindowLongPtrW(hwnd, GWL_STYLE, ((original.style & ~(WS_POPUP | WS_FRAME_BITS)) | WS_CHILD) >>> 0)
      if (desktop.raised) {
        // The shell asks for a layered, opaque child here; it must be layered before SetParent.
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, (original.exStyle | WS_EX_LAYERED) >>> 0)
        SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA)
      }
      if (!SetParent(hwnd, desktop.parent)) return false
    }

    const origin = { x: 0, y: 0 }
    ClientToScreen(desktop.parent, origin)
    const r = toClient(rect, origin)
    const after = desktop.raised ? desktop.raised.defView : 0
    // Showing is left to the caller: a window shown from here never tells Chromium it is visible,
    // so the page would be laid out but never painted.
    const flags = SWP_NOACTIVATE | SWP_FRAMECHANGED | (desktop.raised ? 0 : SWP_NOZORDER)
    if (!SetWindowPos(hwnd, after, r.x, r.y, r.width, r.height, flags)) return false
    // Chromium keeps reserving its (now invisible) resize border in WM_NCCALCSIZE even without
    // WS_THICKFRAME, so grow the window until its client area is exactly the requested rect.
    const clientOrigin = { x: 0, y: 0 }
    ClientToScreen(hwnd, clientOrigin)
    GetClientRect(hwnd, rectBuf)
    const client = toClient({ ...clientOrigin, width: rectBuf.readInt32LE(8), height: rectBuf.readInt32LE(12) }, origin)
    const outer = compensateFrame(r, client)
    if (outer !== r) SetWindowPos(hwnd, 0, outer.x, outer.y, outer.width, outer.height, SWP_NOACTIVATE | SWP_NOZORDER)

    if (desktop.raised) {
      const last = GetWindow(GetWindow(desktop.parent, GW_CHILD), GW_HWNDLAST)
      if (!sameHwnd(last, desktop.raised.workerW)) {
        SetWindowPos(desktop.raised.workerW, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)
      }
    }
    return true
  }

  function detachFromDesktop(hwndBuf: Buffer): void {
    const hwnd = toHwnd(hwndBuf)
    const original = saved.get(hwnd)
    if (!original) return
    saved.delete(hwnd)
    if (!IsWindow(hwnd)) return
    GetWindowRect(hwnd, rectBuf)
    const r = readLtrb(rectBuf, 0)
    SetParent(hwnd, 0)
    SetWindowLongPtrW(hwnd, GWL_STYLE, original.style)
    SetWindowLongPtrW(hwnd, GWL_EXSTYLE, original.exStyle)
    SetWindowPos(hwnd, 0, r.x, r.y, r.width, r.height, SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED)
  }

  // Only a repaint: re-setting the wallpaper would flatten per-monitor pictures and slideshows.
  function refreshDesktop(): void {
    const desktop = findDesktop()
    if (desktop) RedrawWindow(desktop.raised?.workerW ?? desktop.parent, null, 0, RDW_REPAINT)
  }

  function listWindows(): NativeWindowInfo[] {
    enumerated = []
    EnumWindows(enumProc, 0)
    const foreground = GetForegroundWindow()
    const monitors = new Map<Hwnd, Rect>()
    const result: NativeWindowInfo[] = []

    for (const hwnd of enumerated) {
      if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) continue
      if (DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, u32, 4) === 0 && u32.readUInt32LE(0) !== 0) continue
      if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, rectBuf, 16) !== 0) continue
      const rect = readLtrb(rectBuf, 0)
      const exStyle = exStyleOf(hwnd)
      const cls = className(hwnd)
      let layeredAlpha: number | null = null
      if (exStyle & WS_EX_LAYERED && GetLayeredWindowAttributes(hwnd, null, alphaBuf, flagsBuf) && flagsBuf.readUInt32LE(0) & LWA_ALPHA) {
        layeredAlpha = alphaBuf[0]
      }
      if (!isUserWindow({ className: cls, exStyle, rect, layeredAlpha })) continue

      const monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST)
      let monitorRect = monitors.get(monitor)
      if (!monitorRect) {
        GetMonitorInfoW(monitor, monitorInfo)
        monitorRect = readLtrb(monitorInfo, 4)
        monitors.set(monitor, monitorRect)
      }
      GetWindowThreadProcessId(hwnd, u32)
      result.push({
        hwnd: String(hwnd),
        title: windowText(hwnd),
        className: cls,
        pid: u32.readUInt32LE(0),
        rect,
        maximized: IsZoomed(hwnd),
        fullscreen: covers(rect, monitorRect),
        foreground: sameHwnd(hwnd, foreground),
        topmost: (exStyle & WS_EX_TOPMOST) !== 0
      })
    }
    return result
  }

  function getCursorPos() {
    const pt = { x: 0, y: 0 }
    GetCursorPos(pt)
    return pt
  }

  function isCursorOverDesktop(): boolean {
    const hwnd = WindowFromPoint(getCursorPos())
    if (!hwnd) return false
    const root = className(GetAncestor(hwnd, GA_ROOT))
    return root === 'Progman' || root === 'WorkerW'
  }

  function getMouseButtons(): number {
    const down = (vk: number) => (GetAsyncKeyState(vk) & 0x8000) !== 0
    const physical = (down(0x01) ? 1 : 0) | (down(0x02) ? 2 : 0) | (down(0x04) ? 4 : 0)
    return logicalButtons(physical, GetSystemMetrics(SM_SWAPBUTTON) !== 0)
  }

  return { attachToDesktop, detachFromDesktop, refreshDesktop, listWindows, isCursorOverDesktop, getMouseButtons, getCursorPos }
}

export function createDesktopWatcher(native: NativeApi, intervalMs = 120): DesktopWatcher {
  const subscribers = new Set<(windows: NativeWindowInfo[]) => void>()
  let windows: NativeWindowInfo[] = []
  let timer: ReturnType<typeof setInterval> | null = null

  function poll() {
    const next = native.listWindows()
    if (sameWindows(next, windows)) return
    windows = next
    for (const cb of subscribers) cb(windows)
  }

  return {
    getWindows: () => windows,
    subscribe(cb) {
      subscribers.add(cb)
      if (!timer) {
        timer = setInterval(poll, intervalMs)
        poll()
      }
      return () => {
        subscribers.delete(cb)
        if (subscribers.size === 0 && timer) {
          clearInterval(timer)
          timer = null
        }
      }
    }
  }
}
