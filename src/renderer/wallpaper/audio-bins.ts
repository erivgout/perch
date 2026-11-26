/**
 * Log-spaced band edges as FFT bin indices: band i covers [ranges[2i], ranges[2i+1]).
 * Bands narrower than one FFT bin still get one bin, so the low end repeats neighbours.
 */
export function logBinRanges(
  bands: number,
  sampleRate: number,
  fftSize: number,
  fMin = 40,
  fMax = 16000
): Uint16Array {
  const binHz = sampleRate / fftSize
  const last = fftSize / 2
  const top = Math.min(fMax, sampleRate / 2)
  const ranges = new Uint16Array(bands * 2)
  for (let i = 0; i < bands; i++) {
    const lo = fMin * Math.pow(top / fMin, i / bands)
    const hi = fMin * Math.pow(top / fMin, (i + 1) / bands)
    const start = Math.min(last - 1, Math.floor(lo / binHz))
    ranges[i * 2] = start
    ranges[i * 2 + 1] = Math.min(last, Math.max(start + 1, Math.ceil(hi / binHz)))
  }
  return ranges
}

/** Fills `out` with each band's peak (0..1) from byte frequency data; returns the mean as the level. */
export function fillBins(freq: Uint8Array, ranges: Uint16Array, out: Float32Array): number {
  let sum = 0
  for (let i = 0; i < out.length; i++) {
    let peak = 0
    for (let b = ranges[i * 2]; b < ranges[i * 2 + 1]; b++) if (freq[b] > peak) peak = freq[b]
    out[i] = peak / 255
    sum += out[i]
  }
  return out.length ? sum / out.length : 0
}
