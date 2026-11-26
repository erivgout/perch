import type { MateAction } from '../../types'

/**
 * Everything that varies between Pip's actions, in bird-local px at scale 1 (facing right,
 * origin at the feet, y down). Poses are plain numbers so any two can be blended.
 */
export interface Pose {
  /** Body raised off the feet (hop). */
  lift: number
  /** 1 = rest, < 1 squashed, > 1 stretched. Applied about the feet. */
  squash: number
  /** Body rotation about the hips, radians, + = nose down. */
  lean: number
  /** 0..1 puffed-up feathers. */
  fluff: number
  /** 0..1 body lowered over tucked legs. */
  crouch: number
  headX: number
  headY: number
  headTilt: number
  /** 0 closed, 1 open, > 1 wide (alarmed). */
  eyeOpen: number
  /** 0..1 eyes become happy arcs. */
  happy: number
  beakOpen: number
  /** Near-wing angle offset from folded, radians, + = up and back. */
  wing: number
  /** 0..1 how far the wings are opened (length and far wing visibility). */
  spread: number
  tail: number
  legSpread: number
  /** 0..1 legs hang loose instead of standing. */
  dangle: number
  blush: number
}

export const REST: Pose = {
  lift: 0,
  squash: 1,
  lean: 0,
  fluff: 0,
  crouch: 0,
  headX: 0,
  headY: 0,
  headTilt: 0,
  eyeOpen: 1,
  happy: 0,
  beakOpen: 0,
  wing: 0,
  spread: 0,
  tail: 0,
  legSpread: 9,
  dangle: 0,
  blush: 0.35
}

const KEYS = Object.keys(REST) as (keyof Pose)[]

export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const out = { ...a }
  for (const k of KEYS) out[k] = a[k] + (b[k] - a[k]) * t
  return out
}

/** Seconds to cross-fade into an action. Landing must hit instantly to read as an impact. */
export function blendTime(action: MateAction): number {
  if (action === 'land') return 0.04
  if (action === 'sleep' || action === 'sit') return 0.45
  return 0.16
}

const TAU = Math.PI * 2

/**
 * Target pose for an action. `t` is a free-running clock, `at` the time in the action,
 * `hop` the walk phase in [0, 1).
 */
export function poseFor(action: MateAction, t: number, at: number, hop: number): Pose {
  const breathe = Math.sin(t * TAU * 0.4)
  switch (action) {
    case 'idle':
      return { ...REST, squash: 1 + 0.018 * breathe, tail: 0.05 * Math.sin(t * TAU * 0.23) }
    case 'walk': {
      const s = Math.sin(hop * Math.PI)
      return {
        ...REST,
        lift: 8 * s,
        squash: 0.88 + 0.18 * s,
        lean: 0.1 - 0.06 * s,
        tail: 0.12 - 0.3 * s,
        wing: 0.18 * s,
        dangle: 0.45 * s,
        legSpread: 6
      }
    }
    case 'sit':
      return {
        ...REST,
        crouch: 1,
        fluff: 0.65,
        squash: 0.95 + 0.015 * breathe,
        headY: 2,
        eyeOpen: 0.82,
        tail: 0.12
      }
    case 'sleep': {
      const slow = Math.sin(t * TAU * 0.22)
      return {
        ...REST,
        crouch: 1,
        fluff: 0.9,
        squash: 0.93 + 0.035 * slow,
        headX: -1,
        headY: 6 - 1.2 * slow,
        headTilt: 0.22,
        eyeOpen: 0,
        tail: 0.18,
        blush: 0.5
      }
    }
    case 'jump': {
      const flap = Math.sin(t * TAU * 7)
      return {
        ...REST,
        squash: 1.08 + 0.03 * flap,
        lean: -0.12,
        wing: 1.3 + 0.75 * flap,
        spread: 1,
        tail: 0.25,
        dangle: 0.7,
        legSpread: 5,
        headTilt: -0.1
      }
    }
    case 'fall': {
      const flutter = Math.sin(t * TAU * 11)
      return {
        ...REST,
        squash: 1.06,
        fluff: 0.45,
        wing: 1.55 + 0.3 * flutter,
        spread: 1,
        eyeOpen: 1.4,
        beakOpen: 0.85,
        tail: 0.45,
        dangle: 1,
        legSpread: 13,
        headTilt: -0.18,
        blush: 0.2
      }
    }
    case 'land': {
      const k = Math.exp(-at * 9)
      return {
        ...REST,
        squash: 1 - 0.3 * k * Math.cos(at * 22),
        wing: 0.7 * k,
        spread: 0.5 * k,
        eyeOpen: 1 - 0.55 * k,
        legSpread: 9 + 6 * k,
        tail: 0.3 * k
      }
    }
    case 'dragged': {
      const kick = Math.sin(t * TAU * 1.6)
      return {
        ...REST,
        squash: 1.07,
        wing: 0.55 + 0.18 * Math.sin(t * TAU * 2.3),
        spread: 0.55,
        beakOpen: 0.25,
        tail: 0.2,
        dangle: 1,
        legSpread: 8 + 3 * kick,
        blush: 0.45
      }
    }
    case 'pet': {
      const wiggle = Math.sin(t * TAU * 1.8)
      return {
        ...REST,
        squash: 0.97 + 0.04 * Math.sin(t * TAU * 3.6),
        fluff: 0.55,
        headTilt: 0.28 + 0.12 * wiggle,
        headX: 1,
        happy: 1,
        beakOpen: 0.35,
        wing: 0.3 + 0.15 * Math.sin(t * TAU * 6),
        spread: 0.2,
        tail: 0.25 + 0.1 * wiggle,
        blush: 1
      }
    }
    case 'wave':
      return {
        ...REST,
        lean: -0.06,
        headTilt: -0.16,
        eyeOpen: 1.05,
        happy: 0.35,
        beakOpen: 0.4,
        wing: 1.2 + 0.4 * Math.sin(at * TAU * 2.4),
        spread: 0.6,
        tail: 0.12,
        blush: 0.6
      }
  }
}
