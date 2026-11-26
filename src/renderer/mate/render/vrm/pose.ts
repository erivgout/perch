/**
 * Procedural poses for the humanoid's normalized bones, as flat Float32Arrays so blending allocates nothing.
 *
 * Angles are XYZ Euler radians in the VRM 1.0 normalized frame (model faces +Z, its left is +X):
 * negative x swings a limb forward, positive x bends the spine / head forward, positive lower-leg x
 * bends the knee, negative left-upper-arm z (positive right) lowers an arm from the T-pose.
 */
import type { MateAction } from '../../types'

export const BONES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'head',
  'leftUpperArm',
  'leftLowerArm',
  'leftHand',
  'rightUpperArm',
  'rightLowerArm',
  'rightHand',
  'leftUpperLeg',
  'leftLowerLeg',
  'leftFoot',
  'rightUpperLeg',
  'rightLowerLeg',
  'rightFoot'
] as const

export type PoseBone = (typeof BONES)[number]

const B = Object.fromEntries(BONES.map((name, i) => [name, i * 3])) as Record<PoseBone, number>

const EXTRA = BONES.length * 3
/** How the model is anchored to (state.x, state.y); the three weights sum to 1. */
export const SLOT_FEET = EXTRA
export const SLOT_SEAT = EXTRA + 1
export const SLOT_HANG = EXTRA + 2
/** Body yaw, radians, positive turns towards screen right. Damped, not cross-faded. */
export const SLOT_YAW = EXTRA + 3
/** 0..1, how much the head turns towards the look target. */
export const SLOT_LOOK = EXTRA + 4
export const SLOT_HAPPY = EXTRA + 5
export const SLOT_CLOSED = EXTRA + 6
export const SLOT_SURPRISED = EXTRA + 7
export const SLOT_MOUTH = EXTRA + 8
export const POSE_SIZE = EXTRA + 9

export interface PoseInput {
  action: MateAction
  /** Seconds since the renderer started; drives idle motion. */
  time: number
  actionTime: number
  vx: number
  vy: number
  facing: 1 | -1
  /** Walk cycle phase, radians. */
  walkPhase: number
  /** Current swing of a dragged body (radians, counter-clockwise on screen). */
  swing: number
}

export function createPose(): Float32Array {
  return new Float32Array(POSE_SIZE)
}

function set(out: Float32Array, bone: PoseBone, x: number, y: number, z: number): void {
  const o = B[bone]
  out[o] = x
  out[o + 1] = y
  out[o + 2] = z
}

function add(out: Float32Array, bone: PoseBone, x: number, y: number, z: number): void {
  const o = B[bone]
  out[o] += x
  out[o + 1] += y
  out[o + 2] += z
}

function anchor(out: Float32Array, feet: number, seat: number, hang: number): void {
  out[SLOT_FEET] = feet
  out[SLOT_SEAT] = seat
  out[SLOT_HANG] = hang
}

/**
 * Mirror-symmetric arm pose: `down` lowers from the T-pose, `forward` swings forward, `bend` bends the elbow,
 * `inward` turns the bent forearms towards each other.
 */
function arms(out: Float32Array, down: number, forward: number, bend: number, inward = 0): void {
  set(out, 'leftUpperArm', -forward, -inward, -down)
  set(out, 'rightUpperArm', -forward, inward, down)
  set(out, 'leftLowerArm', 0, -bend, 0)
  set(out, 'rightLowerArm', 0, bend, 0)
}

function legs(out: Float32Array, thigh: number, knee: number, foot: number, spread: number): void {
  set(out, 'leftUpperLeg', -thigh, 0, spread)
  set(out, 'rightUpperLeg', -thigh, 0, -spread)
  set(out, 'leftLowerLeg', knee, 0, 0)
  set(out, 'rightLowerLeg', knee, 0, 0)
  set(out, 'leftFoot', foot, 0, 0)
  set(out, 'rightFoot', foot, 0, 0)
}

const TAU = Math.PI * 2

