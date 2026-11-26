import { describe, expect, it } from 'vitest'
import { fillBins, logBinRanges } from './audio-bins'

describe('logBinRanges', () => {
  const ranges = logBinRanges(64, 48000, 4096)
  const binHz = 48000 / 4096

  it('gives every band at least one FFT bin, inside the spectrum, in ascending order', () => {
    for (let i = 0; i < 64; i++) {
      const [start, end] = [ranges[i * 2], ranges[i * 2 + 1]]
      expect(end).toBeGreaterThan(start)
      expect(end).toBeLessThanOrEqual(2048)
      if (i > 0) expect(start).toBeGreaterThanOrEqual(ranges[(i - 1) * 2])
    }
  })

  it('spans 40 Hz to 16 kHz with log spacing', () => {
    expect(ranges[0]).toBe(Math.floor(40 / binHz))
    expect(ranges[127]).toBe(Math.ceil(16000 / binHz))
    // The top band is far wider than the bottom one.
    expect(ranges[127] - ranges[126]).toBeGreaterThan(20 * (ranges[1] - ranges[0]))
  })

  it('caps at Nyquist for low sample rates', () => {
    const r = logBinRanges(64, 16000, 1024)
    expect(r[127]).toBeLessThanOrEqual(512)
  })
})

describe('fillBins', () => {
  it('takes the peak of each band scaled to 0..1 and returns the mean as the level', () => {
    const ranges = new Uint16Array([0, 2, 2, 4])
    const out = new Float32Array(2)
    const level = fillBins(new Uint8Array([10, 255, 0, 51]), ranges, out)
    expect(Array.from(out)).toEqual([1, Math.fround(51 / 255)])
    expect(level).toBeCloseTo((1 + 51 / 255) / 2)
  })

  it('reports silence as zeros', () => {
    const out = new Float32Array(64).fill(0.5)
    expect(fillBins(new Uint8Array(2048), logBinRanges(64, 48000, 4096), out)).toBe(0)
    expect(out.every((v) => v === 0)).toBe(true)
  })
})
