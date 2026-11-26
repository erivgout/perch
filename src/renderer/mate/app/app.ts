import type { MateHostApi } from '@shared/ipc'
import type { MateEnvironment, MateHostState, MateInfo, Point } from '@shared/types'
import { createBirdRenderer } from '../render/bird'
import { createMateSim } from '../sim'
import type { CharacterRenderer, MateSim, MateSimEvent, MateSimOptions } from '../types'
import { createBubble } from './bubble'
import { type GestureOutput, createGesture } from './gesture'
import { createInteractiveTracker } from './interactive'
import { createSpeech, triggersFor } from './speech'

/** A pointer event older than this yields to the environment's cursor (slower, but always sent). */
const POINTER_FRESH_MS = 250
const OUTSIDE: Point = { x: -1e6, y: -1e6 }

async function loadRenderer(mate: MateInfo): Promise<CharacterRenderer> {
  let renderer: CharacterRenderer
  if (mate.manifest.kind === 'vrm') {
    renderer = (await import('../render/vrm')).createVrmRenderer()
  } else if (mate.manifest.renderer === 'bird') {
    renderer = createBirdRenderer()
  } else {
    throw new Error(`unknown procedural renderer "${mate.manifest.renderer ?? ''}"`)
  }
  try {
    await renderer.load(mate)
    return renderer
  } catch (err) {
    renderer.dispose()
    throw err
  }
}

const message = (err: unknown): string => (err instanceof Error ? err.message : String(err))