function standing(out: Float32Array, t: number): void {
  const breath = Math.sin((t * TAU) / 3.6)
  const shift = Math.sin((t * TAU) / 7.3)
  set(out, 'hips', 0, 0, 0.025 * shift)
  set(out, 'spine', 0.02, 0, -0.03 * shift)
  set(out, 'chest', 0.015 * breath, 0, 0)
  set(out, 'neck', 0, 0, 0.01 * shift)
  set(out, 'head', 0.03 - 0.01 * breath, 0, 0)
  arms(out, 1.22 + 0.02 * breath, 0.05, 0.18)
  set(out, 'leftHand', 0, 0, -0.1)
  set(out, 'rightHand', 0, 0, 0.1)
  legs(out, 0, 0.02, -0.02, 0.03)
  // The leg on the weight side straightens, the other relaxes.
  add(out, 'leftUpperLeg', -0.04 * Math.max(0, shift), 0, 0)
  add(out, 'leftLowerLeg', 0.08 * Math.max(0, shift), 0, 0)
  add(out, 'rightUpperLeg', 0.04 * Math.min(0, shift), 0, 0)
  add(out, 'rightLowerLeg', -0.08 * Math.min(0, shift), 0, 0)
  anchor(out, 1, 0, 0)
  out[SLOT_YAW] = 0
  out[SLOT_LOOK] = 1
}

function seated(out: Float32Array, t: number, facing: 1 | -1): void {
  out.fill(0)
  const breath = Math.sin((t * TAU) / 4)
  set(out, 'spine', 0.08, 0, 0)
  set(out, 'chest', 0.02 * breath, 0, 0)
  set(out, 'head', 0.04, 0, 0)
  arms(out, 1.3, 0.3, 0.25, 0.2)
  set(out, 'leftHand', 0, 0, -0.3)
  set(out, 'rightHand', 0, 0, 0.3)
  // Thighs flat along the ledge, shins hanging, feet idly swinging in turn.
  legs(out, Math.PI / 2, Math.PI / 2, 0.25, 0.1)
  add(out, 'leftLowerLeg', 0.22 * Math.sin(t * 2.1), 0, 0)
  add(out, 'rightLowerLeg', 0.22 * Math.sin(t * 2.1 + 2.2), 0, 0)
  anchor(out, 0, 1, 0)
  out[SLOT_YAW] = 0.35 * facing
  out[SLOT_LOOK] = 1
}

