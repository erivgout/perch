import { describe, expect, it } from 'vitest'
import type { PropertyDef } from '@shared/types'
import { parseMateManifest, parseWallpaperManifest, resolvePropertyValues } from './manifest'

const base = { name: 'Aurora', type: 'shader', entry: 'aurora.glsl' }
const withProps = (properties: unknown): unknown => ({ ...base, properties })

describe('parseWallpaperManifest', () => {
  it('accepts the documented example and keeps only known fields', () => {
    const json = {
      name: 'Aurora',
      author: 'You',
      description: 'Slow northern lights.',
      version: '1.0',
      type: 'shader',
      entry: 'aurora.glsl',
      preview: 'img/preview.png',
      audio: false,
      extra: 'dropped',
      properties: {
        speed: { type: 'slider', label: 'Speed', default: 1, min: 0, max: 3, step: 0.05 },
        tint: { type: 'color', label: 'Tint', default: '#44ffaa' },
        stars: { type: 'bool', label: 'Stars', default: true },
        mode: {
          type: 'select',
          label: 'Mode',
          default: 'calm',
          options: [
            { value: 'calm', label: 'Calm', junk: 1 },
            { value: 'storm', label: 'Storm' }
          ]
        },
        caption: { type: 'text', label: 'Caption', default: '' }
      }
    }
    const m = parseWallpaperManifest(json)
    expect(m).not.toHaveProperty('extra')
    expect(m.preview).toBe('img/preview.png')
    expect(m.properties?.mode).toEqual({
      type: 'select',
      label: 'Mode',
      default: 'calm',
      options: [
        { value: 'calm', label: 'Calm' },
        { value: 'storm', label: 'Storm' }
      ]
    })
    expect(m.properties?.speed).toEqual({ type: 'slider', label: 'Speed', default: 1, min: 0, max: 3, step: 0.05 })
  })

  it('accepts a minimal manifest for every type', () => {
    for (const type of ['web', 'video', 'image', 'shader']) {
      expect(parseWallpaperManifest({ name: 'x', type, entry: 'a/b.c' })).toEqual({ name: 'x', type, entry: 'a/b.c' })
    }
  })

  it.each([
    ['non-object', null, /JSON object/],
    ['array', [], /JSON object/],
    ['missing name', { type: 'web', entry: 'i.html' }, /"name"/],
    ['blank name', { ...base, name: '  ' }, /"name"/],
    ['bad type', { ...base, type: 'gif' }, /"type"/],
    ['missing entry', { name: 'x', type: 'web' }, /"entry"/],
    ['author not string', { ...base, author: 3 }, /"author"/],
    ['audio not bool', { ...base, audio: 'yes' }, /"audio"/],
    ['properties not object', { ...base, properties: [] }, /"properties"/]
  ])('rejects %s', (_, json, message) => {
    expect(() => parseWallpaperManifest(json)).toThrow(message)
  })

  it.each([
    '/etc/passwd',
    'C:/Windows/win.ini',
    'C:evil.html',
    '..\\..\\x.html',
    'a\\b.html',
    '../x.html',
    'a/../../x.html',
    'a/./b.html',
    'a//b.html',
    'dir/',
    '.',
    'file.html:stream',
    'a\0b'
  ])('rejects unsafe entry/preview path %j', (path) => {
    expect(() => parseWallpaperManifest({ ...base, entry: path })).toThrow(/relative path/)
    expect(() => parseWallpaperManifest({ ...base, preview: path })).toThrow(/relative path/)
  })

  it.each(['1bad', 'has-dash', 'sp ace', '', 'ü'])('rejects property key %j', (key) => {
    expect(() => parseWallpaperManifest(withProps({ [key]: { type: 'bool', label: 'B', default: true } }))).toThrow(
      /property key/
    )
  })

  it('treats a "__proto__" key as data, not as a prototype', () => {
    const json = JSON.parse('{"name":"x","type":"web","entry":"i.html","properties":{"__proto__":{"type":"bool","label":"P","default":true}}}')
    const m = parseWallpaperManifest(json)
    expect(Object.getPrototypeOf(m.properties)).toBe(Object.prototype)
    expect(Object.keys(m.properties!)).toEqual(['__proto__'])
  })

  it.each([
    ['unknown type', { type: 'range', label: 'L', default: 1 }, /unknown type/],
    ['missing label', { type: 'bool', default: true }, /"label"/],
    ['colour not #rrggbb', { type: 'color', label: 'C', default: '#fff' }, /#rrggbb/],
    ['colour named', { type: 'color', label: 'C', default: 'red' }, /#rrggbb/],
    ['slider min == max', { type: 'slider', label: 'S', default: 1, min: 1, max: 1 }, /min must be less/],
    ['slider min > max', { type: 'slider', label: 'S', default: 1, min: 2, max: 1 }, /min must be less/],
    ['slider default above max', { type: 'slider', label: 'S', default: 4, min: 0, max: 3 }, /0\.\.3/],
    ['slider default not number', { type: 'slider', label: 'S', default: '1', min: 0, max: 3 }, /default/],
    ['slider NaN-ish min', { type: 'slider', label: 'S', default: 1, min: null, max: 3 }, /min and max/],
    ['slider step zero', { type: 'slider', label: 'S', default: 1, min: 0, max: 3, step: 0 }, /step/],
    ['bool default string', { type: 'bool', label: 'B', default: 'true' }, /true or false/],
    ['select no options', { type: 'select', label: 'M', default: 'a', options: [] }, /non-empty/],
    ['select bad option', { type: 'select', label: 'M', default: 'a', options: [{ value: 1, label: 'a' }] }, /option 0/],
    [
      'select duplicate values',
      { type: 'select', label: 'M', default: 'a', options: [{ value: 'a', label: 'A' }, { value: 'a', label: 'B' }] },
      /unique/
    ],
    ['select default missing', { type: 'select', label: 'M', default: 'z', options: [{ value: 'a', label: 'A' }] }, /one of/],
    ['text default number', { type: 'text', label: 'T', default: 1 }, /string/],
    ['definition not object', 5, /must be an object/]
  ])('rejects property with %s', (_, def, message) => {
    expect(() => parseWallpaperManifest(withProps({ p: def }))).toThrow(message)
  })

  it('names the offending property in the error', () => {
    expect(() => parseWallpaperManifest(withProps({ tint: { type: 'color', label: 'T', default: 'x' } }))).toThrow(
      /property "tint"/
    )
  })
})

describe('parseMateManifest', () => {
  it('accepts procedural and vrm mates', () => {
    expect(parseMateManifest({ name: 'Pip', kind: 'procedural', renderer: 'bird', extra: 1 })).toEqual({
      name: 'Pip',
      kind: 'procedural',
      renderer: 'bird'
    })
    expect(parseMateManifest({ name: 'V', kind: 'vrm', entry: 'model.vrm', preview: 'p.png', author: 'a' })).toEqual({
      name: 'V',
      kind: 'vrm',
      entry: 'model.vrm',
      preview: 'p.png',
      author: 'a'
    })
  })

  it.each([
    ['non-object', 'x', /JSON object/],
    ['bad kind', { name: 'x', kind: 'sprite' }, /"kind"/],
    ['procedural without renderer', { name: 'x', kind: 'procedural' }, /"renderer"/],
    ['vrm without entry', { name: 'x', kind: 'vrm' }, /"entry"/],
    ['vrm entry escaping', { name: 'x', kind: 'vrm', entry: '../m.vrm' }, /relative path/],
    ['vrm entry absolute', { name: 'x', kind: 'vrm', entry: 'C:/m.vrm' }, /relative path/],
    ['bad preview', { name: 'x', kind: 'procedural', renderer: 'bird', preview: '/p.png' }, /relative path/],
    ['missing name', { kind: 'procedural', renderer: 'bird' }, /"name"/]
  ])('rejects %s', (_, json, message) => {
    expect(() => parseMateManifest(json)).toThrow(message)
  })
})

describe('resolvePropertyValues', () => {
  const props: Record<string, PropertyDef> = {
    speed: { type: 'slider', label: 'S', default: 1, min: 0, max: 3 },
    tint: { type: 'color', label: 'T', default: '#000000' },
    stars: { type: 'bool', label: 'B', default: true },
    mode: { type: 'select', label: 'M', default: 'calm', options: [{ value: 'calm', label: 'C' }, { value: 'storm', label: 'S' }] },
    caption: { type: 'text', label: 'C', default: 'hi' }
  }
  const defaults = { speed: 1, tint: '#000000', stars: true, mode: 'calm', caption: 'hi' }

  it('returns defaults without overrides', () => {
    expect(resolvePropertyValues(props, undefined)).toEqual(defaults)
    expect(resolvePropertyValues(undefined, { a: 1 })).toEqual({})
  })

  it('applies valid overrides', () => {
    expect(resolvePropertyValues(props, { speed: 2.5, tint: '#A0b0C0', stars: false, mode: 'storm', caption: '' })).toEqual({
      speed: 2.5,
      tint: '#A0b0C0',
      stars: false,
      mode: 'storm',
      caption: ''
    })
  })

  it('clamps sliders to their range', () => {
    expect(resolvePropertyValues(props, { speed: 99 }).speed).toBe(3)
    expect(resolvePropertyValues(props, { speed: -5 }).speed).toBe(0)
  })

  it('drops invalid and unknown overrides', () => {
    expect(
      resolvePropertyValues(props, {
        speed: '2',
        tint: 'red',
        stars: 1,
        mode: 'chaos',
        caption: 5,
        unknown: 'x'
      } as never)
    ).toEqual(defaults)
    expect(resolvePropertyValues(props, { speed: Number.NaN, tint: '#12345' }).speed).toBe(1)
  })

  it('ignores inherited keys on the overrides object', () => {
    const overrides = Object.create({ speed: 2 }) as Record<string, number>
    expect(resolvePropertyValues(props, overrides).speed).toBe(1)
  })
})
