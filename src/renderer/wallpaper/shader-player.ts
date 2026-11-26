import type { WallpaperHostState, WallpaperInfo } from '@shared/types'
import type { Player, ReportError } from './player'
import { AUDIO_BINS, VERTEX_SHADER, propertyUniforms, wrapShader } from './shader-source'

const BUILTINS = ['iResolution', 'iTime', 'iTimeDelta', 'iFrame', 'iMouse', 'iDate', 'iAudio', 'iAudioLevel'] as const
type Builtin = (typeof BUILTINS)[number]

export function createShaderPlayer(info: WallpaperInfo, initial: WallpaperHostState, reportError: ReportError): Player {
  const name = info.manifest.name
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power'
  })

  let state = initial
  let source: string | null = null
  let program: WebGLProgram | null = null
  let loc = {} as Record<Builtin, WebGLUniformLocation | null>
  const propLocs = new Map<string, WebGLUniformLocation | null>()
  let destroyed = false

  let raf = 0
  let interval = 0
  let nextDue = 0
  let lastDraw = -1
  let time = 0
  let frame = 0

  let cssWidth = 1
  let cssHeight = 1
  const mouse = new Float32Array(4)
  let mouseDirty = true
  const audioBins = new Float32Array(AUDIO_BINS)
  let audioLevel = 0
  let audioDirty = true

  // iDate without a Date allocation per frame: re-derive local midnight once a minute.
  let midnight = 0
  let dateRefresh = 0
  let year = 0
  let month = 0
  let day = 0

  const fail = (what: string, log: string | null): void => {
    reportError(`Shader wallpaper "${name}": ${what}${log ? `\n${log}` : ''}`)
    if (gl) {
      gl.clearColor(0, 0, 0, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
  }

  function compile(type: number, src: string): WebGLShader | null {
    const shader = gl!.createShader(type)!
    gl!.shaderSource(shader, src)
    gl!.compileShader(shader)
    if (gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) return shader
    fail(type === gl!.VERTEX_SHADER ? 'vertex shader failed to compile' : 'failed to compile', gl!.getShaderInfoLog(shader))
    gl!.deleteShader(shader)
    return null
  }

  function build(): void {
    if (!gl || source === null || gl.isContextLost()) return
    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER)
    const fs = vs && compile(gl.FRAGMENT_SHADER, wrapShader(source))
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs)
      return
    }
    const prog = gl.createProgram()
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    gl.linkProgram(prog)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      fail('failed to link', gl.getProgramInfoLog(prog))
      gl.deleteProgram(prog)
      return
    }
    program = prog
    gl.useProgram(prog)
    loc = Object.fromEntries(BUILTINS.map((b) => [b, gl.getUniformLocation(prog, b)])) as typeof loc
    propLocs.clear()
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform3f(loc.iResolution, canvas.width, canvas.height, 1)
    mouseDirty = audioDirty = true
    applyValues()
    if (state.paused) draw(0)
    else start()
  }

  function applyValues(): void {
    if (!gl || !program) return
    for (const u of propertyUniforms(info.manifest.properties, state.values)) {
      if (!propLocs.has(u.name)) propLocs.set(u.name, gl.getUniformLocation(program, u.name))
      const l = propLocs.get(u.name)
      if (!l) continue
      if (typeof u.value === 'number') gl.uniform1f(l, u.value)
      else gl.uniform3f(l, u.value[0], u.value[1], u.value[2])
    }
  }

  function draw(dt: number): void {
    if (!gl || !program) return
    const nowMs = Date.now()
    if (nowMs >= dateRefresh) {
      const d = new Date(nowMs)
      year = d.getFullYear()
      month = d.getMonth()
      day = d.getDate()
      midnight = new Date(year, month, day).getTime()
      dateRefresh = nowMs + 60_000
    }
    gl.uniform1f(loc.iTime, time)
    gl.uniform1f(loc.iTimeDelta, dt)
    gl.uniform1i(loc.iFrame, frame++)
    gl.uniform4f(loc.iDate, year, month, day, (nowMs - midnight) / 1000)
    if (mouseDirty) {
      gl.uniform4fv(loc.iMouse, mouse)
      mouseDirty = false
    }
    if (audioDirty) {
      gl.uniform1fv(loc.iAudio, audioBins)
      gl.uniform1f(loc.iAudioLevel, audioLevel)
      audioDirty = false
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  const tick = (now: number): void => {
    raf = requestAnimationFrame(tick)
    // 1 ms of slack so a 60 Hz display is not halved by rAF jitter at a 60 fps cap.
    if (now < nextDue - 1) return
    nextDue = Math.max(nextDue + interval, now)
    const dt = lastDraw < 0 ? 0 : (now - lastDraw) / 1000
    lastDraw = now
    time += dt
    draw(dt)
  }

  function start(): void {
    if (raf || !program || state.paused || destroyed) return
    lastDraw = -1
    nextDue = 0
    raf = requestAnimationFrame(tick)
  }

  function stop(): void {
    cancelAnimationFrame(raf)
    raf = 0
  }

  const resize = new ResizeObserver(([entry]) => {
    const box = entry.devicePixelContentBoxSize?.[0]
    cssWidth = Math.max(1, entry.contentRect.width)
    cssHeight = Math.max(1, entry.contentRect.height)
    const w = Math.max(1, box ? box.inlineSize : Math.round(cssWidth * devicePixelRatio))
    const h = Math.max(1, box ? box.blockSize : Math.round(cssHeight * devicePixelRatio))
    if (w === canvas.width && h === canvas.height) return
    canvas.width = w
    canvas.height = h
    if (!gl || !program) return
    gl.viewport(0, 0, w, h)
    gl.uniform3f(loc.iResolution, w, h, 1)
    // Resizing clears the canvas; repaint once so a paused wallpaper does not go black.
    if (state.paused) draw(0)
  })
  resize.observe(canvas, { box: 'device-pixel-content-box' })

  const onLost = (e: Event): void => {
    e.preventDefault()
    stop()
    program = null
  }
  const onRestored = (): void => build()
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)

  interval = state.fpsLimit > 0 ? 1000 / state.fpsLimit : 0
  if (!gl) {
    fail('WebGL2 is not available', null)
  } else {
    fetch(info.entryUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.text()
      })
      .then((text) => {
        if (destroyed) return
        source = text
        build()
      })
      .catch((err: Error) => !destroyed && fail(`could not load ${info.entryUrl}: ${err.message}`, null))
  }

  return {
    element: canvas,
    apply(next, changed) {
      state = next
      if (changed.fpsLimit) interval = next.fpsLimit > 0 ? 1000 / next.fpsLimit : 0
      if (changed.values) {
        applyValues()
        if (next.paused) draw(0)
      }
      if (changed.paused) {
        if (next.paused) stop()
        else start()
      }
    },
    pointer(p) {
      mouse[0] = (p.x / cssWidth) * canvas.width
      mouse[1] = (1 - p.y / cssHeight) * canvas.height
      mouse[2] = p.overDesktop && p.buttons & 1 ? 1 : 0
      mouse[3] = p.overDesktop ? 1 : 0
      mouseDirty = true
    },
    audio(bins, level) {
      audioBins.set(bins)
      audioLevel = level
      audioDirty = true
    },
    destroy() {
      destroyed = true
      stop()
      resize.disconnect()
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      if (gl && program) gl.deleteProgram(program)
      program = null
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
      canvas.remove()
    }
  }
}
