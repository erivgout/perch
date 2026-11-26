import type { WallpaperSettings } from '@shared/types'

/** The wallpaper after `current` in `ids`: the next one (wrapping), or a random different one. */
export function nextWallpaperId(
  ids: readonly string[],
  current: string | null,
  order: WallpaperSettings['rotation']['order'],
  random: () => number
): string | null {
  if (ids.length === 0) return null
  const index = current === null ? -1 : ids.indexOf(current)
  if (order === 'sequential') return ids[(index + 1) % ids.length]
  const others = ids.filter((id) => id !== current)
  if (others.length === 0) return ids[0]
  return others[Math.floor(random() * others.length)]
}

/**
 * Advance every display: displays with their own assignment get a new assignment, the rest share
 * `defaultWallpaperId`, which is advanced once.
 */
export function advanceWallpapers(
  draft: WallpaperSettings,
  displayKeys: readonly string[],
  ids: readonly string[],
  random: () => number
): void {
  const order = draft.rotation.order
  let usesDefault = displayKeys.length === 0
  for (const key of displayKeys) {
    const assigned = draft.assignments[key]
    if (assigned === undefined) {
      usesDefault = true
      continue
    }
    const next = nextWallpaperId(ids, assigned, order, random)
    if (next !== null) draft.assignments[key] = next
  }
  if (usesDefault) {
    const next = nextWallpaperId(ids, draft.defaultWallpaperId, order, random)
    if (next !== null) draft.defaultWallpaperId = next
  }
}
