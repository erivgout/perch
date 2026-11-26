import type { Point } from '@shared/types'
import type { CharacterRenderer, MateAction } from '../../types'
import { drawBird, drawHeart, drawShadow, drawZ, geometry } from './draw'
import { type Pose, blendTime, mixPose, poseFor } from './pose'

/** Canvas box at scale 1, with the feet at ORIGIN: room for flapping wings, swinging and drifting z's. */
const BOX_W = 180
const BOX_H = 190
const ORIGIN_X = 90
const ORIGIN_Y = 156
/** Ground covered per hop, px at scale 1. */
const HOP_LENGTH = 24
/** Grace around the visible body for hit testing, CSS px. */
const HIT_GRACE = 3
const HIT_ALPHA = 100

interface Spring {
  x: number
  v: number
}

interface Particle {
  kind: 'z' | 'heart'
  x: number
  y: number
  dir: number
  age: number
  life: number
  seed: number
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))
const approach = (dt: number, rate: number): number => 1 - Math.exp(-dt * rate)
const smoothstep = (t: number): number => t * t * (3 - 2 * t)

function stepSpring(s: Spring, target: number, k: number, damping: number, dt: number): void {
  s.v += ((target - s.x) * k - s.v * damping) * dt
  s.x += s.v * dt
}

function makeCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.style.cssText = 'position:absolute;left:0;top:0;'
  return c
}

