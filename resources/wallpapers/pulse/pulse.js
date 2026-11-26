// Pulse - an audio visualizer driven by Perch's 64-bin spectrum. When nothing is playing it
// keeps breathing on its own, slowly, so the desktop never looks dead.
// Perch built-in wallpaper. Runs with or without the Perch SDK (window.perch).
;(function () {
  'use strict'

  var DEFAULTS = {
    style: 'ring',
    colorA: '#4fe3ff',
    colorB: '#a86bff',
    background: '#05060c',
    sensitivity: 1,
    motes: true,
    idle: true
  }
  var MAX_DPR = 1.25
  var BINS = 64
  var perch = window.perch

  var canvas = document.getElementById('c')
  var ctx = canvas.getContext('2d')
  var props = assign({}, DEFAULTS, perch && perch.properties)
  var W = 0, H = 0, dpr = 1
  var paused = !!(perch && perch.paused)
  var raf = 0, last = 0, lastDraw = 0, time = 0

  var raw = new Float32Array(BINS)       // latest spectrum from Perch
  var smooth = new Float32Array(BINS)    // attack/decay smoothed spectrum
  var echo = new Float32Array(BINS)      // slower trail
  var level = 0, levelSmooth = 0, lastAudioAt = -1e9
  var idleMix = 1
  var motes = []
  var bg = null

  function assign(o) {
    for (var i = 1; i < arguments.length; i++) {
      var s = arguments[i]
      if (s) for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) o[k] = s[k]
    }
    return o
  }
  function hexToRgb(h) {
    var n = parseInt(String(h).slice(1), 16)
    if (isNaN(n)) n = 0xffffff
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')' }
  function mixRgb(a, b, t) { return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)] }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
    W = window.innerWidth
    H = window.innerHeight
    canvas.width = Math.max(1, Math.round(W * dpr))
    canvas.height = Math.max(1, Math.round(H * dpr))
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    bg = null
    kick()
  }

  // ---- signal -------------------------------------------------------------
  function idleValue(i, t) {
    // Slow travelling swells: a calm "breathing" spectrum.
    var f = i / (BINS - 1)
    var v = 0.16 + 0.10 * Math.sin(t * 0.45 + f * 5.0) + 0.07 * Math.sin(t * 0.23 - f * 9.0 + 1.3) + 0.05 * Math.sin(t * 0.71 + f * 17.0)
    return Math.max(0, v * (1.0 - 0.5 * f))
  }

  function updateSignal(dt) {
    var audioLive = time - lastAudioAt < 0.5 && levelSmooth > 0.015
    // With audio: follow it. Without: breathe (or a faint shimmer if breathing is turned off).
    var target = audioLive ? 0 : props.idle ? 1 : 0.25
    idleMix += (target - idleMix) * Math.min(1, dt * (target > idleMix ? 0.6 : 2.5))
    var gain = props.sensitivity
    var attack = 1 - Math.exp(-dt * 30)
    var decay = 1 - Math.exp(-dt * 5)
    var echoK = 1 - Math.exp(-dt * 1.4)
    for (var i = 0; i < BINS; i++) {
      // Gentle tilt so the treble end is visible too.
      var a = Math.min(1.2, raw[i] * gain * (0.8 + 0.7 * (i / BINS)))
      var v = a * (1 - idleMix) + idleValue(i, time) * idleMix
      smooth[i] += (v - smooth[i]) * (v > smooth[i] ? attack : decay)
      echo[i] += (smooth[i] - echo[i]) * (smooth[i] > echo[i] ? echoK * 3 : echoK)
    }
    levelSmooth += (level - levelSmooth) * Math.min(1, dt * 4)
    if (time - lastAudioAt > 0.5) level *= Math.exp(-dt * 3)
  }

  function bass() {
    var s = 0
    for (var i = 0; i < 6; i++) s += smooth[i]
    return s / 6
  }

  // ---- drawing ------------------------------------------------------------
  function renderBackground() {
    var c = document.createElement('canvas')
    c.width = canvas.width; c.height = canvas.height
    var b = c.getContext('2d')
    b.setTransform(dpr, 0, 0, dpr, 0, 0)
    var base = hexToRgb(props.background)
    b.fillStyle = props.background
    b.fillRect(0, 0, W, H)
    var A = hexToRgb(props.colorA), B = hexToRgb(props.colorB)
    var m = Math.max(W, H)
    var g1 = b.createRadialGradient(W * 0.85, H * 0.15, 0, W * 0.85, H * 0.15, m * 0.7)
    g1.addColorStop(0, rgba(B, 0.10)); g1.addColorStop(1, rgba(B, 0))
    b.fillStyle = g1; b.fillRect(0, 0, W, H)
    var g2 = b.createRadialGradient(W * 0.35, H * 1.0, 0, W * 0.35, H * 1.0, m * 0.6)
    g2.addColorStop(0, rgba(A, 0.06)); g2.addColorStop(1, rgba(A, 0))
    b.fillStyle = g2; b.fillRect(0, 0, W, H)
    // Vignette, a little darker on the left where icons live.
    var v = b.createLinearGradient(0, 0, W, 0)
    v.addColorStop(0, rgba(base, 0.55)); v.addColorStop(0.3, rgba(base, 0))
    b.fillStyle = v; b.fillRect(0, 0, W, H)
    return c
  }

  function centre() {
    // Ring sits right of centre on wide screens to keep the icon column clear.
    var wide = W / H
    var cx = wide > 1.2 ? W * (0.5 + Math.min(0.12, (wide - 1.2) * 0.12)) : W * 0.5
    return [cx, H * 0.5]
  }

  function ringPath(cx, cy, R, amp, data, rot) {
    // 64 bins mirrored around the circle (low at the top and bottom), drawn as a smooth curve.
    var N = BINS * 2
    var pts = []
    for (var i = 0; i < N; i++) {
      var bi = i < BINS ? i : N - 1 - i
      var a = rot + (i / N) * Math.PI * 2 - Math.PI / 2
      var r = R + amp * data[bi]
      pts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    }
    var p = new Path2D()
    var lx = (pts[2 * (N - 1)] + pts[0]) / 2, ly = (pts[2 * (N - 1) + 1] + pts[1]) / 2
    p.moveTo(lx, ly)
    for (var j = 0; j < N; j++) {
      var x = pts[2 * j], y = pts[2 * j + 1]
      var nx = pts[2 * ((j + 1) % N)], ny = pts[2 * ((j + 1) % N) + 1]
      p.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2)
    }
    p.closePath()
    return p
  }

  function drawRing(A, B) {
    var c = centre(), cx = c[0], cy = c[1]
    var R = Math.min(W, H) * 0.2
    var amp = R * 1.1
    var bs = bass()
    var rot = time * 0.03

    // Core glow breathing with the bass.
    var core = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * (1.05 + bs * 0.3))
    core.addColorStop(0, rgba(mixRgb(A, B, 0.5), 0.10 + bs * 0.18))
    core.addColorStop(0.7, rgba(B, 0.04 + bs * 0.05))
    core.addColorStop(1, rgba(B, 0))
    ctx.fillStyle = core
    ctx.beginPath(); ctx.arc(cx, cy, R * 1.4, 0, Math.PI * 2); ctx.fill()

    var grad = ctx.createConicGradient(rot - Math.PI / 2, cx, cy)
    grad.addColorStop(0, rgba(A, 1)); grad.addColorStop(0.25, rgba(B, 1)); grad.addColorStop(0.5, rgba(A, 1))
    grad.addColorStop(0.75, rgba(B, 1)); grad.addColorStop(1, rgba(A, 1))

    ctx.globalCompositeOperation = 'lighter'
    // Echo trails: wider, fainter, slower.
    ctx.strokeStyle = grad
    ctx.lineJoin = 'round'
    ctx.globalAlpha = 0.16
    ctx.lineWidth = 6
    ctx.stroke(ringPath(cx, cy, R * 1.04, amp * 1.25, echo, rot))
    var main = ringPath(cx, cy, R, amp, smooth, rot)
    ctx.globalAlpha = 0.05
    ctx.lineWidth = 28
    ctx.stroke(main)
    ctx.globalAlpha = 0.12
    ctx.lineWidth = 10
    ctx.stroke(main)
    ctx.globalAlpha = 0.9
    ctx.lineWidth = 2
    ctx.stroke(main)
    // Thin inner ring.
    ctx.globalAlpha = 0.25
    ctx.lineWidth = 1
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.92, 0, Math.PI * 2); ctx.stroke()
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    return [cx, cy, R]
  }

  function wavePath(y0, amp, data, sign, w0, w1) {
    // Mirrored left/right from the centre (low frequencies in the middle), tapered to the
    // baseline at both ends, drawn through segment midpoints for a smooth curve.
    var N = BINS * 2
    var xs = [], ys = []
    for (var i = 0; i <= N; i++) {
      var bi = i < BINS ? BINS - 1 - i : i - BINS
      bi = Math.max(0, Math.min(BINS - 1, bi))
      var taper = Math.sin(Math.PI * i / N)
      xs.push(w0 + (w1 - w0) * (i / N))
      ys.push(y0 - sign * amp * data[bi] * taper)
    }
    var p = new Path2D()
    p.moveTo(xs[0], ys[0])
    for (var j = 1; j < N; j++) p.quadraticCurveTo(xs[j], ys[j], (xs[j] + xs[j + 1]) / 2, (ys[j] + ys[j + 1]) / 2)
    p.lineTo(xs[N], ys[N])
    return p
  }

  function drawHorizon(A, B) {
    var y0 = H * 0.68
    var amp = H * 0.28
    var x0 = W * 0.04, x1 = W * 0.96
    var grad = ctx.createLinearGradient(x0, 0, x1, 0)
    grad.addColorStop(0, rgba(A, 0)); grad.addColorStop(0.2, rgba(A, 1)); grad.addColorStop(0.5, rgba(B, 1))
    grad.addColorStop(0.8, rgba(A, 1)); grad.addColorStop(1, rgba(A, 0))
    // Filled glow beneath the curve.
    var fill = wavePath(y0, amp, smooth, 1, x0, x1)
    fill.lineTo(x1, y0); fill.lineTo(x0, y0); fill.closePath()
    var fg = ctx.createLinearGradient(0, y0 - amp, 0, y0)
    fg.addColorStop(0, rgba(B, 0.0)); fg.addColorStop(1, rgba(B, 0.16))
    ctx.fillStyle = fg
    ctx.fill(fill)
    ctx.globalCompositeOperation = 'lighter'
    ctx.strokeStyle = grad
    ctx.globalAlpha = 0.15; ctx.lineWidth = 5
    ctx.stroke(wavePath(y0, amp * 1.15, echo, 1, x0, x1))
    var crest = wavePath(y0, amp, smooth, 1, x0, x1)
    ctx.globalAlpha = 0.06; ctx.lineWidth = 24
    ctx.stroke(crest)
    ctx.globalAlpha = 0.14; ctx.lineWidth = 8
    ctx.stroke(crest)
    ctx.globalAlpha = 0.9; ctx.lineWidth = 2
    ctx.stroke(crest)
    // Reflection.
    ctx.globalAlpha = 0.18; ctx.lineWidth = 1.5
    ctx.stroke(wavePath(y0 + 6, amp * 0.35, smooth, -1, x0, x1))
    ctx.globalAlpha = 0.35; ctx.lineWidth = 1
    ctx.beginPath(); ctx.moveTo(x0, y0 + 3); ctx.lineTo(x1, y0 + 3); ctx.stroke()
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    return [W / 2, y0, W * 0.3]
  }

  function updateMotes(dt, anchor, A) {
    if (!props.motes) { motes.length = 0; return }
    var energy = levelSmooth * (1 - idleMix) + 0.12
    var want = 70
    while (motes.length < want) motes.push(spawnMote(anchor))
    ctx.fillStyle = rgba(A, 1)
    ctx.globalCompositeOperation = 'lighter'
    for (var i = 0; i < motes.length; i++) {
      var m = motes[i]
      var sp = 1 + energy * 6
      m.x += m.vx * dt * sp; m.y += m.vy * dt * sp
      m.t += dt
      var life = m.t / m.life
      if (life >= 1 || m.x < -10 || m.x > W + 10 || m.y < -10 || m.y > H + 10) { motes[i] = spawnMote(anchor); continue }
      ctx.globalAlpha = Math.sin(life * Math.PI) * 0.8 * m.a
      ctx.fillRect(m.x, m.y, m.s, m.s)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
  function spawnMote(anchor) {
    var a = Math.random() * Math.PI * 2
    var r = anchor[2] * (0.9 + Math.random() * 0.4)
    var v = 6 + Math.random() * 14
    if (props.style === 'horizon') {
      return { x: Math.random() * W, y: anchor[1] - Math.random() * 20, vx: (Math.random() - 0.5) * 6, vy: -v, t: 0, life: 6 + Math.random() * 8, s: Math.random() < 0.25 ? 2.5 : 1.5, a: 0.5 + Math.random() * 0.5 }
    }
    return { x: anchor[0] + Math.cos(a) * r, y: anchor[1] + Math.sin(a) * r, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 6 + Math.random() * 8, s: Math.random() < 0.25 ? 2.5 : 1.5, a: 0.5 + Math.random() * 0.5 }
  }

  function draw(dt) {
    if (!bg) bg = renderBackground()
    ctx.drawImage(bg, 0, 0, W, H)
    var A = hexToRgb(props.colorA), B = hexToRgb(props.colorB)
    var anchor = props.style === 'horizon' ? drawHorizon(A, B) : drawRing(A, B)
    updateMotes(dt, anchor, A)
  }

  // ---- loop ---------------------------------------------------------------
  function frame(now) {
    raf = 0
    if (paused) return
    var limit = perch ? perch.fpsLimit : 0
    if (limit > 0 && lastDraw && now - lastDraw < 1000 / limit - 1.5) { raf = requestAnimationFrame(frame); return }
    var dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60
    last = now; lastDraw = now
    time += dt
    updateSignal(dt)
    draw(dt)
    raf = requestAnimationFrame(frame)
  }
  function kick() { if (!raf && !paused) { last = 0; raf = requestAnimationFrame(frame) } }

  function applyProps(v) {
    props = assign({}, DEFAULTS, v)
    bg = null
    motes.length = 0
    if (paused && W) draw(0)
    kick()
  }

  if (perch) {
    perch.on('properties', applyProps)
    perch.on('audio', function (bins, lvl) {
      var n = Math.min(BINS, bins ? bins.length : 0)
      for (var i = 0; i < n; i++) raw[i] = bins[i]
      level = lvl || 0
      lastAudioAt = time
    })
    perch.on('paused', function (p) { paused = !!p; if (!paused) kick() })
  } else {
    document.addEventListener('visibilitychange', function () { paused = document.hidden; if (!paused) kick() })
  }
  window.addEventListener('resize', resize)
  resize()
})()
