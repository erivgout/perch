import type { WallpaperHostState } from '@shared/types'
import { createAudioFeed } from './audio-capture'
import { createPlayer, type Player } from './player'
import { diffState } from './state'

const FADE_MS = 600

const api = window.perchWallpaper
const stage = document.getElementById('stage')!
const reportError = (message: string): void => api.reportError(message)

let state: WallpaperHostState | null = null
let player: Player | null = null

const audio = createAudioFeed(reportError, (bins, level) => player?.audio(bins, level))

function swap(next: WallpaperHostState): void {
  const old = player
  player = null
  if (old) {
    old.element.classList.remove('shown')
    setTimeout(() => old.destroy(), FADE_MS)
  }
  if (!next.wallpaper) return
  try {
    player = createPlayer(next.wallpaper, next, reportError)
  } catch (err) {
    reportError(`Wallpaper "${next.wallpaper.manifest.name}" failed to start: ${(err as Error).message}`)
    return
  }
  const el = player.element
  el.classList.add('layer')
  stage.append(el)
  player.apply(next, diffState(null, next))
  void el.offsetWidth // commit opacity 0 so the fade-in transitions
  el.classList.add('shown')
}

api.onState((next) => {
  const changed = diffState(state, next)
  state = next
  if (changed.wallpaper) swap(next)
  else player?.apply(next, changed)
  audio.set(next.audio && !!player, next.paused)
})

api.onPointer((p) => player?.pointer(p))

api.ready()