export function createBirdRenderer(): CharacterRenderer {
  const element = document.createElement('div')
  element.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;will-change:transform;'
  const bodyCanvas = makeCanvas()
  const fxCanvas = makeCanvas()
  element.append(bodyCanvas, fxCanvas)
  // Read back on every mouse move for pixel-exact hit tests; the canvas is small, so CPU-backed is fine.
  const ctx = bodyCanvas.getContext('2d', { willReadFrequently: true })!
  const fx = fxCanvas.getContext('2d')!

  let clock = 0
  let hop = 0
  let action: MateAction | null = null
  let from: Pose | null = null
  let blend = 1
  let pose = poseFor('idle', 0, 0, 0)
  let facing = 1
  const look = { x: 0, y: 0 }
  let blinkIn = 2
  let blinkAge = -1
  let curiousTilt = 0
  let curiousTarget = 0
  let curiousIn = 3
  const crest: Spring = { x: 0, v: 0 }
  const tail: Spring = { x: 0, v: 0 }
  const swing: Spring = { x: 0, v: 0 }
  const pivot = { x: 4, y: -70 }
  const vel = { x: 0, y: 0 }
  let prev: Point | null = null
  let prevLift = 0
  const particles: Particle[] = []
  let zIn = 0
  let heartsLeft = 0
  let heartIn = 0

  let dpr = 1
  let left = 0
  let top = 0
  let anchor: Point = { x: 0, y: 0 }

  function enter(next: MateAction): void {
    if (next === 'walk') hop = 0
    if (next === 'pet') {
      heartsLeft = 3
      heartIn = 0.05
    }
    if (next === 'sleep') zIn = 1.2
  }

  function spawn(kind: Particle['kind'], head: Point, lift: number): void {
    particles.push({
      kind,
      x: head.x * facing + 6 * Math.sign(facing),
      y: head.y - 22 - lift,
      dir: Math.sign(facing) || 1,
      age: 0,
      life: kind === 'z' ? 2.6 : 1.3,
      seed: Math.random() * 10
    })
  }

  return {
    element,
    bodySize: { width: 72, height: 88 },

    async load() {},

    update(state, dt, view) {
      const s = view.scale
      clock += dt

      // Velocity from motion on screen, so swinging and springs work whatever the sim reports while dragging.
      if (prev && dt > 0) {
        vel.x += ((state.x - prev.x) / dt - vel.x) * approach(dt, 14)
        vel.y += ((state.y - prev.y) / dt - vel.y) * approach(dt, 14)
      }
      prev = { x: state.x, y: state.y }

      if (state.action !== action) {
        if (action !== null) {
          from = pose
          blend = 0
        }
        action = state.action
        enter(action)
      }
      if (action === 'walk') hop = (hop + clamp(Math.abs(state.vx) / (HOP_LENGTH * s), 2.4, 5) * dt) % 1
      const target = poseFor(action, clock, state.actionTime, hop)
      if (from) {
        blend = Math.min(1, blend + dt / blendTime(action))
        pose = mixPose(from, target, smoothstep(blend))
        if (blend >= 1) from = null
      } else {
        pose = target
      }

      // Idle life: curious head tilts and blinks.
      curiousIn -= dt
      if (curiousIn <= 0) {
        curiousIn = 2.5 + Math.random() * 4
        curiousTarget = Math.random() < 0.45 ? 0 : (Math.random() - 0.5) * 0.6
      }
      const curious = action === 'idle' || action === 'sit' ? curiousTarget : 0
      curiousTilt += (curious - curiousTilt) * approach(dt, 5)
      blinkIn -= dt
      if (blinkIn <= 0) {
        blinkAge = 0
        blinkIn = Math.random() < 0.15 ? 0.28 : 2 + Math.random() * 3.5
      }
      let blink = 1
      if (blinkAge >= 0) {
        blinkAge += dt
        blink = blinkAge < 0.14 ? 1 - Math.sin((blinkAge / 0.14) * Math.PI) : 1
        if (blinkAge >= 0.14) blinkAge = -1
      }

      facing += (state.facing - facing) * approach(dt, 16)

      const p: Pose = { ...pose, headTilt: pose.headTilt + curiousTilt }
      const geo = geometry(p, look.x)

      let lookX = 0
      let lookY = 0
      if (state.lookAt && action !== 'sleep') {
        const hx = state.x + geo.head.x * s * facing
        const hy = state.y + (geo.head.y - p.lift) * s
        const dx = (state.lookAt.x - hx) * Math.sign(facing)
        lookX = clamp(dx / 160, -0.5, 1)
        lookY = clamp((state.lookAt.y - hy) / 160, -1, 1)
      }
      look.x += (lookX - look.x) * approach(dt, 7)
      look.y += (lookY - look.y) * approach(dt, 7)

      const bodyVy = vel.y - (dt > 0 ? ((p.lift - prevLift) * s) / dt : 0)
      prevLift = p.lift
      stepSpring(crest, clamp(-bodyVy * 0.0009 + Math.sin(clock * 1.7) * 0.03, -0.5, 0.5), 140, 9, dt)
      stepSpring(tail, clamp(bodyVy * 0.0006 - Math.abs(vel.x) * 0.0002, -0.35, 0.35), 110, 10, dt)
      const dragged = action === 'dragged'
      stepSpring(swing, dragged ? clamp(Math.atan(vel.x / 650) * 0.95, -0.85, 0.85) : 0, dragged ? 38 : 70, dragged ? 3.2 : 14, dt)
      if (dragged && view.cursor) {
        // Hang from wherever the cursor holds the body.
        const tx = clamp((view.cursor.x - state.x) / s, -24, 24)
        const ty = clamp((view.cursor.y - state.y) / s, -84, -16)
        pivot.x += (tx - pivot.x) * approach(dt, 20)
        pivot.y += (ty - pivot.y) * approach(dt, 20)
      }

      // Sleep z's and pet hearts.
      if (action === 'sleep') {
        zIn -= dt
        if (zIn <= 0) {
          zIn = 1.5
          spawn('z', geo.head, p.lift)
        }
      }
      if (heartsLeft > 0) {
        heartIn -= dt
        if (heartIn <= 0) {
          heartsLeft--
          heartIn = 0.28
          spawn('heart', geo.head, p.lift)
        }
      }
      for (const part of particles) part.age += dt
      for (let i = particles.length - 1; i >= 0; i--) if (particles[i].age >= particles[i].life) particles.splice(i, 1)

      // Size the canvases in whole device pixels and snap their position to the device grid so
      // the drawing stays crisp; the sub-pixel remainder is drawn into the canvas instead.
      dpr = window.devicePixelRatio || 1
      const w = Math.ceil(BOX_W * s * dpr)
      const h = Math.ceil(BOX_H * s * dpr)
      for (const c of [bodyCanvas, fxCanvas]) {
        if (c.width !== w || c.height !== h) {
          c.width = w
          c.height = h
          c.style.width = `${w / dpr}px`
          c.style.height = `${h / dpr}px`
        }
      }
      const rawLeft = state.x - ORIGIN_X * s
      const rawTop = state.y - ORIGIN_Y * s
      left = Math.round(rawLeft * dpr) / dpr
      top = Math.round(rawTop * dpr) / dpr
      element.style.transform = `translate3d(${left}px, ${top}px, 0)`

      const base = new DOMMatrix()
        .translate(rawLeft - left + ORIGIN_X * s, rawTop - top + ORIGIN_Y * s)
        .scale(s)
      const swung = base
        .translate(pivot.x, pivot.y)
        .rotate((swing.x * 180) / Math.PI)
        .translate(-pivot.x, -pivot.y)
      const bird = swung.scale(facing, 1)
      const device = new DOMMatrix().scale(dpr)

      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, w, h)
      if (state.support !== null) {
        ctx.setTransform(device.multiply(base))
        drawShadow(ctx, p.lift)
      }
      ctx.setTransform(device.multiply(bird))
      drawBird(ctx, p, { lookX: look.x, lookY: look.y, blink, crest: crest.x, tail: tail.x })

      fx.setTransform(1, 0, 0, 1, 0, 0)
      fx.clearRect(0, 0, w, h)
      fx.setTransform(device.multiply(base))
      for (const part of particles) {
        const a = part.age
        const alpha = Math.min(1, a / 0.3) * Math.min(1, (part.life - a) / 0.7)
        if (part.kind === 'z') {
          drawZ(fx, part.x + part.dir * a * 10 + Math.sin(a * 2.4 + part.seed) * 3, part.y - a * 15, 6 + a * 2.5, alpha)
        } else {
          drawHeart(fx, part.x + Math.sin(a * 5 + part.seed) * 4, part.y - a * 28, 9 + a * 4, alpha)
        }
      }

      const headTop = bird.transformPoint({ x: geo.head.x, y: (geo.head.y - 30) * p.squash - p.lift })
      anchor = { x: left + headTop.x, y: top + headTop.y }
    },

    hitTest(point) {
      const r = Math.ceil(HIT_GRACE * dpr)
      const x = Math.round((point.x - left) * dpr)
      const y = Math.round((point.y - top) * dpr)
      if (x < -r || y < -r || x >= bodyCanvas.width + r || y >= bodyCanvas.height + r) return false
      const data = ctx.getImageData(x - r, y - r, 2 * r + 1, 2 * r + 1).data
      for (let i = 3; i < data.length; i += 4) if (data[i] >= HIT_ALPHA) return true
      return false
    },

    getBubbleAnchor() {
      return anchor
    },

    dispose() {
      element.remove()
    }
  }
}