/** Writes the target pose for `input` into `out`. */
export function writePose(out: Float32Array, input: PoseInput): void {
  const { time: t, actionTime: at, vx, vy, facing } = input
  switch (input.action) {
    case 'idle': {
      out.fill(0)
      standing(out, t)
      break
    }
    case 'wave': {
      out.fill(0)
      standing(out, t)
      // Right arm out and up, forearm upright and waving from the elbow.
      set(out, 'rightUpperArm', -0.25, 0, -0.35)
      set(out, 'rightLowerArm', 0, 0, -1.25 + 0.4 * Math.sin(at * 9))
      set(out, 'rightHand', 0, 0, -0.15)
      set(out, 'head', 0.02, 0, -0.1)
      out[SLOT_HAPPY] = 0.6
      out[SLOT_LOOK] = 0.7
      break
    }
    case 'pet': {
      out.fill(0)
      standing(out, t)
      const sway = Math.sin(at * 3.2)
      set(out, 'neck', 0, 0, 0.1)
      set(out, 'head', 0.08, 0.05 * sway, 0.22 + 0.06 * sway)
      set(out, 'spine', 0.04, 0, -0.04 * sway)
      arms(out, 1.3, 0.3, 1.0, 0.6)
      out[SLOT_HAPPY] = 1
      out[SLOT_LOOK] = 0.3
      break
    }
    case 'walk': {
      out.fill(0)
      const amount = Math.min(1, Math.abs(vx) / 40)
      const s = Math.sin(input.walkPhase) * amount
      const c = Math.cos(input.walkPhase) * amount
      set(out, 'hips', 0, 0.08 * s, 0)
      set(out, 'spine', 0.08, -0.08 * s, 0)
      set(out, 'head', 0.02, 0, 0)
      arms(out, 1.25, 0, 0.3)
      add(out, 'leftUpperArm', 0.4 * s, 0, 0)
      add(out, 'rightUpperArm', -0.4 * s, 0, 0)
      // A knee bends while its thigh swings forward.
      set(out, 'leftUpperLeg', -0.38 * s, 0, 0.02)
      set(out, 'rightUpperLeg', 0.38 * s, 0, -0.02)
      set(out, 'leftLowerLeg', 0.1 + 0.75 * Math.max(0, c), 0, 0)
      set(out, 'rightLowerLeg', 0.1 + 0.75 * Math.max(0, -c), 0, 0)
      set(out, 'leftFoot', 0.3 * s * Math.max(0, -c) - 0.1 * Math.max(0, c), 0, 0)
      set(out, 'rightFoot', -0.3 * s * Math.max(0, c) - 0.1 * Math.max(0, -c), 0, 0)
      anchor(out, 1, 0, 0)
      out[SLOT_YAW] = 1.25 * facing
      out[SLOT_LOOK] = 0.3
      break
    }
    case 'sit': {
      seated(out, t, facing)
      break
    }
    case 'sleep': {
      out.fill(0)
      const breath = Math.sin((t * TAU) / 5.5)
      set(out, 'spine', 0.25, 0, 0)
      set(out, 'chest', 0.12 + 0.03 * breath, 0, 0)
      set(out, 'neck', 0.3, 0, 0.05)
      set(out, 'head', 0.35 - 0.03 * breath, 0, 0.12)
      // Hands in the lap.
      arms(out, 1.2, 0.35, 1.1, 0.7)
      legs(out, Math.PI / 2, Math.PI / 2 - 0.1, 0.35, 0.08)
      anchor(out, 0, 1, 0)
      out[SLOT_YAW] = 0.25 * facing
      out[SLOT_CLOSED] = 1
      break
    }
    case 'jump': {
      out.fill(0)
      // Rising: a stretched-out leap with arms reaching ahead. Falling: legs gather under the body to land.
      const rise = (1 - Math.tanh(vy / 400)) / 2
      const drop = 1 - rise
      set(out, 'spine', 0.15 * rise + 0.1 * drop, 0, 0)
      set(out, 'head', -0.1 * rise, 0, 0)
      arms(out, 0.3 + 0.2 * drop, 1.1 * rise + 0.3 * drop, 0.35)
      set(out, 'leftUpperLeg', -(1.0 * rise + 0.55 * drop), 0, 0.05)
      set(out, 'leftLowerLeg', 0.5 * rise + 0.9 * drop, 0, 0)
      set(out, 'rightUpperLeg', 0.35 * rise - 0.4 * drop, 0, -0.05)
      set(out, 'rightLowerLeg', 1.1 * rise + 0.8 * drop, 0, 0)
      set(out, 'leftFoot', 0.2, 0, 0)
      set(out, 'rightFoot', 0.4 * rise, 0, 0)
      anchor(out, 1, 0, 0)
      out[SLOT_YAW] = 1.1 * facing
      out[SLOT_HAPPY] = 0.3
      break
    }
    case 'fall': {
      out.fill(0)
      // Arms windmilling above the shoulders, legs kicking out of step.
      const f = at * 11
      set(out, 'spine', -0.12, 0, 0.05 * Math.sin(f * 0.5))
      set(out, 'head', -0.2, 0, 0.08 * Math.sin(f * 0.5))
      set(out, 'leftUpperArm', -0.3 * Math.sin(f), 0, 0.35 + 0.45 * Math.sin(f))
      set(out, 'rightUpperArm', -0.3 * Math.sin(f + 1.7), 0, -0.35 - 0.45 * Math.sin(f + 1.7))
      set(out, 'leftLowerArm', 0, 0, 0.4 + 0.4 * Math.sin(f + 1))
      set(out, 'rightLowerArm', 0, 0, -0.4 - 0.4 * Math.sin(f + 2.7))
      set(out, 'leftUpperLeg', -0.35 - 0.4 * Math.sin(f * 0.9), 0, 0.3 + 0.15 * Math.sin(f * 0.7))
      set(out, 'rightUpperLeg', -0.35 + 0.4 * Math.sin(f * 0.9), 0, -0.3 + 0.15 * Math.sin(f * 0.7 + 2))
      set(out, 'leftLowerLeg', 0.9 + 0.5 * Math.sin(f * 0.9 + 1), 0, 0)
      set(out, 'rightLowerLeg', 0.9 - 0.5 * Math.sin(f * 0.9 + 1), 0, 0)
      set(out, 'leftFoot', 0.4, 0, 0)
      set(out, 'rightFoot', 0.4, 0, 0)
      anchor(out, 1, 0, 0)
      out[SLOT_SURPRISED] = 1
      out[SLOT_MOUTH] = 0.6
      break
    }
    case 'land': {
      out.fill(0)
      // Quick squash on impact, springing back up.
      const c = Math.min(1, at / 0.05) * Math.exp(-Math.max(0, at - 0.05) / 0.12)
      set(out, 'spine', 0.4 * c, 0, 0)
      set(out, 'head', -0.15 * c, 0, 0)
      arms(out, 1.25 - 0.55 * c, 0.4 * c, 0.2 + 0.3 * c)
      legs(out, 1.1 * c, 1.9 * c + 0.02, -0.8 * c, 0.05 + 0.1 * c)
      anchor(out, 1, 0, 0)
      break
    }
    case 'dragged': {
      out.fill(0)
      // Hanging from the scruff: limbs dangle towards the ground against the body's swing, and float up when yanked down.
      const hang = -0.8 * input.swing
      const flop = Math.sin(t * 2.3)
      const lift = Math.max(0, Math.tanh(vy / 1200))
      set(out, 'spine', 0.08, 0, 0)
      set(out, 'neck', 0.1, 0, 0)
      set(out, 'head', 0.2, 0, 0.08 * flop)
      arms(out, 1.05 - 0.6 * lift, 0.35, 0.55)
      add(out, 'leftUpperArm', 0, 0, hang)
      add(out, 'rightUpperArm', 0, 0, hang)
      set(out, 'leftHand', 0.3, 0, -0.3)
      set(out, 'rightHand', 0.3, 0, 0.3)
      legs(out, 0.3, 0.8, 0.7, 0.08)
      add(out, 'leftUpperLeg', 0.15 + 0.06 * flop + 0.3 * lift, 0, hang)
      add(out, 'rightUpperLeg', -0.1 - 0.06 * flop + 0.3 * lift, 0, hang)
      add(out, 'rightLowerLeg', 0.3, 0, 0)
      anchor(out, 0, 0, 1)
      out[SLOT_SURPRISED] = 0.5
      out[SLOT_LOOK] = 0.5
      break
    }
  }
}

