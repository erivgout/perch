import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Library } from '../contracts'
import { createLibrary } from './library'

let tmp: string
let resourcesDir: string
let userDir: string
let lib: Library

function put(file: string, content: string | object = ''): void {
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content))
}

function builtinWallpaper(slug: string, manifest: object, files: string[] = []): void {
  put(join(resourcesDir, 'wallpapers', slug, 'wallpaper.json'), manifest)
  for (const f of files) put(join(resourcesDir, 'wallpapers', slug, f), 'x')
}

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), 'perch-lib-'))
  resourcesDir = join(tmp, 'resources')
  userDir = join(tmp, 'user')
  lib = createLibrary({ resourcesDir, userDir })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(tmp, { recursive: true, force: true })
})

describe('scan', () => {
  it('works with empty/missing dirs and creates the user dirs', async () => {
    await lib.refresh()
    expect(lib.listWallpapers()).toEqual([])
    expect(lib.listMates()).toEqual([])
    expect(existsSync(join(userDir, 'wallpapers'))).toBe(true)
    expect(existsSync(join(userDir, 'mates'))).toBe(true)
  })

  it('loads built-ins with ids, urls and roots', async () => {
    builtinWallpaper('aurora', { name: 'Aurora', type: 'shader', entry: 'aurora.glsl', preview: 'p.png' }, ['aurora.glsl', 'p.png'])
    builtinWallpaper('my-site', { name: 'Site', type: 'web', entry: 'pages/my page.html' }, ['pages/my page.html'])
    put(join(resourcesDir, 'mates', 'pip', 'mate.json'), { name: 'Pip', kind: 'procedural', renderer: 'bird' })
    await lib.refresh()
    expect(lib.listWallpapers().map((w) => w.id)).toEqual(['builtin-aurora', 'builtin-my-site'])
    expect(lib.getWallpaper('builtin-aurora')).toMatchObject({
      source: 'builtin',
      entryUrl: expect.stringMatching(/^perch-wp:\/\/builtin-aurora\.[0-9a-f]{32}\/aurora\.glsl$/),
      previewUrl: expect.stringMatching(/^perch-wp:\/\/builtin-aurora\.[0-9a-f]{32}\/p\.png$/)
    })
    expect(lib.getWallpaper('builtin-my-site')?.entryUrl).toMatch(/^perch-wp:\/\/builtin-my-site\.[0-9a-f]{32}\/pages\/my%20page\.html$/)
    expect(lib.wallpaperRoot('builtin-aurora')).toBe(join(resourcesDir, 'wallpapers', 'aurora'))
    expect(lib.getMate('builtin-pip')).toEqual({
      id: 'builtin-pip',
      source: 'builtin',
      manifest: { name: 'Pip', kind: 'procedural', renderer: 'bird' },
      entryUrl: null,
      previewUrl: null
    })
    expect(lib.mateRoot('builtin-pip')).toBe(join(resourcesDir, 'mates', 'pip'))
    expect(lib.getWallpaper('nope')).toBeNull()
    expect(lib.wallpaperRoot('nope')).toBeNull()
  })

  it('skips broken items with a warning instead of throwing', async () => {
    builtinWallpaper('good', { name: 'Good', type: 'image', entry: 'a.png' }, ['a.png'])
    builtinWallpaper('missing-entry', { name: 'M', type: 'video', entry: 'v.mp4' })
    builtinWallpaper('bad-type', { name: 'B', type: 'gif', entry: 'a.png' }, ['a.png'])
    builtinWallpaper('escape', { name: 'E', type: 'web', entry: '../good/a.png' })
    builtinWallpaper('entry-is-dir', { name: 'D', type: 'web', entry: 'dir' }, ['dir/x'])
    put(join(resourcesDir, 'wallpapers', 'bad-json', 'wallpaper.json'), '{ nope')
    mkdirSync(join(resourcesDir, 'wallpapers', 'no-manifest'), { recursive: true })
    builtinWallpaper('Bad_Slug', { name: 'S', type: 'image', entry: 'a.png' }, ['a.png'])
    put(join(resourcesDir, 'wallpapers', 'loose-file.json'), {})
    put(join(resourcesDir, 'mates', 'vrm-missing', 'mate.json'), { name: 'V', kind: 'vrm', entry: 'model.vrm' })
    await lib.refresh()
    expect(lib.listWallpapers().map((w) => w.id)).toEqual(['builtin-good'])
    expect(lib.listMates()).toEqual([])
    expect(console.warn).toHaveBeenCalledTimes(7)
  })

  it('skips an entry that is a link escaping the folder', async () => {
    mkdirSync(join(tmp, 'outside'))
    writeFileSync(join(tmp, 'outside', 'x.html'), 'x')
    builtinWallpaper('linked', { name: 'L', type: 'web', entry: 'out/x.html' })
    symlinkSync(join(tmp, 'outside'), join(resourcesDir, 'wallpapers', 'linked', 'out'), 'junction')
    await lib.refresh()
    expect(lib.listWallpapers()).toEqual([])
  })

  it('lists built-ins before user items and fires onChange', async () => {
    builtinWallpaper('z', { name: 'Zed', type: 'image', entry: 'a.png' }, ['a.png'])
    put(join(userDir, 'wallpapers', 'a', 'wallpaper.json'), { name: 'Alpha', type: 'image', entry: 'a.png' })
    put(join(userDir, 'wallpapers', 'a', 'a.png'))
    const cb = vi.fn()
    const off = lib.onChange(cb)
    await lib.refresh()
    expect(lib.listWallpapers().map((w) => w.id)).toEqual(['builtin-z', 'user-a'])
    expect(cb).toHaveBeenCalledTimes(1)
    off()
    await lib.refresh()
    expect(cb).toHaveBeenCalledTimes(1)
  })
})

