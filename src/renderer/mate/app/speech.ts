import type { MateSimEvent, MateSimState } from '../types'

export type SpeechTrigger = 'greeting' | 'pet' | 'thrown' | 'hardLanding' | 'wake' | 'idle'

type LineSet = 'morning' | 'afternoon' | 'evening' | 'night' | Exclude<SpeechTrigger, 'greeting'>

export const LINES: Record<LineSet, readonly string[]> = {
  morning: ['Morning! Fresh day, fresh windows.', 'Good morning. I saved you a perch.', 'Up and fluffed. Morning!'],
  afternoon: ['Afternoon! The light is lovely up here.', 'Hello again. Busy day?', 'Afternoon. I have been supervising.'],
  evening: ['Evening. The taskbar is nice and warm.', 'Good evening! Long day?', 'Evening. Time to wind down a bit.'],
  night: ["Up late? I'll keep you company.", 'Shh... the windows are sleeping.', 'Night owl, are we? I am more of a lark.'],
  pet: ['Hee!', "Ooh, that's the spot.", 'More, please.', 'Prrrt!', 'Fluffier already.'],
  thrown: ['Wheee!', 'I can fly! Mostly!', 'Not the feathers!', 'Weeeee-oh-no'],
  hardLanding: ['Oof.', 'Stuck the landing. Sort of.', 'I meant to do that.', 'Ow. Fine. Fine!'],
  wake: ['Mm... was I snoring?', "Huh? I'm up! I'm up.", 'Five more minutes...'],
  idle: ['I like it up here.', 'Nice wallpaper, by the way.', 'Window tops are the best seats.', 'Pip pip.', 'Ever just... perch?']
}

/** Chance that a trigger actually says something; the rest stay silent so Pip is not chatty. */
const CHANCE: Record<SpeechTrigger, number> = {
  greeting: 1,
  pet: 0.35,
  thrown: 0.6,
  hardLanding: 0.6,
  wake: 0.5,
  idle: 1
}
/** Minimum quiet time after any automatic line. */
export const COOLDOWN_MS = 20_000
const IDLE_MIN_MS = 6 * 60_000
const IDLE_SPREAD_MS = 8 * 60_000
/** px/s. Release speeds and impact speeds above these count as a throw / a hard landing. */
export const THROW_SPEED = 700
export const HARD_LANDING_SPEED = 1500

export function greetingSet(hour: number): LineSet {
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 18) return 'afternoon'
  if (hour >= 18 && hour < 23) return 'evening'
  return 'night'
}

/** What a step's events mean for speech. `state` is the sim state after the step. */
export function triggersFor(events: readonly MateSimEvent[], state: Readonly<MateSimState>): SpeechTrigger[] {
  const out: SpeechTrigger[] = []
  for (const e of events) {
    if (e.type === 'landed') {
      if (e.impactSpeed >= HARD_LANDING_SPEED) out.push('hardLanding')
    } else if (e.action === 'pet') {
      out.push('pet')
    } else if (e.previous === 'sleep' && e.action !== 'sleep') {
      out.push('wake')
    } else if (e.previous === 'dragged' && e.action === 'fall' && Math.hypot(state.vx, state.vy) >= THROW_SPEED) {
      out.push('thrown')
    }
  }
  return out
}

export interface Speech {
  /** A line for this trigger, or null to stay quiet. */
  react(trigger: SpeechTrigger, now: number, hour: number): string | null
  /** Call regularly while the mate is idle or sitting; occasionally returns a remark. */
  idle(now: number): string | null
}

export function createSpeech(rng: () => number = Math.random): Speech {
  let quietUntil = 0
  let nextIdle: number | null = null
  const lastLine = new Map<LineSet, string>()

  function pick(set: LineSet): string {
    const lines = LINES[set]
    const options = lines.length > 1 ? lines.filter((l) => l !== lastLine.get(set)) : lines
    const line = options[Math.min(options.length - 1, Math.floor(rng() * options.length))]
    lastLine.set(set, line)
    return line
  }

  function scheduleIdle(now: number): void {
    nextIdle = now + IDLE_MIN_MS + rng() * IDLE_SPREAD_MS
  }

  function react(trigger: SpeechTrigger, now: number, hour: number): string | null {
    if (now < quietUntil || rng() >= CHANCE[trigger]) return null
    quietUntil = now + COOLDOWN_MS
    scheduleIdle(now)
    return pick(trigger === 'greeting' ? greetingSet(hour) : trigger)
  }

  return {
    react,
    idle(now) {
      if (nextIdle === null) scheduleIdle(now)
      return now >= nextIdle! ? react('idle', now, 0) : null
    }
  }
}