/** Seconds to cross-fade into `action`; landing must react at once. */
export function blendDuration(action: MateAction): number {
  return action === 'land' ? 0.06 : action === 'fall' || action === 'dragged' ? 0.15 : 0.3
}

export function smoothstep(t: number): number {
  const c = Math.min(1, Math.max(0, t))
  return c * c * (3 - 2 * c)
}

/** Frame-rate independent exponential approach of `current` towards `target`. */
export function damp(current: number, target: number, rate: number, dt: number): number {
  return target + (current - target) * Math.exp(-rate * dt)
}

/** out = from + (to - from) * w, slot by slot, except the damped yaw. */
export function blendPoses(out: Float32Array, from: Float32Array, to: Float32Array, w: number): void {
  for (let i = 0; i < POSE_SIZE; i++) {
    if (i !== SLOT_YAW) out[i] = from[i] + (to[i] - from[i]) * w
  }
}

/** One step of a damped spring; state is [position, velocity], updated in place. */
export function springStep(state: Float32Array, target: number, stiffness: number, damping: number, dt: number): void {
  const accel = stiffness * (target - state[0]) - damping * state[1]
  state[1] += accel * dt
  state[0] += state[1] * dt
}

/** Walk cycle rate (radians/s) so the feet keep pace with the ground at `speed` px/s. */
export function walkPhaseRate(speed: number, standHeightPx: number): number {
  return (Math.abs(speed) / (0.55 * standHeightPx)) * Math.PI * 2
}
