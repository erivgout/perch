import { describe, expect, it } from 'vitest'
import type { PropertyDef } from '@shared/types'
import { parseColor, propertyUniforms, wrapShader } from './shader-source'

describe('wrapShader', () => {
  const body = 'void mainImage(out vec4 c, in vec2 f) { c = vec4(1.0); }'
  const src = wrapShader(body)

  it('starts with the version directive and declares precision, built-ins and the output', () => {
    expect(src.startsWith('#version 300 es\n')).toBe(true)
    for (const decl of [
      'precision highp float;',
      'uniform vec3 iResolution;',
      'uniform float iTime;',
      'uniform float iTimeDelta;',
      'uniform int iFrame;',
      'uniform vec4 iMouse;',
      'uniform vec4 iDate;',
      'uniform float iAudio[64];',
      'uniform float iAudioLevel;',
      'out vec4 perchFragColor;'
    ]) {
      expect(src).toContain(decl)
    }
  })

  it('puts the body at line 1 and calls mainImage from main', () => {
    expect(src).toContain(`#line 1\n${body}\n`)
    expect(src.indexOf(body)).toBeLessThan(src.indexOf('void main()'))
    expect(src).toMatch(/void main\(\) \{\s*mainImage\(perchFragColor, gl_FragCoord\.xy\);\s*\}/)
  })
})

describe('parseColor', () => {
  it('parses #rrggbb and #rgb as linear 0..1 without gamma', () => {
    expect(parseColor('#ff8000')).toEqual([1, 128 / 255, 0])
    expect(parseColor('#44FFAA')).toEqual([0x44 / 255, 1, 0xaa / 255])
    expect(parseColor('#0f0')).toEqual([0, 1, 0])
  })
  it('falls back to black', () => {
    expect(parseColor('red')).toEqual([0, 0, 0])
    expect(parseColor('#12345')).toEqual([0, 0, 0])
  })
})

describe('propertyUniforms', () => {
  const defs: Record<string, PropertyDef> = {
    speed: { type: 'slider', label: 'Speed', default: 1, min: 0, max: 3 },
    tint: { type: 'color', label: 'Tint', default: '#44ffaa' },
    stars: { type: 'bool', label: 'Stars', default: true },
    mode: {
      type: 'select',
      label: 'Mode',
      default: 'calm',
      options: [
        { value: 'calm', label: 'Calm' },
        { value: 'storm', label: 'Storm' }
      ]
    },
    caption: { type: 'text', label: 'Caption', default: '' }
  }

  it('maps each type per the documented table and skips text', () => {
    expect(propertyUniforms(defs, { speed: 2.5, tint: '#ff0000', stars: false, mode: 'storm', caption: 'x' })).toEqual([
      { name: 'u_speed', value: 2.5 },
      { name: 'u_tint', value: [1, 0, 0] },
      { name: 'u_stars', value: 0 },
      { name: 'u_mode', value: 1 }
    ])
  })

  it('uses manifest defaults for missing or unusable values', () => {
    expect(propertyUniforms(defs, { mode: 'nope', speed: 'abc' })).toEqual([
      { name: 'u_speed', value: 1 },
      { name: 'u_tint', value: [0x44 / 255, 1, 0xaa / 255] },
      { name: 'u_stars', value: 1 },
      { name: 'u_mode', value: 0 }
    ])
  })

  it('handles wallpapers without properties', () => {
    expect(propertyUniforms(undefined, {})).toEqual([])
  })
})
