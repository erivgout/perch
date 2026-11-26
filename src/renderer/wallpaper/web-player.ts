import type { WallpaperHostState, WallpaperInfo } from '@shared/types'
import type { Player } from './player'

/**
 * Host side of the SDK protocol (resources/sdk/perch-sdk.js). Messages are `{ perch: type, data }`.
 * The SDK sends `hello` when it loads; the host answers with fpsLimit, paused and properties and
 * then pushes changes, pointer and audio.
 */
/** How long a freshly loaded page has to say hello before it counts as having no SDK. */
const HANDSHAKE_MS = 3000

export function createWebPlayer(info: WallpaperInfo, initial: WallpaperHostState): Player {
  const iframe = document.createElement('iframe')
  iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin')
  let state = initial
  /** The wallpaper has said hello. Never cleared: a page is only ever unloaded while this is false. */
  let sdk = false
  /** The wallpaper (not about:blank) is in the frame. */
  let present = false
  /** Pending while a freshly loaded page may still say hello. */
  let handshake: ReturnType<typeof setTimeout> | null = null

  const load = (): void => {
    present = true
    handshake = setTimeout(() => {
      handshake = null
      suspend()
    }, HANDSHAKE_MS)
    iframe.src = info.entryUrl
  }

  // A page without the SDK cannot be told to pause, and hiding it would leave its timers and audio
  // running, so it is unloaded while paused and loaded again on resume.
  const suspend = (): void => {
    const wanted = !state.paused || sdk || handshake !== null
    if (wanted === present) return
    if (wanted) return load()
    present = false
    iframe.src = 'about:blank'
  }
  load()

  // '*' because the frame's origin is the wallpaper's own; we only ever post to this one window.
  const post = (type: string, data: unknown): void => iframe.contentWindow?.postMessage({ perch: type, data }, '*')

  const onMessage = (e: MessageEvent): void => {
    if (e.source !== iframe.contentWindow || e.data?.perch !== 'hello') return
    sdk = true
    suspend()
    post('fpsLimit', state.fpsLimit)
    post('paused', state.paused)
    post('properties', state.values)
  }
  window.addEventListener('message', onMessage)

  return {
    element: iframe,
    apply(next, changed) {
      state = next
      suspend()
      if (changed.fpsLimit) post('fpsLimit', next.fpsLimit)
      if (changed.paused) post('paused', next.paused)
      if (changed.values) post('properties', next.values)
    },
    pointer: (p) => post('pointer', p),
    audio: (bins, level) => post('audio', { bins, level }),
    destroy() {
      window.removeEventListener('message', onMessage)
      if (handshake) clearTimeout(handshake)
      iframe.src = 'about:blank'
      iframe.remove()
    }
  }
}
