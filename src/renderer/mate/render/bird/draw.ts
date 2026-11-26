import type { Pose } from './pose'

const C = {
  outline: '#1d3436',
  bodyTop: '#58a79f',
  bodyBottom: '#317a75',
  belly: '#f8d8b0',
  bellyLight: '#fdebd4',
  cheek: '#f0806a',
  wing: '#2a6461',
  primaries: '#204f4d',
  wingBar: '#9edccd',
  farWing: '#1f4a48',
  tail: '#275b58',
  beak: '#f5b843',
  beakLower: '#d9902c',
  leg: '#e48a4e',
  eye: '#1a1c23',
  white: '#ffffff'
}

const OUT = 2.6
const HEAD_R = 19.5
const TAU = Math.PI * 2
const WING_FOLDED = 2.53

/** Secondary motion and gaze, computed by the renderer outside the pose blend. */
export interface Face {
  /** -1..1 gaze relative to facing. */
  lookX: number
  lookY: number
  /** 0..1 eyelid multiplier (blinks). */
  blink: number
  /** Spring offsets, radians. */
  crest: number
  tail: number
}

export interface BirdGeometry {
  /** Head centre in bird-local px (before squash), for anchoring bubbles and particles. */
  head: { x: number; y: number }
  bodyCy: number
}

export function geometry(p: Pose, lookX: number): BirdGeometry {
  const bodyCy = -35 + p.crouch * 8 - p.fluff
  return { bodyCy, head: { x: 9 + p.headX + lookX * 1.5, y: bodyCy - 26 + p.headY } }
}

function leaf(ctx: CanvasRenderingContext2D, length: number, width: number): void {
  ctx.beginPath()
  ctx.moveTo(0, -width)
  ctx.quadraticCurveTo(length * 0.62, -width * 1.05, length, 0)
  ctx.quadraticCurveTo(length * 0.62, width * 0.85, 0, width)
  ctx.closePath()
}

function wingPath(ctx: CanvasRenderingContext2D, length: number, w: number): void {
  ctx.beginPath()
  ctx.moveTo(-3, 0)
  ctx.bezierCurveTo(1, -11 * w, length * 0.62, -10 * w, length, 0)
  ctx.bezierCurveTo(length * 0.62, 7 * w, 4, 9.5 * w, -3, 0)
  ctx.closePath()
}

function drawWing(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, p: Pose, far: boolean): void {
  const length = 30 * (1 + 0.32 * p.spread)
  const w = 1 + 0.25 * p.spread
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  wingPath(ctx, length, w)
  ctx.lineWidth = OUT * 0.85
  ctx.strokeStyle = C.outline
  ctx.stroke()
  ctx.fillStyle = far ? C.farWing : C.wing
  ctx.fill()
  if (!far) {
    ctx.save()
    ctx.clip()
    ctx.fillStyle = C.primaries
    ctx.beginPath()
    ctx.ellipse(length * 0.95, 0, length * 0.42, 14, 0, 0, TAU)
    ctx.fill()
    ctx.strokeStyle = C.wingBar
    ctx.lineWidth = 2.6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(length * 0.4, -9 * w)
    ctx.quadraticCurveTo(length * 0.5, 0, length * 0.42, 9 * w)
    ctx.stroke()
    ctx.restore()
  }
  ctx.restore()
}

function drawLegs(ctx: CanvasRenderingContext2D, p: Pose, bodyBottom: number): void {
  if (p.crouch > 0.92) return
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const side of [-1, 1]) {
    const hipX = side * 5.5 + 1
    const hipY = bodyBottom - 4
    const standX = (side * p.legSpread) / 2 + 1
    let fx = standX + (hipX + 2 - standX) * p.dangle
    let fy = p.dangle * (hipY + 12)
    fx += (hipX - fx) * p.crouch
    fy += (hipY - fy) * p.crouch
    // Toes: flat and spread when standing, curled when dangling.
    const s = 1 - p.dangle
    const toes: [number, number][] = [
      [4.5 * s + 2.4 * p.dangle, 0.3 * s + 2.6 * p.dangle],
      [-3 * s - 0.8 * p.dangle, 0.2 * s + 3 * p.dangle],
      [3 * s + 0.6 * p.dangle, 1.3 * s + 3.4 * p.dangle]
    ]
    for (const [width, color] of [
      [4.2, C.outline],
      [2.2, C.leg]
    ] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(hipX, hipY)
      ctx.lineTo(fx, fy)
      for (const [tx, ty] of toes) {
        ctx.moveTo(fx, fy)
        ctx.lineTo(fx + tx, fy + ty)
      }
      ctx.stroke()
    }
  }
}

