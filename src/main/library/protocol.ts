import { protocol } from 'electron'
import { MATE_SCHEME, WALLPAPER_SCHEME } from '@shared/defaults'
import type { Library } from '../contracts'
import { createHandler, mateResolver, wallpaperResolver } from './serve'

const privileges = { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }

/** Must run before the app's `ready` event. */
export function registerSchemes(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: WALLPAPER_SCHEME, privileges },
    { scheme: MATE_SCHEME, privileges }
  ])
}

/** Serve `perch-wp://` and `perch-mate://` on the default session. Call after `ready`. */
export function installProtocolHandlers(library: Library): void {
  protocol.handle(WALLPAPER_SCHEME, createHandler(wallpaperResolver(library)))
  protocol.handle(MATE_SCHEME, createHandler(mateResolver(library)))
}