describe('previewUrl', () => {
  it('falls back to the image entry, then the captured preview, then null', async () => {
    builtinWallpaper('img', { name: 'I', type: 'image', entry: 'a b.png' }, ['a b.png'])
    builtinWallpaper('vid', { name: 'V', type: 'video', entry: 'v.mp4' }, ['v.mp4'])
    builtinWallpaper('own', { name: 'O', type: 'video', entry: 'v.mp4', preview: 'gone.png' }, ['v.mp4'])
    await lib.refresh()
    expect(lib.getWallpaper('builtin-img')?.previewUrl).toMatch(/^perch-wp:\/\/builtin-img\.[0-9a-f]{32}\/a%20b\.png$/)
    expect(lib.getWallpaper('builtin-vid')?.previewUrl).toBeNull()
    // A declared but missing preview is treated as absent.
    expect(lib.getWallpaper('builtin-own')?.previewUrl).toBeNull()

    const cb = vi.fn()
    lib.onChange(cb)
    await lib.setCapturedPreview('builtin-vid', Buffer.from('png'))
    expect(cb).toHaveBeenCalledTimes(1)
    expect(readFileSync(join(userDir, 'previews', 'builtin-vid.png'), 'utf8')).toBe('png')
    const url = lib.getWallpaper('builtin-vid')?.previewUrl
    expect(url).toMatch(/^perch-wp:\/\/builtin-vid\.[0-9a-f]{32}\/__perch\/preview\.png\?v=\d+$/)

    // The URL survives a rescan.
    await lib.refresh()
    expect(lib.getWallpaper('builtin-vid')?.previewUrl).toBe(url)
  })

  it('setCapturedPreview rejects unknown ids', async () => {
    await lib.refresh()
    await expect(lib.setCapturedPreview('builtin-nope', Buffer.from(''))).rejects.toThrow(/Unknown/)
  })
})

describe('resolveValues', () => {
  it('overlays valid overrides on the manifest defaults', async () => {
    builtinWallpaper(
      'p',
      {
        name: 'P',
        type: 'shader',
        entry: 's.glsl',
        properties: { speed: { type: 'slider', label: 'S', default: 1, min: 0, max: 2 }, on: { type: 'bool', label: 'O', default: true } }
      },
      ['s.glsl']
    )
    await lib.refresh()
    expect(lib.resolveValues('builtin-p', undefined)).toEqual({ speed: 1, on: true })
    expect(lib.resolveValues('builtin-p', { speed: 5, on: 'no', other: 1 })).toEqual({ speed: 2, on: true })
    expect(lib.resolveValues('builtin-nope', { speed: 5 })).toEqual({})
  })
})

