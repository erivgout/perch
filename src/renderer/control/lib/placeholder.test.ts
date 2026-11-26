import { describe, expect, it } from 'vitest'
import { hash, placeholderBackground } from './placeholder'

describe('placeholderBackground', () => {
  it('is deterministic per id', () => {
    expect(placeholderBackground('user-forest')).toBe(placeholderBackground('user-forest'))
    expect(hash('builtin-aurora')).toBe(hash('builtin-aurora'))
  })

  it('differs between similar ids', () => {
    const ids = ['user-a', 'user-b', 'user-c', 'builtin-a', 'user-a1', 'user-a2', 'builtin-aurora', 'user-aurora']
    const backgrounds = new Set(ids.map(placeholderBackground))
    expect(backgrounds.size).toBe(ids.length)
  })

  it('spreads base hues across the wheel', () => {
    const hues = new Set(
      Array.from({ length: 40 }, (_, i) => /hsl\((\d+)/.exec(placeholderBackground(`user-wp-${i}`))![1])
    )
    expect(hues.size).toBeGreaterThan(30)
  })

  it('produces well-formed gradients', () => {
    const bg = placeholderBackground('builtin-x')
    expect(bg.match(/gradient\(/g)).toHaveLength(3)
    expect(bg).not.toMatch(/NaN|undefined/)
  })
})