export function startMateApp(host: MateHostApi, root: HTMLElement): void {
  const tracker = createInteractiveTracker((v) => host.setInteractive(v))
  const gesture = createGesture()
  const speech = createSpeech()
  const bubble = createBubble()
  root.append(bubble.element)

  let hostState: MateHostState | null = null
  let env: MateEnvironment | null = null
  let sim: MateSim | null = null
  let renderer: CharacterRenderer | null = null
  let mateKey = ''
  let loadId = 0
  let raf = 0
  let lastFrame = 0
  let greeted = false
  let pointer: { at: Point; time: number } | null = null
  const reported = new Set<string>()

  function report(text: string): void {
    if (reported.has(text)) return
    reported.add(text)
    host.reportError(text)
  }

  /** Every error path lands here: back to click-through first, then report. */
  function fail(err: unknown): void {
    tracker.release()
    try {
      apply(gesture.cancel())
    } catch {
      // The sim may be what failed; the gesture is already reset.
    }
    report(message(err))
  }

  function guard<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
    return (...args) => {
      try {
        fn(...args)
      } catch (err) {
        fail(err)
      }
    }
  }

  const running = (): boolean => hostState?.active === true && renderer !== null && sim !== null && env !== null

  function simOptions(r: CharacterRenderer, s: MateHostState): MateSimOptions {
    const { scale, activity, roam, perchOnWindows, followCursor } = s.settings
    return {
      bodyWidth: r.bodySize.width * scale,
      bodyHeight: r.bodySize.height * scale,
      activity,
      roam,
      perchOnWindows,
      followCursor
    }
  }

  function cursor(now: number): Point | null {
    if (pointer && now - pointer.time < POINTER_FRESH_MS) return pointer.at
    return env?.cursor ?? null
  }

  function refreshHover(now: number): void {
    const c = cursor(now)
    const overMate = c !== null && renderer !== null && renderer.hitTest(c)
    tracker.setHover(overMate || (c !== null && bubble.hitTest(c)))
    root.classList.toggle('grab', overMate)
  }

  function apply(outputs: GestureOutput[]): void {
    for (const o of outputs) {
      if (!sim) break
      if (o.type === 'startDrag') sim.startDrag(o.at)
      else if (o.type === 'dragTo') sim.dragTo(o.at)
      else if (o.type === 'endDrag') sim.endDrag()
      else sim.pet()
    }
    tracker.setHolding(gesture.pressed)
    root.classList.toggle('grabbing', gesture.pressed)
  }

  function say(line: string | null, now: number): void {
    if (line && running()) bubble.show(line, now)
  }

  function onSimEvents(events: MateSimEvent[], now: number): void {
    if (!hostState?.settings.speech || !sim) return
    for (const trigger of triggersFor(events, sim.state)) {
      say(speech.react(trigger, now, new Date().getHours()), now)
    }
  }

  function frame(t: number): void {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, Math.max(0, (t - lastFrame) / 1000))
    lastFrame = t
    try {
      if (!sim || !renderer || !env || !hostState) return
      apply(gesture.tick(t))
      onSimEvents(sim.step(dt), t)
      renderer.update(sim.state, dt, { scale: hostState.settings.scale, cursor: cursor(t) })
      refreshHover(t)
      bubble.update(renderer.getBubbleAnchor(), env.size, t)
      const { action } = sim.state
      if (hostState.settings.speech && (action === 'idle' || action === 'sit')) say(speech.idle(t), t)
    } catch (err) {
      fail(err)
    }
  }

  function syncRunning(): void {
    const run = running()
    tracker.setEnabled(run)
    if (renderer) renderer.element.style.visibility = hostState?.active ? 'visible' : 'hidden'
    if (run && !raf) {
      lastFrame = performance.now()
      raf = requestAnimationFrame(frame)
      if (!greeted) {
        greeted = true
        if (hostState!.settings.speech) say(speech.react('greeting', lastFrame, new Date().getHours()), lastFrame)
      }
    } else if (!run && raf) {
      cancelAnimationFrame(raf)
      raf = 0
      apply(gesture.cancel())
      bubble.hide()
    }
  }

  function dropRenderer(): void {
    if (!renderer) return
    apply(gesture.cancel())
    renderer.dispose()
    renderer.element.remove()
    renderer = null
    syncRunning()
  }

  async function switchMate(mate: MateInfo): Promise<void> {
    const id = ++loadId
    dropRenderer()
    let next: CharacterRenderer
    try {
      next = await loadRenderer(mate)
    } catch (err) {
      report(`Could not load mate "${mate.manifest.name}": ${message(err)}. Showing Pip instead.`)
      next = createBirdRenderer()
      await next.load(mate)
    }
    if (id !== loadId) return next.dispose()
    renderer = next
    root.prepend(next.element)
    if (!sim) {
      sim = createMateSim(simOptions(next, hostState!))
      if (env) sim.setEnvironment(env)
    } else {
      sim.setOptions(simOptions(next, hostState!))
    }
    syncRunning()
  }

  host.onState(
    guard((s) => {
      hostState = s
      const key = `${s.mate.id}|${s.mate.entryUrl ?? ''}`
      if (key !== mateKey) {
        mateKey = key
        switchMate(s.mate).catch(fail)
      }
      if (sim && renderer) sim.setOptions(simOptions(renderer, s))
      syncRunning()
    })
  )

  host.onEnvironment(
    guard((e) => {
      env = e
      sim?.setEnvironment(e)
      syncRunning()
      refreshHover(performance.now())
    })
  )

  host.onCommand(
    guard((c) => {
      if (c.type === 'say') say(c.text, performance.now())
      else sim?.command(c)
    })
  )

  const at = (e: MouseEvent): Point => ({ x: e.clientX, y: e.clientY })

  root.addEventListener(
    'pointermove',
    guard((e: PointerEvent) => {
      const now = performance.now()
      pointer = { at: at(e), time: now }
      if (gesture.pressed) {
        // A release we never saw (e.g. it happened over another window): treat it as one now.
        apply((e.buttons & 1) === 0 ? gesture.up(at(e), now) : gesture.move(at(e), now))
      }
      refreshHover(now)
    })
  )

  root.addEventListener(
    'pointerdown',
    guard((e: PointerEvent) => {
      if (e.button !== 0 || !running()) return
      const p = at(e)
      const now = performance.now()
      if (renderer!.hitTest(p)) {
        e.preventDefault()
        root.setPointerCapture(e.pointerId)
        gesture.down(p, now)
        apply([]) // nothing for the sim yet, but hold interactivity from this moment
      } else if (bubble.hitTest(p)) {
        bubble.hide()
        refreshHover(now)
      }
    })
  )

  root.addEventListener(
    'pointerup',
    guard((e: PointerEvent) => {
      const now = performance.now()
      if (e.button === 0 && gesture.pressed) apply(gesture.up(at(e), now))
      refreshHover(now)
    })
  )

  const cancel = guard(() => apply(gesture.cancel()))
  root.addEventListener('pointercancel', cancel)
  root.addEventListener('lostpointercapture', cancel)
  window.addEventListener('blur', cancel)

  document.documentElement.addEventListener(
    'mouseleave',
    guard(() => {
      const now = performance.now()
      pointer = { at: OUTSIDE, time: now }
      refreshHover(now)
    })
  )

  window.addEventListener(
    'contextmenu',
    guard((e: MouseEvent) => {
      e.preventDefault()
      if (!running() || !renderer!.hitTest(at(e))) return
      apply(gesture.cancel())
      host.showContextMenu()
    })
  )

  window.addEventListener('error', (e) => fail(e.error ?? e.message))
  window.addEventListener('unhandledrejection', (e) => fail(e.reason))
  window.addEventListener('pagehide', () => tracker.setEnabled(false))
}
