import type { AppState, PauseReason, PropertyDef, PropertyValue, Settings, WallpaperInfo, WallpaperType } from '@shared/types'

export type TypeFilter = WallpaperType | 'all'

export const TYPE_LABELS: Record<WallpaperType, string> = {
  web: 'Web',
  video: 'Video',
  image: 'Image',
  shader: 'Shader'
}

export function filterWallpapers(list: WallpaperInfo[], query: string, type: TypeFilter): WallpaperInfo[] {
  const q = query.trim().toLocaleLowerCase()
  return list.filter(
    (w) => (type === 'all' || w.manifest.type === type) && (!q || w.manifest.name.toLocaleLowerCase().includes(q))
  )
}

export function resolveValue(settings: Settings, wallpaperId: string, key: string, def: PropertyDef): PropertyValue {
  return settings.wallpaper.propertyValues[wallpaperId]?.[key] ?? def.default
}

export function hasOverrides(settings: Settings, wallpaperId: string): boolean {
  return Object.keys(settings.wallpaper.propertyValues[wallpaperId] ?? {}).length > 0
}

/** What each display is showing: the runtime when it reports one, otherwise what the settings say. */
export function displayWallpaperId(state: AppState, displayKey: string): string | null {
  const running = state.runtime.displays[displayKey]
  if (running) return running.wallpaperId
  return state.settings.wallpaper.assignments[displayKey] ?? state.settings.wallpaper.defaultWallpaperId
}

/** wallpaperId -> keys of the displays showing it, in display order. */
export function appliedDisplays(state: AppState): Map<string, string[]> {
  const map = new Map<string, string[]>()
  for (const d of state.displays) {
    const id = displayWallpaperId(state, d.key)
    if (id) map.set(id, [...(map.get(id) ?? []), d.key])
  }
  return map
}

const PAUSE_REASONS: Record<PauseReason, string> = {
  user: 'Paused by you',
  fullscreen: 'A fullscreen app is in front',
  maximized: 'A window is maximized',
  battery: 'Running on battery power',
  locked: 'Your PC is locked'
}

export function pauseReasonText(reason: PauseReason | null): string {
  return reason ? PAUSE_REASONS[reason] : 'Paused'
}

/** Strips Electron's "Error invoking remote method 'x': Error: " wrapper from IPC rejections. */
export function readableError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  const message = raw.replace(/^Error invoking remote method '[^']*':\s*/, '').replace(/^(\w*Error):\s*/, '')
  return message.trim() || 'Something went wrong.'
}