function drawEye(ctx: CanvasRenderingContext2D, x: number, y: number, p: Pose, f: Face): void {
  ctx.lineCap = 'round'
  ctx.strokeStyle = C.eye
  ctx.lineWidth = 2.4
  if (p.happy > 0.5) {
    ctx.beginPath()
    ctx.moveTo(x - 4.2, y + 1.5)
    ctx.quadraticCurveTo(x, y - 4.5, x + 4.2, y + 1.5)
    ctx.stroke()
    return
  }
  const open = p.eyeOpen * f.blink
  if (open < 0.22) {
    ctx.beginPath()
    ctx.moveTo(x - 4.2, y - 0.5)
    ctx.quadraticCurveTo(x, y + 3.2, x + 4.2, y - 0.5)
    ctx.stroke()
    return
  }
  const wide = Math.min(1, Math.max(0, (open - 1) / 0.35))
  const px = x + f.lookX * 1.3
  const py = y + f.lookY * 1.1
  if (wide > 0) {
    ctx.fillStyle = C.white
    ctx.strokeStyle = C.outline
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(x, y, 4.9 + 2.2 * wide, 0, TAU)
    ctx.fill()
    ctx.stroke()
  }
  const r = 4.9 - 1.2 * wide
  ctx.fillStyle = C.eye
  ctx.beginPath()
  ctx.ellipse(px, py, r, r * Math.min(1, open), 0, 0, TAU)
  ctx.fill()
  if (open > 0.6) {
    ctx.fillStyle = C.white
    ctx.beginPath()
    ctx.arc(px + 1.4, py - 1.6, 1.55 - 0.4 * wide, 0, TAU)
    ctx.arc(px - 1.5, py + 1.6, 0.7, 0, TAU)
    ctx.fill()
  }
}

function drawBeak(ctx: CanvasRenderingContext2D, x: number, y: number, open: number): void {
  ctx.lineJoin = 'round'
  ctx.lineWidth = 1.7
  ctx.strokeStyle = C.outline
  ctx.save()
  ctx.translate(x, y + 1.4)
  ctx.rotate(open * 0.55)
  ctx.beginPath()
  ctx.moveTo(-2, -0.2)
  ctx.lineTo(8.2, 0.3)
  ctx.quadraticCurveTo(5.5, 3.6, -2, 3.6)
  ctx.closePath()
  ctx.fillStyle = C.beakLower
  ctx.fill()
  ctx.stroke()
  ctx.restore()
  ctx.beginPath()
  ctx.moveTo(x - 2, y - 4.6)
  ctx.quadraticCurveTo(x + 6.5, y - 4, x + 11, y + 0.8)
  ctx.lineTo(x - 2, y + 2)
  ctx.closePath()
  ctx.fillStyle = C.beak
  ctx.fill()
  ctx.stroke()
}

