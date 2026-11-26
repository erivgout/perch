import type { MateCommand, MateEnvironment, Point } from '@shared/types'
import type { MateAction, MateSim, MateSimEvent, MateSimOptions, MateSimState } from '../types'
import {
  chooseAfterIdle,
  chooseAfterSit,
  durationFor,
  pickJumpTarget,
  pickWalkTarget,
  type Rng
} from './behaviour'
import { planJump, stepFall } from './physics'
import {
  clamp,
  clampToPiece,
  deriveWorld,
  FLOOR,
  nearestPoint,
  pieceAt,
  surfaceBelow,
  type Surface,
  type World
} from './surfaces'
import { TUNING } from './tuning'

interface Jump {
  x0: number
  y0: number
  vx: number
  vy0: number
  t: number
  duration: number
  /** Target support id and point on it. */
  id: string
  x: number
  y: number
}

interface Drag {
  dx: number
  dy: number
  samples: { t: number; x: number; y: number }[]
}

const isFinitePoint = (p: Point): boolean => Number.isFinite(p.x) && Number.isFinite(p.y)

function sanitize(o: MateSimOptions): MateSimOptions {
  const size = (v: number) => (Number.isFinite(v) && v >= 1 ? v : 1)
  return {
    bodyWidth: size(o.bodyWidth),
    bodyHeight: size(o.bodyHeight),
    activity: Number.isFinite(o.activity) ? clamp(o.activity, 0, 1) : 0.5,
    roam: o.roam,
    perchOnWindows: o.perchOnWindows,
    followCursor: o.followCursor
  }
}

