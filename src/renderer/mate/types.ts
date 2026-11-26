/**
 * Contract inside the mate overlay page. Types only.
 *
 *   sim/index.ts          -> createMateSim(options, rng?): MateSim      (pure logic, no DOM)
 *   render/bird/index.ts  -> createBirdRenderer(): CharacterRenderer    (procedural 2D canvas)
 *   render/vrm/index.ts   -> createVrmRenderer(): CharacterRenderer     (three.js + VRM)
 *   main.ts               -> the app: wires window.perchMate, sim, renderer, input, bubbles
 *
 * Coordinates are overlay-local CSS px, origin top-left, y down.
 */
import type { MateCommand, MateEnvironment, MateInfo, Point, Size } from '@shared/types'

export type MateAction =
  | 'idle' // standing still
  | 'walk' // moving along its support
  | 'sit' // resting, awake
  | 'sleep'
  | 'jump' // deliberate airborne move to another perch (the bird flutters, a humanoid leaps)
  | 'fall' // airborne without control (support vanished, or released from a drag/throw)
  | 'land' // brief recovery right after touching down
  | 'dragged' // held by the cursor
  | 'pet' // happy reaction to being petted
  | 'wave' // greeting

export interface MateSimState {
  /** Anchor: bottom-centre of the body (the feet). */
  x: number
  y: number
  /** px / second */
  vx: number
  vy: number
  facing: 1 | -1
  action: MateAction
  /** Seconds spent in the current action. */
  actionTime: number
  /** What it stands on: a MateWindow id, 'floor' (top of the taskbar), or null while airborne/dragged. */
  support: string | null
  /** A point worth looking at (usually the cursor), or null. */
  lookAt: Point | null
}

export interface MateSimOptions {
  /** Collision body in CSS px, already multiplied by the user's scale. */
  bodyWidth: number
  bodyHeight: number
  /** 0..1, see MateSettings.activity. */
  activity: number
  roam: boolean
  perchOnWindows: boolean
  followCursor: boolean
}

export type MateSimEvent =
  | { type: 'action'; action: MateAction; previous: MateAction }
  | { type: 'landed'; impactSpeed: number }

export interface MateSim {
  readonly state: Readonly<MateSimState>
  setOptions(options: MateSimOptions): void
  /** Latest desktop layout. The sim derives walkable surfaces (visible window top edges + floor). */
  setEnvironment(env: MateEnvironment): void
  /** Advance by `dt` seconds (the app clamps dt to <= 0.05). Returns what happened this step. */
  step(dt: number): MateSimEvent[]
  /** Pointer went down on the mate. */
  startDrag(pointer: Point): void
  dragTo(pointer: Point): void
  /** Released: the sim throws the mate with the velocity of the last few dragTo samples. */
  endDrag(): void
  /** Petted (clicked without dragging, or stroked). */
  pet(): void
  /** comeHere / sleep / wake / reset. `say` is handled by the app, the sim ignores it. */
  command(command: MateCommand): void
}

export interface CharacterView {
  /** User scale (MateSettings.scale). */
  scale: number
  /** Latest cursor position, if known. */
  cursor: Point | null
}

export interface CharacterRenderer {
  /**
   * Root element. The app appends it to the overlay; the renderer sizes and positions it itself
   * (position: absolute) every `update`. It must not capture pointer events outside the character.
   */
  readonly element: HTMLElement
  /** Collision body in CSS px at scale 1. */
  readonly bodySize: Size
  load(mate: MateInfo): Promise<void>
  /** Called every animation frame. Draw the character with its feet at (state.x, state.y). */
  update(state: Readonly<MateSimState>, dt: number, view: CharacterView): void
  /** Is this overlay point on the character? Drives click-through toggling and grabbing. */
  hitTest(point: Point): boolean
  /** Overlay point just above the head, where a speech bubble's tail should point. */
  getBubbleAnchor(): Point
  dispose(): void
}