/** Draws Pip facing right with the feet at the origin. The context is already scaled and mirrored. */
export function drawBird(ctx: CanvasRenderingContext2D, p: Pose, f: Face): void {
  const { bodyCy, head } = geometry(p, f.lookX)
  const rx = 30 + 3 * p.fluff
  const ry = 26 + 2.5 * p.fluff
  const bodyBottom = bodyCy + ry
  const tilt = p.headTilt + f.lookY * 0.16

  ctx.save()
  ctx.translate(0, -p.lift)
  ctx.translate(0, -12)
  ctx.rotate(p.lean)
  ctx.translate(0, 12)
  ctx.scale(1 + (1 - p.squash) * 0.85, p.squash)

  drawLegs(ctx, p, bodyBottom)

  const shoulderX = -3
  const shoulderY = bodyCy - 10
  const wingAngle = WING_FOLDED + p.wing
  if (p.spread > 0.02) {
    ctx.globalAlpha = Math.min(1, p.spread * 1.6)
    drawWing(ctx, shoulderX + 6, shoulderY - 2, wingAngle + 0.2, p, true)
    ctx.globalAlpha = 1
  }

  // Tail: three feathers fanned back and up from the rump.
  ctx.save()
  ctx.translate(-23, bodyCy + 5)
  ctx.rotate(-2.85 + p.tail + f.tail)
  for (const [a, len] of [
    [-0.24, 19],
    [0.22, 18],
    [0, 22]
  ]) {
    ctx.save()
    ctx.rotate(a)
    leaf(ctx, len, 5.2)
    ctx.lineWidth = OUT
    ctx.strokeStyle = C.outline
    ctx.stroke()
    ctx.fillStyle = C.tail
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()

  // The head rotates about the neck; only its centre moves, so the silhouette stays one shape.
  const neckX = head.x - 4
  const neckY = head.y + 14
  const cos = Math.cos(tilt)
  const sin = Math.sin(tilt)
  const hx = neckX + (head.x - neckX) * cos - (head.y - neckY) * sin
  const hy = neckY + (head.x - neckX) * sin + (head.y - neckY) * cos

  // Crest tuft, springy.
  ctx.save()
  ctx.translate(hx, hy)
  ctx.rotate(tilt)
  ctx.translate(-3, -HEAD_R + 2)
  for (const [a, len] of [
    [-2.6, 10],
    [-2.15, 14],
    [-1.72, 11]
  ]) {
    ctx.save()
    ctx.rotate(a + f.crest * (1 + a * -0.15))
    leaf(ctx, len, 3)
    ctx.lineWidth = OUT * 0.85
    ctx.strokeStyle = C.outline
    ctx.stroke()
    ctx.fillStyle = C.bodyTop
    ctx.fill()
    ctx.restore()
  }
  ctx.restore()

  const silhouette = new Path2D()
  silhouette.ellipse(0, bodyCy, rx, ry, 0, 0, TAU)
  silhouette.moveTo(hx + HEAD_R, hy)
  silhouette.arc(hx, hy, HEAD_R, 0, TAU)
  ctx.lineWidth = OUT * 2
  ctx.lineJoin = 'round'
  ctx.strokeStyle = C.outline
  ctx.stroke(silhouette)
  const body = ctx.createLinearGradient(0, hy - HEAD_R, 0, bodyBottom)
  body.addColorStop(0, C.bodyTop)
  body.addColorStop(1, C.bodyBottom)
  ctx.fillStyle = body
  ctx.fill(silhouette, 'nonzero')

  // Belly and throat.
  ctx.save()
  ctx.clip(silhouette, 'nonzero')
  ctx.fillStyle = C.belly
  ctx.beginPath()
  ctx.ellipse(13, bodyCy - 3, 23, 28, -0.12, 0, TAU)
  ctx.fill()
  ctx.fillStyle = C.bellyLight
  ctx.beginPath()
  ctx.ellipse(15, bodyCy - 1, 13, 17, -0.12, 0, TAU)
  ctx.fill()
  ctx.restore()

  drawWing(ctx, shoulderX, shoulderY, wingAngle, p, false)

  // Face, in the tilted head frame.
  ctx.save()
  ctx.translate(hx, hy)
  ctx.rotate(tilt)
  ctx.globalAlpha = 0.3 + 0.55 * p.blush
  ctx.fillStyle = C.cheek
  ctx.beginPath()
  ctx.ellipse(4, 8, 5.6, 3.5, 0, 0, TAU)
  ctx.fill()
  ctx.globalAlpha = 1
  drawEye(ctx, 8, -3, p, f)
  drawBeak(ctx, 18, 0.5, p.beakOpen)
  ctx.restore()

  ctx.restore()
}

export function drawShadow(ctx: CanvasRenderingContext2D, lift: number): void {
  ctx.fillStyle = `rgba(10, 20, 20, ${0.2 * Math.max(0, 1 - lift / 30)})`
  ctx.beginPath()
  ctx.ellipse(0, 0.5, 21 - lift * 0.3, 3.6, 0, 0, TAU)
  ctx.fill()
}

export function drawZ(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, alpha: number): void {
  ctx.globalAlpha = alpha
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const path = new Path2D()
  path.moveTo(x - size / 2, y - size / 2)
  path.lineTo(x + size / 2, y - size / 2)
  path.lineTo(x - size / 2, y + size / 2)
  path.lineTo(x + size / 2, y + size / 2)
  ctx.lineWidth = 4.4
  ctx.strokeStyle = C.outline
  ctx.stroke(path)
  ctx.lineWidth = 2.2
  ctx.strokeStyle = '#e4f4ff'
  ctx.stroke(path)
  ctx.globalAlpha = 1
}

export function drawHeart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, alpha: number): void {
  ctx.globalAlpha = alpha
  const s = size / 10
  const path = new Path2D()
  path.moveTo(x, y + 4 * s)
  path.bezierCurveTo(x - 7 * s, y - 1 * s, x - 4 * s, y - 7 * s, x, y - 3 * s)
  path.bezierCurveTo(x + 4 * s, y - 7 * s, x + 7 * s, y - 1 * s, x, y + 4 * s)
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3
  ctx.strokeStyle = C.white
  ctx.stroke(path)
  ctx.fillStyle = '#ff6b86'
  ctx.fill(path)
  ctx.globalAlpha = 1
}
