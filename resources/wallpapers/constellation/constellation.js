// Constellation - drifting stars that link into constellations and answer the cursor.
// Perch built-in wallpaper. Runs with or without the Perch SDK (window.perch).
;(function () {
  'use strict'

  var DEFAULTS = {
    starColor: '#dce8ff',
    lineColor: '#7d97ff',
    bgTop: '#060914',
    bgBottom: '#16102c',
    density: 70,
    linkDistance: 150,
    speed: 1,
    cursor: 'attract',
    clickBurst: true
  }
  var MAX_DPR = 1.5
  var perch = window.perch

  var canvas = document.getElementById('c')
  var ctx = canvas.getContext('2d')
  var props = assign({}, DEFAULTS, perch && perch.properties)
  var W = 0, H = 0, dpr = 1
  var stars = []
  var bursts = []
  var sparks = []
  var pointer = { x: 0, y: 0, active: false, buttons: 0 }
  var paused = !!(perch && perch.paused)
  var raf = 0, last = 0, lastDraw = 0
  var bgGradient = null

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
  function rgba(c, a) { return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')' }

  // ---- setup -------------------------------------------------------------
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
    W = window.innerWidth
    H = window.innerHeight
    canvas.width = Math.max(1, Math.round(W * dpr))
    canvas.height = Math.max(1, Math.round(H * dpr))
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    bgGradient = null
    populate()
    kick()
  }

  function makeStar(x, y) {
    var a = Math.random() * Math.PI * 2
    var sp = 4 + Math.random() * 9
    var big = Math.random() < 0.08
    return {
      x: x, y: y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      bx: Math.cos(a) * sp, by: Math.sin(a) * sp, // preferred drift velocity
      r: big ? 1.6 + Math.random() * 0.9 : 0.6 + Math.random() * 0.8,
      tw: Math.random() * Math.PI * 2,
      big: big
    }
  }

  function populate() {
    var target = Math.round((W * H) / 1e6 * props.density)
    target = Math.max(10, Math.min(target, 900))
    while (stars.length < target) stars.push(makeStar(Math.random() * W, Math.random() * H))
    if (stars.length > target) stars.length = target
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i]
      if (s.x > W + 20 || s.y > H + 20) { s.x = Math.random() * W; s.y = Math.random() * H }
    }
  }

  // ---- simulation ---------------------------------------------------------
  function step(dt) {
    var speed = props.speed
    var mode = props.cursor
    var R = 200
    var pull = pointer.active && mode !== 'off'
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i]
      // Relax towards the preferred drift; slowly rotate it so paths curve gently.
      var rot = 0.05 * dt * Math.sin(s.tw * 0.37)
      var c = Math.cos(rot), sn = Math.sin(rot)
      var bx = s.bx * c - s.by * sn, by = s.bx * sn + s.by * c
      s.bx = bx; s.by = by
      var k = Math.min(1, dt * 0.8)
      s.vx += (s.bx * speed - s.vx) * k
      s.vy += (s.by * speed - s.vy) * k
      if (pull) {
        var dx = pointer.x - s.x, dy = pointer.y - s.y
        var d2 = dx * dx + dy * dy
        if (d2 < R * R && d2 > 1) {
          var d = Math.sqrt(d2)
          var f = (1 - d / R) * 60 * dt * (mode === 'repel' ? -1.6 : 1)
          if (mode === 'attract' && d < 40) f *= d / 40 // settle around the cursor, don't collapse onto it
          s.vx += (dx / d) * f
          s.vy += (dy / d) * f
        }
      }
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.tw += dt
      var m = 30
      if (s.x < -m) s.x += W + 2 * m; else if (s.x > W + m) s.x -= W + 2 * m
      if (s.y < -m) s.y += H + 2 * m; else if (s.y > H + m) s.y -= H + 2 * m
    }
    for (var b = bursts.length - 1; b >= 0; b--) { bursts[b].t += dt; if (bursts[b].t > 1.6) bursts.splice(b, 1) }
    for (var p = sparks.length - 1; p >= 0; p--) {
      var sp = sparks[p]
      sp.t += dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vx *= 1 - dt * 1.5; sp.vy *= 1 - dt * 1.5
      if (sp.t > sp.life) sparks.splice(p, 1)
    }
  }

  function burst(x, y) {
    if (!props.clickBurst) return
    bursts.push({ x: x, y: y, t: 0 })
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i]
      var dx = s.x - x, dy = s.y - y
      var d = Math.sqrt(dx * dx + dy * dy) || 1
      if (d < 260) {
        var f = (1 - d / 260) * 140
        s.vx += (dx / d) * f
        s.vy += (dy / d) * f
      }
    }
    for (var j = 0; j < 18; j++) {
      var a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 120
      sparks.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.8 + Math.random() * 0.8 })
    }
    kick()
  }

  // ---- drawing --------------------------------------------------------------
  // Static backdrop (gradient, a soft glow, faint distant stars), rendered once per change.
  function renderBackground() {
    var bg = document.createElement('canvas')
    bg.width = canvas.width
    bg.height = canvas.height
    var b = bg.getContext('2d')
    b.setTransform(dpr, 0, 0, dpr, 0, 0)
    var g = b.createLinearGradient(0, 0, W * 0.25, H)
    g.addColorStop(0, props.bgTop)
    g.addColorStop(1, props.bgBottom)
    b.fillStyle = g
    b.fillRect(0, 0, W, H)
    var lc = hexToRgb(props.lineColor)
    var rg = b.createRadialGradient(W * 0.72, H * 0.42, 0, W * 0.72, H * 0.42, Math.max(W, H) * 0.6)
    rg.addColorStop(0, rgba(lc, 0.07))
    rg.addColorStop(1, rgba(lc, 0))
    b.fillStyle = rg
    b.fillRect(0, 0, W, H)
    var sc = hexToRgb(props.starColor)
    var seed = 12345
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    var n = Math.round((W * H) / 4000)
    for (var i = 0; i < n; i++) {
      var a = 0.05 + 0.25 * Math.pow(rnd(), 3)
      b.fillStyle = rgba(sc, a)
      b.fillRect(rnd() * W, rnd() * H, 1, 1)
    }
    return bg
  }

  var BUCKETS = 6
  var bucketPaths = []

  function draw() {
    if (!bgGradient) bgGradient = renderBackground()
    ctx.globalCompositeOperation = 'source-over'
    ctx.drawImage(bgGradient, 0, 0, W, H)

    var L = props.linkDistance
    var L2 = L * L
    var lineRgb = hexToRgb(props.lineColor)
    var starRgb = hexToRgb(props.starColor)

    // Spatial hash so linking stays O(n).
    var cell = L
    var cols = Math.ceil((W + 80) / cell) + 1
    var grid = new Map()
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i]
      var key = Math.floor((s.y + 40) / cell) * cols + Math.floor((s.x + 40) / cell)
      var list = grid.get(key)
      if (!list) grid.set(key, (list = []))
      list.push(i)
    }
    for (var b = 0; b < BUCKETS; b++) bucketPaths[b] = new Path2D()
    for (var a = 0; a < stars.length; a++) {
      var p = stars[a]
      var cx = Math.floor((p.x + 40) / cell), cy = Math.floor((p.y + 40) / cell)
      for (var oy = 0; oy <= 1; oy++) {
        for (var ox = -1; ox <= 1; ox++) {
          if (oy === 0 && ox < 0) continue
          var l2 = grid.get((cy + oy) * cols + cx + ox)
          if (!l2) continue
          for (var n = 0; n < l2.length; n++) {
            var j = l2[n]
            if (oy === 0 && ox === 0 && j <= a) continue
            var q = stars[j]
            var dx = p.x - q.x, dy = p.y - q.y
            var d2 = dx * dx + dy * dy
            if (d2 < L2) {
              var bk = Math.min(BUCKETS - 1, Math.floor((d2 / L2) * BUCKETS))
              bucketPaths[bk].moveTo(p.x, p.y)
              bucketPaths[bk].lineTo(q.x, q.y)
            }
          }
        }
      }
    }
    ctx.lineWidth = 0.8
    for (var k = 0; k < BUCKETS; k++) {
      var alpha = 0.42 * Math.pow(1 - (k + 0.5) / BUCKETS, 1.6)
      ctx.strokeStyle = rgba(lineRgb, alpha)
      ctx.stroke(bucketPaths[k])
    }

    // Links from the cursor to nearby stars.
    if (pointer.active && props.cursor !== 'off') {
      var cr = L * 1.2
      ctx.beginPath()
      for (var c = 0; c < stars.length; c++) {
        var cs = stars[c]
        var ddx = cs.x - pointer.x, ddy = cs.y - pointer.y
        if (ddx * ddx + ddy * ddy < cr * cr) { ctx.moveTo(pointer.x, pointer.y); ctx.lineTo(cs.x, cs.y) }
      }
      ctx.strokeStyle = rgba(lineRgb, 0.16)
      ctx.stroke()
    }

    // Stars: small ones in one path, bright ones with a soft halo.
    ctx.fillStyle = rgba(starRgb, 0.85)
    ctx.beginPath()
    for (var m = 0; m < stars.length; m++) {
      var st = stars[m]
      var r = st.r * (0.85 + 0.15 * Math.sin(st.tw * 1.3))
      ctx.moveTo(st.x + r, st.y)
      ctx.arc(st.x, st.y, r, 0, Math.PI * 2)
    }
    ctx.fill()
    ctx.globalCompositeOperation = 'lighter'
    for (var h = 0; h < stars.length; h++) {
      var bs = stars[h]
      if (!bs.big) continue
      var g = ctx.createRadialGradient(bs.x, bs.y, 0, bs.x, bs.y, bs.r * 7)
      g.addColorStop(0, rgba(starRgb, 0.35))
      g.addColorStop(1, rgba(starRgb, 0))
      ctx.fillStyle = g
      ctx.fillRect(bs.x - bs.r * 7, bs.y - bs.r * 7, bs.r * 14, bs.r * 14)
    }

    // Click bursts: an expanding ring and a few sparks.
    for (var u = 0; u < bursts.length; u++) {
      var bu = bursts[u]
      var e = bu.t / 1.6
      ctx.beginPath()
      ctx.arc(bu.x, bu.y, 20 + e * 220, 0, Math.PI * 2)
      ctx.strokeStyle = rgba(lineRgb, 0.5 * (1 - e) * (1 - e))
      ctx.lineWidth = 1.5
      ctx.stroke()
    }
    if (sparks.length) {
      ctx.fillStyle = rgba(starRgb, 0.9)
      for (var v = 0; v < sparks.length; v++) {
        var sk = sparks[v]
        ctx.globalAlpha = Math.max(0, 1 - sk.t / sk.life)
        ctx.fillRect(sk.x - 1, sk.y - 1, 2, 2)
      }
      ctx.globalAlpha = 1
    }
    ctx.globalCompositeOperation = 'source-over'
  }

  // ---- loop --------------------------------------------------------------
  function frame(now) {
    raf = 0
    if (paused) return
    var limit = perch ? perch.fpsLimit : 0
    if (limit > 0 && lastDraw && now - lastDraw < 1000 / limit - 1.5) { raf = requestAnimationFrame(frame); return }
    var dt = last ? Math.min((now - last) / 1000, 0.1) : 1 / 60
    last = now
    lastDraw = now
    step(dt)
    draw()
    raf = requestAnimationFrame(frame)
  }
  function kick() {
    if (!raf && !paused) { last = 0; raf = requestAnimationFrame(frame) }
  }

  // ---- inputs ------------------------------------------------------------
  function applyProps(v) {
    var prevDensity = props.density
    props = assign({}, DEFAULTS, v)
    bgGradient = null
    if (props.density !== prevDensity) populate()
    if (paused) draw() // show the change even while paused
    kick()
  }
  function onPointer(x, y, buttons, over) {
    var wasDown = pointer.buttons & 1
    pointer.x = x; pointer.y = y; pointer.buttons = buttons; pointer.active = over
    if (over && (buttons & 1) && !wasDown) burst(x, y)
  }

  if (perch) {
    perch.on('properties', applyProps)
    perch.on('pointer', function (p) { onPointer(p.x, p.y, p.buttons, !!p.overDesktop) })
    perch.on('paused', function (p) { paused = !!p; if (!paused) kick() })
  } else {
    // Developing in a normal browser: use real mouse events.
    window.addEventListener('mousemove', function (e) { onPointer(e.clientX, e.clientY, e.buttons, true) })
    window.addEventListener('mousedown', function (e) { onPointer(e.clientX, e.clientY, e.buttons, true) })
    window.addEventListener('mouseup', function (e) { onPointer(e.clientX, e.clientY, e.buttons, true) })
    window.addEventListener('mouseleave', function () { pointer.active = false })
    document.addEventListener('visibilitychange', function () { paused = document.hidden; if (!paused) kick() })
  }
  window.addEventListener('resize', resize)
  resize()
})()
