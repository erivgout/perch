import { describe, expect, it } from 'vitest'
import type { MateAction } from '../../types'
import {
  BONES,
  POSE_SIZE,
  type PoseInput,
  SLOT_CLOSED,
  SLOT_FEET,
  SLOT_HANG,
  SLOT_HAPPY,
  SLOT_SEAT,
  SLOT_YAW,
  blendPoses,
  createPose,
  damp,
  smoothstep,
  springStep,
  walkPhaseRate,
  writePose
} from './pose'

const ACTIONS: MateAction[] = ['idle', 'walk', 'sit', 'sleep', 'jump', 'fall', 'land', 'dragged', 'pet', 'wave']
const input = (action: MateAction, extra: Partial<PoseInput> = {}): PoseInput => ({
  action,
  time: 1.3,
  actionTime: 0.4,
  vx: 0,
  vy: 0,
  facing: 1,
  walkPhase: 0,
  swing: 0,
  ...extra
})
const at = (pose: Float32Array, bone: (typeof BONES)[number], axis: 0 | 1 | 2): number =>
  pose[BONES.indexOf(bone) * 3 + axis]

describe('writePose', () => {
  it.each(ACTIONS)('%s: finite angles and anchor weights summing to 1', (action) => {
    const pose = createPose()
    for (const actionTime of [0, 0.03, 0.2, 1, 7]) {
      writePose(pose, input(action, { actionTime, vx: 80, vy: 300, swing: 0.2 }))
      expect(pose.every(Number.isFinite)).toBe(true)
      expect(pose[SLOT_FEET] + pose[SLOT_SEAT] + pose[SLOT_HANG]).toBeCloseTo(1)
    }
  })

  it('never leaves the arms in the T-pose while resting', () => {
    const pose = createPose()
    for (const action of ['idle', 'sit', 'sleep', 'pet', 'land'] as const) {
      writePose(pose, input(action))
      expect(at(pose, 'leftUpperArm', 2)).toBeLessThan(-0.6)
      expect(at(pose, 'rightUpperArm', 2)).toBeGreaterThan(0.6)
    }
  })

  it('walks with opposite legs and turns towards facing', () => {
    const pose = createPose()
    writePose(pose, input('walk', { vx: 70, walkPhase: Math.PI / 2 }))
    expect(at(pose, 'leftUpperLeg', 0) * at(pose, 'rightUpperLeg', 0)).toBeLessThan(0)
    expect(pose[SLOT_YAW]).toBeGreaterThan(0.5)
    writePose(pose, input('walk', { vx: -70, facing: -1, walkPhase: Math.PI / 2 }))
    expect(pose[SLOT_YAW]).toBeLessThan(-0.5)
  })

  it('anchors seated poses at the seat and closes the eyes when asleep', () => {
    const pose = createPose()
    writePose(pose, input('sit'))
    expect(pose[SLOT_SEAT]).toBe(1)
    expect(at(pose, 'leftUpperLeg', 0)).toBeCloseTo(-Math.PI / 2)
    writePose(pose, input('sleep'))
    expect(pose[SLOT_CLOSED]).toBe(1)
    writePose(pose, input('pet'))
    expect(pose[SLOT_HAPPY]).toBe(1)
  })

  it('crouches on landing and recovers', () => {
    const pose = createPose()
    writePose(pose, input('land', { actionTime: 0.06 }))
    const deep = at(pose, 'leftLowerLeg', 0)
    writePose(pose, input('land', { actionTime: 0.5 }))
    expect(deep).toBeGreaterThan(1.2)
    expect(at(pose, 'leftLowerLeg', 0)).toBeLessThan(0.2)
  })
})

describe('blending', () => {
  it('cross-fades every slot except the damped yaw', () => {
    const from = new Float32Array(POSE_SIZE).fill(0)
    const to = new Float32Array(POSE_SIZE).fill(2)
    const out = new Float32Array(POSE_SIZE).fill(9)
    blendPoses(out, from, to, 0.25)
    expect(out[0]).toBeCloseTo(0.5)
    expect(out[SLOT_FEET]).toBeCloseTo(0.5)
    expect(out[SLOT_YAW]).toBe(9)
  })

  it('smoothstep is clamped and eased', () => {
    expect(smoothstep(-1)).toBe(0)
    expect(smoothstep(0.5)).toBeCloseTo(0.5)
    expect(smoothstep(2)).toBe(1)
    expect(smoothstep(0.1)).toBeLessThan(0.1)
  })

  it('damp is frame-rate independent', () => {
    let a = 0
    for (let i = 0; i < 10; i++) a = damp(a, 1, 5, 0.01)
    expect(a).toBeCloseTo(damp(0, 1, 5, 0.1))
  })

  it('spring settles on its target', () => {
    const s = new Float32Array(2)
    for (let i = 0; i < 600; i++) springStep(s, 0.4, 60, 5, 1 / 60)
    expect(s[0]).toBeCloseTo(0.4, 3)
  })

  it('walk cycle keeps pace with speed and ignores direction', () => {
    expect(walkPhaseRate(-70, 220)).toBeCloseTo(walkPhaseRate(70, 220))
    expect(walkPhaseRate(140, 220)).toBeCloseTo(2 * walkPhaseRate(70, 220))
    expect(walkPhaseRate(70, 440)).toBeCloseTo(walkPhaseRate(70, 220) / 2)
  })
})