export function createMateSim(options: MateSimOptions, rng: Rng = Math.random): MateSim {
  let opts = sanitize(options)
  let env: MateEnvironment | null = null
  let world: World | null = null
  let cursor: Point | null = null
  let needsDrop = true
  let clock = 0
  /** Planned length of the current action. */
  let duration = Infinity
  let walkTarget = 0
  /** comeHere in progress: 'seek' may still jump, 'walk' only walks to the cursor. */
  let goal: 'seek' | 'walk' | null = null
  let jump: Jump | null = null
  let drag: Drag | null = null
  let events: MateSimEvent[] = []
  const look: Point = { x: 0, y: 0 }

  const state: MateSimState = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: 1,
    action: 'fall',
    actionTime: 0,
    support: null,
    lookAt: null
  }

  function setAction(next: MateAction): void {
    state.actionTime = 0
    duration = durationFor(next, rng, opts.activity)
    if (next === state.action) return
    events.push({ type: 'action', action: next, previous: state.action })
    state.action = next
  }

  function clampToWorld(): void {
    if (!world) return
    state.x = clamp(state.x, world.minX, world.maxX)
    state.y = clamp(state.y, world.minY, world.maxY)
  }

  function fall(): void {
    state.support = null
    jump = null
    setAction('fall')
  }

  function land(surface: Surface, x: number, impactSpeed: number): void {
    state.x = x
    state.y = surface.y
    state.vx = 0
    state.vy = 0
    state.support = surface.id
    jump = null
    events.push({ type: 'landed', impactSpeed })
    setAction('land')
  }

  function dropIn(): void {
    if (!world) return
    needsDrop = false
    state.x = world.minX + rng() * (world.maxX - world.minX)
    state.y = world.minY
    state.vx = 0
    state.vy = 0
    drag = null
    goal = null
    fall()
  }

  function startWalk(target: number): void {
    walkTarget = target
    setAction('walk')
  }

  function startJump(target: Surface, x: number): void {
    const plan = planJump(state.x, state.y, x, target.y)
    jump = { x0: state.x, y0: state.y, vx: plan.vx, vy0: plan.vy, t: 0, duration: plan.duration, id: target.id, x, y: target.y }
    state.support = null
    state.vx = plan.vx
    state.vy = plan.vy
    setAction('jump')
  }

  /** Where a point on support `id` in `prev` is in the current layout, or null if that edge is gone. */
  function follow(prev: MateEnvironment, id: string, x: number): Point | null {
    if (!world || !env) return null
    if (id === FLOOR) return { x: clamp(x, world.minX, world.maxX), y: world.floor.y }
    const old = prev.windows.find((w) => w.id === id)
    const now = env.windows.find((w) => w.id === id)
    if (!old || !now) return null
    const nx = now.rect.x + clamp(x - old.rect.x, 0, now.rect.width)
    const piece = pieceAt(world.surfaces, id, nx)
    return piece ? { x: nx, y: piece.y } : null
  }

  function relayout(next: MateEnvironment): void {
    const prev = env ?? next
    env = next
    world = deriveWorld(next, opts.bodyWidth, opts.bodyHeight, opts.perchOnWindows)
    cursor = isFinitePoint(next.cursor) ? { x: next.cursor.x, y: next.cursor.y } : null
    if (needsDrop) return dropIn()

    if (state.support) {
      const p = follow(prev, state.support, state.x)
      // A floor that dropped away (taskbar hid) is fallen to, not teleported to.
      if (!p || (state.support === FLOOR && p.y > state.y)) fall()
      else {
        walkTarget += p.x - state.x
        state.x = p.x
        state.y = p.y
      }
    } else if (jump) {
      const p = follow(prev, jump.id, jump.x)
      if (!p) fall()
      else if (p.x !== jump.x || p.y !== jump.y) {
        const target = pieceAt(world.surfaces, jump.id, p.x)
        if (target) startJump(target, p.x)
      }
    }
    clampToWorld()
    const piece = state.support ? pieceAt(world.surfaces, state.support, state.x) : null
    if (piece) walkTarget = clampToPiece(piece, walkTarget, opts.bodyWidth)
  }

  function seekCursor(piece: Surface): void {
    if (!world || !cursor) {
      goal = null
      return setAction('idle')
    }
    if (goal === 'seek' && surfaceBelow(world.surfaces, cursor) !== piece) {
      goal = 'walk'
      const best = nearestPoint(world.surfaces, cursor, opts.bodyWidth)
      if (best && best.surface !== piece) return startJump(best.surface, best.x)
    }
    goal = null
    const target = clampToPiece(piece, cursor.x, opts.bodyWidth)
    if (Math.abs(target - state.x) < 0.5) setAction('idle')
    else startWalk(target)
  }

  function decide(piece: Surface): void {
    if (goal) return seekCursor(piece)
    switch (state.action) {
      case 'sit':
        return setAction(chooseAfterSit(rng, opts.activity))
      case 'idle': {
        const choice = chooseAfterIdle(rng, opts.activity, opts.roam)
        if (choice === 'walk') {
          const target = pickWalkTarget(rng, piece, state.x, opts.bodyWidth)
          return target === null ? setAction('idle') : startWalk(target)
        }
        if (choice === 'jump') {
          const target = world && pickJumpTarget(rng, world.surfaces, piece, state.x, opts.bodyWidth)
          return target ? startJump(target.surface, target.x) : setAction('idle')
        }
        return setAction(choice)
      }
      default:
        return setAction('idle')
    }
  }

  function stepGrounded(dt: number): void {
    const piece = world && state.support ? pieceAt(world.surfaces, state.support, state.x) : null
    if (!piece) return fall()
    if (state.action === 'walk') {
      const dist = walkTarget - state.x
      const stride = TUNING.walkSpeed * dt
      if (Math.abs(dist) > stride) {
        state.vx = Math.sign(dist) * TUNING.walkSpeed
        state.x += Math.sign(dist) * stride
        return
      }
      state.x = walkTarget
    } else if (state.actionTime < duration) return
    state.vx = 0
    decide(piece)
  }

  function stepJump(j: Jump, dt: number): void {
    j.t += dt
    if (j.t >= j.duration) {
      const target = world && pieceAt(world.surfaces, j.id, j.x)
      if (!target) return fall()
      return land(target, j.x, Math.abs(j.vy0 + TUNING.gravity * j.duration))
    }
    state.x = j.x0 + j.vx * j.t
    state.y = j.y0 + j.vy0 * j.t + 0.5 * TUNING.gravity * j.t * j.t
    state.vx = j.vx
    state.vy = j.vy0 + TUNING.gravity * j.t
    clampToWorld()
  }

  /** Velocity over the last `throwWindow` seconds of drag samples. */
  function dragVelocity(d: Drag): void {
    const last = d.samples[d.samples.length - 1]
    const first = d.samples.find((s) => s.t >= clock - TUNING.throwWindow) ?? last
    const span = last.t - first.t
    let vx = span > 0 ? (last.x - first.x) / span : 0
    let vy = span > 0 ? (last.y - first.y) / span : 0
    const speed = Math.hypot(vx, vy)
    if (speed > TUNING.maxThrowSpeed) {
      vx *= TUNING.maxThrowSpeed / speed
      vy *= TUNING.maxThrowSpeed / speed
    }
    state.vx = vx
    state.vy = vy
  }

  function sample(d: Drag): void {
    d.samples.push({ t: clock, x: state.x, y: state.y })
    // Keep one sample older than the window so a velocity can always be measured across it.
    while (d.samples.length > 2 && d.samples[1].t < clock - TUNING.throwWindow) d.samples.shift()
    dragVelocity(d)
  }

  function updateLook(): void {
    const near =
      opts.followCursor &&
      cursor !== null &&
      state.action !== 'sleep' &&
      Math.hypot(cursor.x - state.x, cursor.y - (state.y - opts.bodyHeight / 2)) <= TUNING.lookRadius
    if (near && cursor) {
      look.x = cursor.x
      look.y = cursor.y
      state.lookAt = look
    } else state.lookAt = null
  }

  return {
    state,

    setOptions(o) {
      opts = sanitize(o)
      if (env) relayout(env)
    },

    setEnvironment(next) {
      relayout(next)
      updateLook()
    },

    step(dt) {
      const d = Number.isFinite(dt) && dt > 0 ? Math.min(dt, TUNING.maxDt) : 0
      clock += d
      state.actionTime += d
      if (world && !drag) {
        if (jump) stepJump(jump, d)
        else if (state.support) stepGrounded(d)
        else if (d > 0) {
          const hit = stepFall(state, d, world)
          if (hit) land(hit.surface, hit.x, hit.impactSpeed)
        }
      }
      if (state.vx > 1) state.facing = 1
      else if (state.vx < -1) state.facing = -1
      updateLook()
      const out = events
      events = []
      return out
    },

    startDrag(pointer) {
      if (!isFinitePoint(pointer)) return
      drag = { dx: state.x - pointer.x, dy: state.y - pointer.y, samples: [{ t: clock, x: state.x, y: state.y }] }
      jump = null
      goal = null
      state.support = null
      state.vx = 0
      state.vy = 0
      setAction('dragged')
    },

    dragTo(pointer) {
      if (!drag || !isFinitePoint(pointer)) return
      state.x = pointer.x + drag.dx
      state.y = pointer.y + drag.dy
      clampToWorld()
      sample(drag)
    },

    endDrag() {
      if (!drag) return
      sample(drag)
      drag = null
      fall()
    },

    pet() {
      if (!state.support) return
      goal = null
      setAction('pet')
    },

    command(c: MateCommand) {
      switch (c.type) {
        case 'comeHere': {
          if (drag) return
          goal = 'seek'
          const piece = world && state.support ? pieceAt(world.surfaces, state.support, state.x) : null
          if (piece) seekCursor(piece)
          return
        }
        case 'sleep':
          if (!state.support) return
          goal = null
          return setAction('sleep')
        case 'wake':
          if (state.action === 'sleep') setAction('idle')
          return
        case 'reset':
          needsDrop = true
          return dropIn()
        case 'say':
          return
      }
    }
  }
}