describe('importWallpaperFile', () => {
  it('copies a video into a new user folder with a generated manifest', async () => {
    const src = join(tmp, 'in', 'Ocean Waves.MP4')
    put(src, 'video-bytes')
    const changed = vi.fn()
    lib.onChange(changed)
    const info = await lib.importWallpaperFile(src)
    expect(info).toEqual({
      id: 'user-ocean-waves',
      source: 'user',
      manifest: { name: 'Ocean Waves', type: 'video', entry: 'wallpaper.mp4' },
      entryUrl: expect.stringMatching(/^perch-wp:\/\/user-ocean-waves\.[0-9a-f]{32}\/wallpaper\.mp4$/),
      previewUrl: null
    })
    expect(readFileSync(join(userDir, 'wallpapers', 'ocean-waves', 'wallpaper.mp4'), 'utf8')).toBe('video-bytes')
    expect(lib.listWallpapers().map((w) => w.id)).toEqual(['user-ocean-waves'])
    expect(changed).toHaveBeenCalled()
  })

  it('uses the image itself as preview and makes slugs unique', async () => {
    const src = join(tmp, 'in', 'Sunset.jpg')
    put(src, 'img')
    const a = await lib.importWallpaperFile(src)
    const b = await lib.importWallpaperFile(src)
    const c = await lib.importWallpaperFile(src)
    expect([a.id, b.id, c.id]).toEqual(['user-sunset', 'user-sunset-2', 'user-sunset-3'])
    expect(a.manifest.type).toBe('image')
    expect(a.previewUrl).toMatch(/^perch-wp:\/\/user-sunset\.[0-9a-f]{32}\/wallpaper\.jpg$/)
  })

  it('falls back to a generic slug for names with no ascii', async () => {
    const src = join(tmp, 'in', '海.webm')
    put(src, 'v')
    const info = await lib.importWallpaperFile(src)
    expect(info.id).toBe('user-wallpaper')
    expect(info.manifest.name).toBe('海')
  })

  it.each(['doc.pdf', 'noext', 'clip.mp4.exe'])('rejects %s', async (name) => {
    const src = join(tmp, 'in', name)
    put(src, 'x')
    await expect(lib.importWallpaperFile(src)).rejects.toThrow(/Unsupported/)
  })

  it('rejects a missing file without leaving a folder behind', async () => {
    await expect(lib.importWallpaperFile(join(tmp, 'missing.mp4'))).rejects.toThrow()
    expect(existsSync(join(userDir, 'wallpapers', 'missing'))).toBe(false)
  })
})

describe('importWallpaperFolder', () => {
  it('copies a folder with a manifest, recursively, without following links', async () => {
    const src = join(tmp, 'My Folder')
    put(join(src, 'wallpaper.json'), { name: 'Cool Thing', type: 'web', entry: 'index.html' })
    put(join(src, 'index.html'), '<p>hi')
    put(join(src, 'assets', 'deep', 'a.js'), 'js')
    mkdirSync(join(tmp, 'outside'))
    writeFileSync(join(tmp, 'outside', 'secret.txt'), 'secret')
    symlinkSync(join(tmp, 'outside'), join(src, 'link'), 'junction')
    const info = await lib.importWallpaperFolder(src)
    expect(info.id).toBe('user-cool-thing')
    const dest = join(userDir, 'wallpapers', 'cool-thing')
    expect(readFileSync(join(dest, 'assets', 'deep', 'a.js'), 'utf8')).toBe('js')
    expect(existsSync(join(dest, 'link'))).toBe(false)
    expect(lib.getWallpaper('user-cool-thing')).toEqual(info)
  })

  it('generates a web manifest for a bare index.html', async () => {
    const src = join(tmp, 'Bare Page')
    put(join(src, 'index.html'), '<p>hi')
    const info = await lib.importWallpaperFolder(src)
    expect(info.manifest).toEqual({ name: 'Bare Page', type: 'web', entry: 'index.html' })
    expect(JSON.parse(readFileSync(join(userDir, 'wallpapers', 'bare-page', 'wallpaper.json'), 'utf8'))).toEqual(info.manifest)
  })

  it('rejects invalid folders before copying anything', async () => {
    const empty = join(tmp, 'empty')
    mkdirSync(empty)
    await expect(lib.importWallpaperFolder(empty)).rejects.toThrow(/neither/)

    const bad = join(tmp, 'bad')
    put(join(bad, 'wallpaper.json'), { name: 'Bad', type: 'web', entry: '../x.html' })
    await expect(lib.importWallpaperFolder(bad)).rejects.toThrow(/relative path/)

    const missing = join(tmp, 'missing')
    put(join(missing, 'wallpaper.json'), { name: 'Missing', type: 'video', entry: 'v.mp4' })
    await expect(lib.importWallpaperFolder(missing)).rejects.toThrow(/not found/)

    const notJson = join(tmp, 'notjson')
    put(join(notJson, 'wallpaper.json'), 'nope')
    put(join(notJson, 'index.html'), 'x')
    await expect(lib.importWallpaperFolder(notJson)).rejects.toThrow(/not valid JSON/)

    await expect(lib.importWallpaperFolder(join(tmp, 'nowhere'))).rejects.toThrow()
    await lib.refresh()
    expect(lib.listWallpapers()).toEqual([])
  })

  it('cleans up when the copied entry turns out to be missing', async () => {
    // The entry resolves through an internal link in the source, but links are not copied.
    const src = join(tmp, 'linky')
    put(join(src, 'wallpaper.json'), { name: 'Linky', type: 'web', entry: 'alias/index.html' })
    put(join(src, 'real', 'index.html'), 'x')
    symlinkSync(join(src, 'real'), join(src, 'alias'), 'junction')
    await expect(lib.importWallpaperFolder(src)).rejects.toThrow(/not found/)
    expect(existsSync(join(userDir, 'wallpapers', 'linky'))).toBe(false)
  })

  it('refuses to import a folder containing the library itself', async () => {
    await lib.refresh()
    put(join(tmp, 'index.html'), 'x')
    await expect(lib.importWallpaperFolder(tmp)).rejects.toThrow(/contains the Perch library/)
  })
})

