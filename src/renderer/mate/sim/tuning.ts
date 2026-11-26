/** Every tuning constant of the mate simulation. Distances in CSS px, times in seconds. */
export const TUNING = {
  /** Largest step the sim integrates at once (s). */
  maxDt: 0.1,
  /** px/s² */
  gravity: 2400,
  /** Fastest fall (px/s). Jumps are exact ballistic arcs and do not use it. */
  terminalVelocity: 1600,
  /** Fraction of horizontal speed kept after bouncing off a screen edge. */
  wallRestitution: 0.5,

  /** px/s */
  walkSpeed: 70,
  /** Spontaneous walks shorter than this (px) are not started. */
  minWalkDistance: 24,

  /** Horizontal reach of a spontaneous jump (px). */
  jumpRange: 700,
  /** Arc apex height above the higher end of a jump: min + perPx * |dx|, capped at max (px). */
  jumpArcMin: 40,
  jumpArcPerPx: 0.2,
  jumpArcMax: 220,

  /** Drag samples within this window (s) give the release velocity. */
  throwWindow: 0.1,
  /** px/s */
  maxThrowSpeed: 2500,

  /** Watches the cursor while it is within this distance of the body centre (px). */
  lookRadius: 500,

  /** Fixed action lengths (s). */
  landTime: 0.25,
  waveTime: 1.4,
  petTime: 1.2,
  /** [min, max] action lengths (s). Idle is additionally scaled by (1.5 - activity). */
  idleTime: [1.5, 5],
  sitTime: [6, 20],
  sleepTime: [20, 60],
  /** Chance that a finished sit turns into sleep: base + perCalm * (1 - activity). */
  sleepChanceBase: 0.2,
  sleepChancePerCalm: 0.5,

  /** Relative weights of what follows idle: base + perActivity * activity (walk, jump) or * (1 - activity) (sit). */
  walkWeightBase: 0.15,
  walkWeightPerActivity: 0.9,
  jumpWeightBase: 0.05,
  jumpWeightPerActivity: 0.3,
  sitWeightBase: 0.1,
  sitWeightPerCalm: 0.6,
  waveWeight: 0.06,
  idleWeight: 0.2
} as const
