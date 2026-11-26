import type { MateAction } from '../types'
import { clampToPiece, type Surface } from './surfaces'
import { TUNING } from './tuning'

export type Rng = () => number

const between = (rng: Rng, [lo, hi]: readonly [number, number]): number => lo + rng() * (hi - lo)

/** How long a resting action lasts before the mate decides again. Moving and airborne actions end by themselves. */
export function durationFor(action: MateAction, rng: Rng, activity: number): number {
  switch (action) {
    case 'idle':
      return between(rng, TUNING.idleTime) * (1.5 - activity)
    case 'sit':
      return between(rng, TUNING.sitTime)
    case 'sleep':
      return between(rng, TUNING.sleepTime)
    case 'land':
      return TUNING.landTime
    case 'wave':
      return TUNING.waveTime
    case 'pet':
      return TUNING.petTime
    default:
      return Infinity
  }
}

export type IdleChoice = 'walk' | 'jump' | 'sit' | 'wave' | 'idle'

/** What follows a finished idle. Without `roam` it never walks or jumps. */
export function chooseAfterIdle(rng: Rng, activity: number, roam: boolean): IdleChoice {
  const walk = roam ? TUNING.walkWeightBase + TUNING.walkWeightPerActivity * activity : 0
  const jump = roam ? TUNING.jumpWeightBase + TUNING.jumpWeightPerActivity * activity : 0
  const sit = TUNING.sitWeightBase + TUNING.sitWeightPerCalm * (1 - activity)
  let r = rng() * (walk + jump + sit + TUNING.waveWeight + TUNING.idleWeight)
  if ((r -= walk) < 0) return 'walk'
  if ((r -= jump) < 0) return 'jump'
  if ((r -= sit) < 0) return 'sit'
  if ((r -= TUNING.waveWeight) < 0) return 'wave'
  return 'idle'
}

/** What follows a finished sit: a long rest ends in sleep more often for a calm mate. */
export function chooseAfterSit(rng: Rng, activity: number): 'sleep' | 'idle' {
  return rng() < TUNING.sleepChanceBase + TUNING.sleepChancePerCalm * (1 - activity) ? 'sleep' : 'idle'
}

/** A random standing spot on `piece`, or null when it would be too short a walk. */
export function pickWalkTarget(rng: Rng, piece: Surface, x: number, bodyWidth: number): number | null {
  const target = clampToPiece(piece, piece.left + rng() * (piece.right - piece.left), bodyWidth)
  return Math.abs(target - x) < TUNING.minWalkDistance ? null : target
}

/** A random standing spot on another surface within horizontal jump range, or null. */
export function pickJumpTarget(
  rng: Rng,
  surfaces: readonly Surface[],
  from: Surface,
  x: number,
  bodyWidth: number
): { surface: Surface; x: number } | null {
  const hw = bodyWidth / 2
  const reach = (s: Surface): [number, number] => [
    Math.max(s.left + hw, x - TUNING.jumpRange),
    Math.min(s.right - hw, x + TUNING.jumpRange)
  ]
  const candidates = surfaces.filter((s) => {
    if (s === from) return false
    const [lo, hi] = reach(s)
    return lo <= hi
  })
  if (candidates.length === 0) return null
  const surface = candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))]
  const [lo, hi] = reach(surface)
  return { surface, x: lo + rng() * (hi - lo) }
}