describe('removeWallpaper', () => {
  it('deletes a user wallpaper and its captured preview', async () => {
    const src = join(tmp, 'in', 'clip.webm')
    put(src, 'v')
    const { id } = await lib.importWallpaperFile(src)
    await lib.setCapturedPreview(id, Buffer.from('png'))
    const cb = vi.fn()
    lib.onChange(cb)
    await lib.removeWallpaper(id)
    expect(cb).toHaveBeenCalled()
    expect(lib.getWallpaper(id)).toBeNull()
    expect(existsSync(join(userDir, 'wallpapers', 'clip'))).toBe(false)
    expect(existsSync(join(userDir, 'previews', `${id}.png`))).toBe(false)
  })

  it('rejects built-ins and unknown ids', async () => {
    builtinWallpaper('b', { name: 'B', type: 'image', entry: 'a.png' }, ['a.png'])
    await lib.refresh()
    await expect(lib.removeWallpaper('builtin-b')).rejects.toThrow(/Built-in/)
    await expect(lib.removeWallpaper('user-nope')).rejects.toThrow(/Unknown/)
    expect(existsSync(join(resourcesDir, 'wallpapers', 'b'))).toBe(true)
  })
})

describe('mates', () => {
  it('imports, lists and removes a vrm', async () => {
    const src = join(tmp, 'in', 'Alicia Solid.VRM')
    put(src, 'glb')
    const info = await lib.importMate(src)
    expect(info).toEqual({
      id: 'user-alicia-solid',
      source: 'user',
      manifest: { name: 'Alicia Solid', kind: 'vrm', entry: 'model.vrm' },
      entryUrl: expect.stringMatching(/^perch-mate:\/\/user-alicia-solid\.[0-9a-f]{32}\/model\.vrm$/),
      previewUrl: null
    })
    const dir = join(userDir, 'mates', 'alicia-solid')
    expect(readFileSync(join(dir, 'model.vrm'), 'utf8')).toBe('glb')
    expect(JSON.parse(readFileSync(join(dir, 'mate.json'), 'utf8'))).toEqual(info.manifest)
    expect(lib.listMates()).toEqual([info])
    expect(lib.mateRoot(info.id)).toBe(dir)

    await lib.removeMate(info.id)
    expect(lib.listMates()).toEqual([])
    expect(existsSync(dir)).toBe(false)
  })

  it('rejects non-vrm files and built-in removal', async () => {
    put(join(tmp, 'in', 'model.glb'), 'x')
    await expect(lib.importMate(join(tmp, 'in', 'model.glb'))).rejects.toThrow(/\.vrm/)
    put(join(resourcesDir, 'mates', 'pip', 'mate.json'), { name: 'Pip', kind: 'procedural', renderer: 'bird', preview: 'p.png' })
    put(join(resourcesDir, 'mates', 'pip', 'p.png'))
    await lib.refresh()
    expect(lib.getMate('builtin-pip')?.previewUrl).toMatch(/^perch-mate:\/\/builtin-pip\.[0-9a-f]{32}\/p\.png$/)
    await expect(lib.removeMate('builtin-pip')).rejects.toThrow(/Built-in/)
  })
})
