import type { FitMode, WallpaperHostState, WallpaperInfo } from '@shared/types'
import type { Player, ReportError } from './player'

const OBJECT_FIT: Record<FitMode, string> = { cover: 'cover', contain: 'contain', stretch: 'fill', center: 'none' }

export function createMediaPlayer(info: WallpaperInfo, initial: WallpaperHostState, reportError: ReportError): Player {
  const video = info.manifest.type === 'video' ? document.createElement('video') : null
  const el = video ?? document.createElement('img')
  el.className = 'media'
  el.onerror = () => reportError(`Wallpaper "${info.manifest.name}": could not load ${info.entryUrl}`)

  if (video) {
    video.loop = true
    video.playsInline = true
    video.preload = 'auto'
  }
  el.src = info.entryUrl

  const play = (): void => {
    video?.play().catch((err: Error) => {
      if (err.name !== 'AbortError') reportError(`Wallpaper "${info.manifest.name}": ${err.message}`)
    })
  }

  return {
    element: el,
    apply(state, changed) {
      if (changed.fit) el.style.objectFit = OBJECT_FIT[state.fit]
      if (!video) return
      if (changed.volume) {
        video.volume = Math.min(1, Math.max(0, state.volume))
        video.muted = state.volume <= 0
      }
      if (changed.paused) {
        if (state.paused) video.pause()
        else play()
      }
    },
    pointer() {},
    audio() {},
    destroy() {
      el.onerror = null
      if (video) {
        video.pause()
        video.removeAttribute('src')
        video.load()
      } else {
        el.removeAttribute('src')
      }
      el.remove()
    }
  }
}
