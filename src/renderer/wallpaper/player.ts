import type { PointerState, WallpaperHostState, WallpaperInfo } from '@shared/types'
import type { StateChanges } from './state'
import { createWebPlayer } from './web-player'
import { createMediaPlayer } from './media-player'
import { createShaderPlayer } from './shader-player'

export interface Player {
  readonly element: HTMLElement
  /** Apply the parts of `state` flagged in `changed` (never `wallpaper`: that means a new player). */
  apply(state: WallpaperHostState, changed: StateChanges): void
  pointer(pointer: PointerState): void
  audio(bins: Float32Array, level: number): void
  /** Release everything: media, GL context, listeners. The element is removed from the DOM. */
  destroy(): void
}

export type ReportError = (message: string) => void

export function createPlayer(info: WallpaperInfo, state: WallpaperHostState, reportError: ReportError): Player {
  switch (info.manifest.type) {
    case 'web':
      return createWebPlayer(info, state)
    case 'video':
    case 'image':
      return createMediaPlayer(info, state, reportError)
    case 'shader':
      return createShaderPlayer(info, state, reportError)
  }
}
