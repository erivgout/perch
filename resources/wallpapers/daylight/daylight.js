// Daylight - a procedural landscape whose sky follows the real local time of day.
// Perch built-in wallpaper. Runs with or without the Perch SDK (window.perch).
;(function () {
  'use strict'

  var DEFAULTS = {
    showClock: true,
    clockFormat: 'auto',
    showDate: true,
    clouds: 0.5,
    landTint: '#2f5a46',
    timeShift: 0
  }
  var MAX_DPR = 1.25
  var INTERNAL_FPS = 30 // clouds and stars move slowly; no need for more
  var perch = window.perch

  var canvas = document.getElementById('c')
  var ctx = canvas.getContext('2d')
  var clockEl = document.getElementById('clock')
  var timeEl = document.getElementById('time')
  var dateEl = document.getElementById('date')
  var props = assign({}, DEFAULTS, perch && perch.properties)
  var W = 0, H = 0, dpr = 1, horizonY = 0
  var paused = !!(perch && perch.paused)
  var raf = 0, last = 0, lastDraw = 0, time = 0
  var skyLayer = null, landLayer = null, moonSprite = null, layerKey = ''
  var stars = [], clouds = []
  var state = null

  function assign(o) {
    for (var i = 1; i < arguments.length; i++) {
      var s = arguments[i]
      if (s) for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) o[k] = s[k]
    }
    return o
  }
  function hex(h) {
    var n = parseInt(String(h).slice(1), 16)
    if (isNaN(n)) n = 0
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] }
  function css(c, a) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (a === undefined ? 1 : a) + ')' }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x }
  function smooth(a, b, x) { var t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 } }

  // ---- time & sky model ------------------------------------------------------
  function now() { return new Date(Date.now() + props.timeShift * 3600e3) }

  // Sky keyframes by sun elevation (-1 = midnight, 0 = horizon, 1 = noon).
  var KEYS = [
    { e: -1.0, top: '#03050d', mid: '#060a18', hor: '#0b1226' },
    { e: -0.30, top: '#04071a', mid: '#0a1130', hor: '#151d42' },
    { e: -0.12, top: '#0c1440', mid: '#26306a', hor: '#5b4f86' },
    { e: -0.02, top: '#1c2a64', mid: '#5a5a98', hor: '#e08a6c' },
    { e: 0.06, top: '#2f56a0', mid: '#8ea6d4', hor: '#f5b98a' },
    { e: 0.22, top: '#2f6fcc', mid: '#73a9e4', hor: '#c9e0f0' },
    { e: 1.0, top: '#2862c4', mid: '#5f9de3', hor: '#bcd9f1' }
  ]
  KEYS.forEach(function (k) { k.t = hex(k.top); k.m = hex(k.mid); k.h = hex(k.hor) })

  function skyAt(e) {
    for (var i = 1; i < KEYS.length; i++) {
      if (e <= KEYS[i].e) {
        var a = KEYS[i - 1], b = KEYS[i]
        var t = smooth(0, 1, (e - a.e) / (b.e - a.e))
        return { top: mix(a.t, b.t, t), mid: mix(a.m, b.m, t), hor: mix(a.h, b.h, t) }
      }
    }
    var k = KEYS[KEYS.length - 1]
    return { top: k.t, mid: k.m, hor: k.h }
  }

  function computeState() {
    var d = now()
    var h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600
    // A simple equinox-like day: sunrise ~06:00, noon 12:00, sunset ~18:00.
    var sunE = Math.sin(((h - 6) / 24) * Math.PI * 2)
    var dayT = (h - 6) / 12 // 0..1 across the day
    var nightT = ((h - 18 + 24) % 24) / 12 // 0..1 across the night
    var sky = skyAt(sunE)
    var light = smooth(-0.12, 0.25, sunE) // 0 night .. 1 day
    var golden = Math.exp(-Math.pow(sunE / 0.09, 2)) // warm light near sunrise/sunset
    // Moon phase: days since a known new moon, modulo the synodic month.
    var age = ((d.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5) % 29.530588
    if (age < 0) age += 29.530588
    return { date: d, hour: h, sunE: sunE, dayT: dayT, nightT: nightT, sky: sky, light: light, golden: golden, phase: age / 29.530588 }
  }

  function arcPos(t, elev) {
    // Position along a shallow arc over the landscape; t 0..1 left to right.
    var x = W * (0.08 + 0.84 * t)
    var y = horizonY - elev * horizonY * 0.82
    return [x, y]
  }

  // ---- static layers (re-rendered at most every 20 s, or on change) ----------
  function renderSky(s) {
    var c = skyLayer || document.createElement('canvas')
    c.width = canvas.width; c.height = canvas.height
    var b = c.getContext('2d')
    b.setTransform(dpr, 0, 0, dpr, 0, 0)
    var g = b.createLinearGradient(0, 0, 0, horizonY)
    g.addColorStop(0, css(s.sky.top))
    g.addColorStop(0.55, css(s.sky.mid))
    g.addColorStop(1, css(s.sky.hor))
    b.fillStyle = g
    b.fillRect(0, 0, W, H)
    // Sun: glow plus disc, whenever it is near or above the horizon.
    if (s.sunE > -0.15) {
      var p = arcPos(s.dayT, s.sunE)
      var warm = mix([255, 244, 220], [255, 170, 90], s.golden)
      var R = Math.max(W, H)
      var gl = b.createRadialGradient(p[0], p[1], 0, p[0], p[1], R * (0.35 + 0.25 * s.golden))
      gl.addColorStop(0, css(warm, 0.55 * smooth(-0.15, 0.02, s.sunE)))
      gl.addColorStop(0.25, css(warm, 0.12 * smooth(-0.15, 0.02, s.sunE)))
      gl.addColorStop(1, css(warm, 0))
      b.fillStyle = gl
      b.fillRect(0, 0, W, H)
      var r = Math.min(W, H) * 0.028
      b.fillStyle = css(mix([255, 252, 240], [255, 205, 150], s.golden), 0.95)
      b.beginPath(); b.arc(p[0], p[1], r, 0, Math.PI * 2); b.fill()
    }
    return c
  }

  // Seeded 1-D value noise for ridge lines.
  function ridgeNoise(seed) {
    var r = rng(seed), v = []
    for (var i = 0; i < 256; i++) v.push(r())
    return function (x) {
      var i = Math.floor(x), f = x - i
      var a = v[i & 255], b = v[(i + 1) & 255]
      f = f * f * (3 - 2 * f)
      return a + (b - a) * f
    }
  }
  var RIDGES = [
    { seed: 11, base: 0.02, amp: 0.30, freq: 2.0, haze: 0.72 },
    { seed: 23, base: 0.10, amp: 0.20, freq: 3.2, haze: 0.52 },
    { seed: 37, base: 0.22, amp: 0.18, freq: 2.6, haze: 0.32 },
    { seed: 43, base: 0.40, amp: 0.22, freq: 1.8, haze: 0.16 },
    { seed: 51, base: 0.62, amp: 0.20, freq: 2.4, haze: 0.04, trees: true }
  ]
  RIDGES.forEach(function (rd) { rd.n = ridgeNoise(rd.seed) })

  function ridgeY(rd, x) {
    var u = x / Math.max(W, H) * rd.freq
    var v = rd.n(u) * 0.6 + rd.n(u * 2.3 + 7) * 0.28 + rd.n(u * 5.1 + 3) * 0.12
    var landH = H - horizonY
    return horizonY + landH * rd.base - landH * rd.amp * 1.8 * (v - 0.25)
  }

  function renderLand(s) {
    var c = landLayer || document.createElement('canvas')
    c.width = canvas.width; c.height = canvas.height
    var b = c.getContext('2d')
    b.setTransform(dpr, 0, 0, dpr, 0, 0)
    b.clearRect(0, 0, W, H)
    var tint = hex(props.landTint)
    var nightLand = [12, 18, 32]
    var dayLand = mix(tint, [255, 190, 120], s.golden * 0.25)
    var land = mix(nightLand, dayLand, s.light)
    var step = Math.max(2, W / 400)
    for (var i = 0; i < RIDGES.length; i++) {
      var rd = RIDGES[i]
      var depthDark = 1 - i * 0.09
      var col = mix(mix(land, [0, 0, 0], 0.25 * (i / 4)), s.sky.hor, rd.haze * (0.55 + 0.35 * s.light))
      col = mix(col, [0, 0, 0], (1 - depthDark) * 0.5)
      b.fillStyle = css(col)
      b.beginPath()
      b.moveTo(0, H)
      for (var x = 0; x <= W + step; x += step) b.lineTo(x, ridgeY(rd, x))
      b.lineTo(W, H)
      b.closePath()
      b.fill()
      if (rd.trees) {
        // Small pines along the nearest ridge.
        var r = rng(99)
        for (var tx = 0; tx < W; tx += 6 + r() * 26) {
          if (r() < 0.35) continue
          var ty = ridgeY(rd, tx) + 3
          var th = (H - horizonY) * (0.06 + r() * 0.09)
          var tw = th * 0.32
          b.beginPath()
          b.moveTo(tx, ty - th)
          b.lineTo(tx + tw, ty)
          b.lineTo(tx - tw, ty)
          b.closePath()
          b.fill()
        }
        // Gentle darkening towards the bottom edge.
        var g = b.createLinearGradient(0, horizonY + (H - horizonY) * 0.3, 0, H)
        g.addColorStop(0, css([0, 0, 0], 0))
        g.addColorStop(1, css([0, 0, 0], 0.35))
        b.fillStyle = g
        b.fillRect(0, horizonY, W, H - horizonY)
      }
    }
    return c
  }

  function renderMoon(s) {
    var r = Math.max(8, Math.min(W, H) * 0.022)
    var size = Math.ceil(r * 8)
    var c = moonSprite || document.createElement('canvas')
    c.width = Math.round(size * dpr); c.height = Math.round(size * dpr)
    var b = c.getContext('2d')
    b.setTransform(dpr, 0, 0, dpr, 0, 0)
    b.clearRect(0, 0, size, size)
    var cx = size / 2, cy = size / 2
    var illum = 0.5 * (1 - Math.cos(s.phase * Math.PI * 2)) // 0 new .. 1 full
    var glow = b.createRadialGradient(cx, cy, r * 0.8, cx, cy, size / 2)
    glow.addColorStop(0, 'rgba(200,215,255,' + (0.18 * illum + 0.02).toFixed(3) + ')')
    glow.addColorStop(1, 'rgba(200,215,255,0)')
    b.fillStyle = glow
    b.fillRect(0, 0, size, size)
    // Earthshine on the dark part.
    b.fillStyle = 'rgba(120,135,170,0.12)'
    b.beginPath(); b.arc(cx, cy, r, 0, Math.PI * 2); b.fill()
    // Lit part: a half disc plus/minus the terminator ellipse.
    var k = Math.cos(s.phase * Math.PI * 2) // 1 new, 0 quarter, -1 full
    b.save()
    b.translate(cx, cy)
    if (s.phase > 0.5) b.scale(-1, 1) // waning: lit on the left
    b.fillStyle = '#eef1f7'
    b.beginPath()
    b.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false)
    b.ellipse(0, 0, Math.max(0.001, Math.abs(k) * r), r, 0, Math.PI / 2, -Math.PI / 2, k > 0)
    b.closePath()
    b.fill()
    b.restore()
    return c
  }

  function makeStars() {
    var r = rng(7)
    stars = []
    var n = Math.round((W * horizonY) / 5000)
    for (var i = 0; i < n; i++) {
      var y = Math.pow(r(), 1.4) * horizonY * 0.95
      stars.push({ x: r() * W, y: y, b: 0.25 + 0.75 * Math.pow(r(), 3), tw: r() * 6.28, s: r() < 0.08 ? 2 : 1 })
    }
  }

  function makeClouds() {
    var r = rng(31)
    clouds = []
    var count = Math.round(4 + 10 * props.clouds)
    for (var i = 0; i < count; i++) {
      var w = Math.max(W, H) * (0.12 + r() * 0.16)
      var puffs = []
      var np = 6 + Math.floor(r() * 6)
      for (var p = 0; p < np; p++) puffs.push({ x: (r() - 0.5) * w * 0.8, y: (r() - 0.6) * w * 0.12, r: w * (0.10 + r() * 0.13) })
      clouds.push({ x: r() * (W + w) - w / 2, y: horizonY * (0.12 + r() * 0.6), w: w, puffs: puffs, v: 2 + r() * 5, sprite: null, a: 0.5 + 0.5 * r() })
    }
  }

  function renderCloud(cl, s) {
    var w = cl.w * 1.3, h = cl.w * 0.55
    var c = cl.sprite || document.createElement('canvas')
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
    var b = c.getContext('2d')
    b.setTransform(dpr, 0, 0, dpr, 0, 0)
    b.clearRect(0, 0, w, h)
    var lit = mix(mix([60, 70, 100], [255, 255, 255], s.light), [255, 180, 140], s.golden * 0.6)
    var shade = mix(mix([30, 36, 60], [190, 200, 220], s.light), [170, 110, 130], s.golden * 0.5)
    for (var i = 0; i < cl.puffs.length; i++) {
      var p = cl.puffs[i]
      var x = w / 2 + p.x, y = h * 0.62 + p.y
      var g = b.createRadialGradient(x, y - p.r * 0.35, 0, x, y, p.r)
      g.addColorStop(0, css(lit, 0.55))
      g.addColorStop(0.6, css(mix(lit, shade, 0.5), 0.3))
      g.addColorStop(1, css(shade, 0))
      b.fillStyle = g
      b.beginPath(); b.arc(x, y, p.r, 0, Math.PI * 2); b.fill()
    }
    cl.sprite = c
  }

  function refreshLayers(force) {
    state = computeState()
    var key = Math.floor(state.date.getTime() / 20000) + '|' + W + 'x' + H + '|' + JSON.stringify(props)
    if (!force && key === layerKey) return
    layerKey = key
    skyLayer = renderSky(state)
    landLayer = renderLand(state)
    moonSprite = renderMoon(state)
    for (var i = 0; i < clouds.length; i++) renderCloud(clouds[i], state)
  }

  // ---- per-frame drawing -----------------------------------------------------
  function draw(dt) {
    refreshLayers(false)
    var s = state
    ctx.drawImage(skyLayer, 0, 0, W, H)

    var night = 1 - smooth(-0.22, -0.02, s.sunE)
    if (night > 0.01) {
      ctx.fillStyle = '#ffffff'
      for (var i = 0; i < stars.length; i++) {
        var st = stars[i]
        var a = night * st.b * (0.75 + 0.25 * Math.sin(time * (0.7 + st.b) + st.tw)) * smooth(0, horizonY * 0.35, horizonY - st.y)
        if (a < 0.02) continue
        ctx.globalAlpha = a
        ctx.fillRect(st.x, st.y, st.s, st.s)
      }
      ctx.globalAlpha = 1
    }

    // Moon: up at night, crossing the sky opposite the sun.
    var moonE = -s.sunE
    if (moonE > -0.1) {
      var mp = arcPos(s.nightT, moonE)
      var ms = moonSprite.width / dpr
      ctx.globalAlpha = smooth(-0.1, 0.05, moonE) * (0.35 + 0.65 * night)
      ctx.drawImage(moonSprite, mp[0] - ms / 2, mp[1] - ms / 2, ms, ms)
      ctx.globalAlpha = 1
    }

    if (props.clouds > 0) {
      ctx.globalAlpha = Math.min(1, 0.25 + props.clouds)
      for (var c = 0; c < clouds.length; c++) {
        var cl = clouds[c]
        cl.x += cl.v * dt
        var cw = cl.sprite.width / dpr
        if (cl.x - cw / 2 > W) cl.x = -cw / 2
        ctx.globalAlpha = Math.min(1, 0.25 + props.clouds) * cl.a * (0.45 + 0.55 * s.light)
        ctx.drawImage(cl.sprite, cl.x - cw / 2, cl.y - cl.sprite.height / dpr * 0.62)
      }
      ctx.globalAlpha = 1
    }

    ctx.drawImage(landLayer, 0, 0, W, H)
  }

  // ---- clock ----------------------------------------------------------------
  var lastClock = ''
  function updateClock() {
    clockEl.style.opacity = props.showClock ? '1' : '0'
    if (!props.showClock) return
    var d = now()
    var fmt = props.clockFormat
    var opts = { hour: 'numeric', minute: '2-digit' }
    if (fmt === '24h') opts.hourCycle = 'h23'
    if (fmt === '12h') opts.hourCycle = 'h12'
    var parts = new Intl.DateTimeFormat(undefined, opts).formatToParts(d)
    var t = '', ap = ''
    parts.forEach(function (p) { if (p.type === 'dayPeriod') ap = p.value; else if (p.type !== 'literal' || p.value.trim()) t += p.value })
    t = t.trim()
    var ds = props.showDate ? d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }) : ''
    var key = t + ap + ds
    if (key === lastClock) return
    lastClock = key
    timeEl.textContent = t
    if (ap) { var span = document.createElement('span'); span.id = 'ampm'; span.textContent = ap; timeEl.appendChild(span) }
    dateEl.textContent = ds
    dateEl.style.display = ds ? '' : 'none'
  }

  // ---- loop -------------------------------------------------------------------
  function frame(nowMs) {
    raf = 0
    if (paused) return
    var limit = perch && perch.fpsLimit > 0 ? Math.min(perch.fpsLimit, INTERNAL_FPS) : INTERNAL_FPS
    if (lastDraw && nowMs - lastDraw < 1000 / limit - 1.5) { raf = requestAnimationFrame(frame); return }
    var dt = last ? Math.min((nowMs - last) / 1000, 0.25) : 1 / 30
    last = nowMs; lastDraw = nowMs
    time += dt
    draw(dt)
    updateClock()
    raf = requestAnimationFrame(frame)
  }
  function kick() { if (!raf && !paused) { last = 0; raf = requestAnimationFrame(frame) } }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
    W = window.innerWidth
    H = window.innerHeight
    // Horizon a bit lower on portrait screens so the sky still has room.
    horizonY = H * (W / H < 1 ? 0.68 : 0.64)
    canvas.width = Math.max(1, Math.round(W * dpr))
    canvas.height = Math.max(1, Math.round(H * dpr))
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    makeStars()
    makeClouds()
    refreshLayers(true)
    draw(0)
    updateClock()
    kick()
  }

  function applyProps(v) {
    var prevClouds = props.clouds
    props = assign({}, DEFAULTS, v)
    if (props.clouds !== prevClouds) makeClouds()
    lastClock = ''
    refreshLayers(true)
    draw(0)
    updateClock()
    kick()
  }

  if (perch) {
    perch.on('properties', applyProps)
    perch.on('paused', function (p) { paused = !!p; if (!paused) { refreshLayers(true); kick() } })
  } else {
    document.addEventListener('visibilitychange', function () { paused = document.hidden; if (!paused) kick() })
  }
  window.addEventListener('resize', resize)
  resize()
})()
