import { AUDIO_BINS } from './shader-source'
import { fillBins, logBinRanges } from './audio-bins'
import type { ReportError } from './player'

const FFT_SIZE = 4096
const FRAME_MS = 1000 / 60

interface Capture {
  stream: MediaStream
  ctx: AudioContext
  analyser: AnalyserNode
  freq: Uint8Array<ArrayBuffer>
  ranges: Uint16Array
}

/**
 * System-audio loopback via getDisplayMedia (main grants a screen source with audio: 'loopback').
 * The video track is stopped at once and the audio only feeds an AnalyserNode, never the speakers.
 */
async function openCapture(): Promise<Capture> {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
  for (const t of stream.getVideoTracks()) t.stop()
  if (!stream.getAudioTracks().length) {
    stream.getTracks().forEach((t) => t.stop())
    throw new Error('the capture has no audio track')
  }
  const ctx = new AudioContext()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = FFT_SIZE
  analyser.smoothingTimeConstant = 0.6
  analyser.minDecibels = -85
  analyser.maxDecibels = -20
  ctx.createMediaStreamSource(stream).connect(analyser)
  return {
    stream,
    ctx,
    analyser,
    freq: new Uint8Array(analyser.frequencyBinCount),
    ranges: logBinRanges(AUDIO_BINS, ctx.sampleRate, FFT_SIZE)
  }
}

function closeCapture(c: Capture): void {
  c.stream.getTracks().forEach((t) => t.stop())
  void c.ctx.close()
}

/**
 * Feeds `emit` ~60x/s while enabled and not paused: the live spectrum, or zeros if capture failed.
 * Emits zeros once when disabled so players do not keep a stale spectrum.
 */
export function createAudioFeed(reportError: ReportError, emit: (bins: Float32Array, level: number) => void) {
  const bins = new Float32Array(AUDIO_BINS)
  let enabled = false
  let paused = false
  let capture: Capture | null = null
  let generation = 0
  let raf = 0
  let last = 0

  const tick = (now: number): void => {
    raf = requestAnimationFrame(tick)
    if (now - last < FRAME_MS - 2) return
    last = now
    if (!capture) return emit(bins, 0)
    capture.analyser.getByteFrequencyData(capture.freq)
    emit(bins, fillBins(capture.freq, capture.ranges, bins))
  }

  function open(): void {
    const gen = ++generation
    openCapture().then(
      (c) => {
        if (gen !== generation) return closeCapture(c)
        capture = c
        if (paused) void c.ctx.suspend()
      },
      (err: Error) => {
        // Stay enabled with zeros; a retry happens only after audio is switched off and on again.
        if (gen === generation) reportError(`System audio capture failed: ${err.message}`)
      }
    )
  }

  return {
    set(nextEnabled: boolean, nextPaused: boolean): void {
      const wasEnabled = enabled
      enabled = nextEnabled
      paused = nextPaused
      if (!enabled) {
        if (capture) closeCapture(capture)
        capture = null
        generation++
        cancelAnimationFrame(raf)
        raf = 0
        if (wasEnabled) emit(bins.fill(0), 0)
        return
      }
      if (!wasEnabled) open()
      if (capture) void (paused ? capture.ctx.suspend() : capture.ctx.resume())
      if (paused) {
        cancelAnimationFrame(raf)
        raf = 0
      } else if (!raf) {
        raf = requestAnimationFrame(tick)
      }
    }
  }
}
