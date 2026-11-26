import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { contentType, isSafeRelPath, itemUrl, parseUrlPath, resolveInside, slugify } from './paths'

describe('slugify', () => {
  it.each([
    ['My Wallpaper', 'my-wallpaper'],
    ['  --Hello__World!!  ', 'hello-world'],
    ['Crème Brûlée', 'creme-brulee'],
    ['日本語', 'x'],
    ['', 'x'],
    ['UPPER123', 'upper123'],
    ['a'.repeat(100), 'a'.repeat(48)],
    [`${'a'.repeat(47)} b`, 'a'.repeat(47)]
  ])('%j -> %j', (name, slug) => {
    expect(slugify(name, 'x')).toBe(slug)
  })
})

describe('isSafeRelPath', () => {
  it.each(['index.html', 'a/b/c.js', 'has space.mp4', '.hidden', '..foo', 'foo..'])('accepts %j', (p) => {
    expect(isSafeRelPath(p)).toBe(true)
  })
  it.each(['', '/a', 'a/', '../a', 'a/../b', './a', 'a\\b', 'C:/a', 'a:b', 'a\0'])('rejects %j', (p) => {
    expect(isSafeRelPath(p)).toBe(false)
  })
})

describe('parseUrlPath', () => {
  it('decodes segments', () => {
    expect(parseUrlPath('/a%20b/c.mp4')).toEqual(['a b', 'c.mp4'])
  })
  it.each(['/%2e%2e/x', '/a/%2E%2E/x', '/..%2fx', '/..%5cx', '/a%5c..%5c..%5cx', '/C%3a/x', '/a%00', '/%E0%A4%A', '/', '/a//b'])(
    'rejects %j',
    (p) => {
      expect(parseUrlPath(p)).toBeNull()
    }
  )
})

describe('itemUrl', () => {
  it('encodes each segment but keeps slashes', () => {
    expect(itemUrl('perch-wp', 'user-x', 'my dir/a#b.html')).toBe('perch-wp://user-x/my%20dir/a%23b.html')
  })
})

describe('contentType', () => {
  it.each([
    ['a.html', 'text/html; charset=utf-8'],
    ['a.MJS', 'text/javascript; charset=utf-8'],
    ['a.glsl', 'text/plain; charset=utf-8'],
    ['a.wasm', 'application/wasm'],
    ['a.mkv', 'video/x-matroska'],
    ['a.m4v', 'video/mp4'],
    ['a.woff2', 'font/woff2'],
    ['a.vrm', 'model/gltf-binary'],
    ['a.unknown', 'application/octet-stream']
  ])('%s -> %s', (file, type) => {
    expect(contentType(file)).toBe(type)
  })
})

describe('resolveInside', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'perch-paths-'))
  const root = join(tmp, 'root')
  const outside = join(tmp, 'outside')
  mkdirSync(join(root, 'sub'), { recursive: true })
  mkdirSync(outside)
  writeFileSync(join(root, 'index.html'), 'in')
  writeFileSync(join(root, 'sub', 'a.js'), 'in')
  writeFileSync(join(outside, 'secret.txt'), 'out')
  writeFileSync(join(tmp, 'root-sibling.txt'), 'out')
  // Junctions need no privileges on Windows; file symlinks may (developer mode).
  symlinkSync(outside, join(root, 'escape'), 'junction')
  symlinkSync(join(root, 'sub'), join(root, 'inner'), 'junction')
  let fileSymlinks = true
  try {
    symlinkSync(join(outside, 'secret.txt'), join(root, 'secret-link.txt'), 'file')
    symlinkSync(join(root, 'index.html'), join(root, 'index-link.html'), 'file')
  } catch {
    fileSymlinks = false
  }
  afterAll(() => rmSync(tmp, { recursive: true, force: true }))

  it('resolves files inside the root', async () => {
    expect(await resolveInside(root, ['index.html'])).toMatch(/index\.html$/)
    expect(await resolveInside(root, ['sub', 'a.js'])).toMatch(/a\.js$/)
  })

  it('follows links that stay inside the root', async () => {
    expect(await resolveInside(root, ['inner', 'a.js'])).toMatch(/sub[\\/]a\.js$/)
  })

  it('returns null for missing files and directories', async () => {
    expect(await resolveInside(root, ['nope.html'])).toBeNull()
    expect(await resolveInside(root, ['sub'])).toBeNull()
    expect(await resolveInside(join(tmp, 'missing-root'), ['index.html'])).toBeNull()
  })

  it.each([[['..', 'outside', 'secret.txt']], [['..', 'root-sibling.txt']], [['sub', '..', '..', 'root-sibling.txt']], [['.']], [['a\\..\\..\\x']], [[outside, 'secret.txt']]])(
    'rejects traversal segments %j',
    async (segments) => {
      expect(await resolveInside(root, segments)).toBeNull()
    }
  )

  it('rejects a junction that escapes the root', async () => {
    expect(await resolveInside(root, ['escape', 'secret.txt'])).toBeNull()
  })

  it.runIf(fileSymlinks)('rejects a file symlink that escapes, accepts one that stays inside', async () => {
    expect(await resolveInside(root, ['secret-link.txt'])).toBeNull()
    expect(await resolveInside(root, ['index-link.html'])).toMatch(/index\.html$/)
  })

  it('works when the root itself is reached through a link', async () => {
    symlinkSync(root, join(tmp, 'root-link'), 'junction')
    expect(await resolveInside(join(tmp, 'root-link'), ['index.html'])).toMatch(/index\.html$/)
    expect(await resolveInside(join(tmp, 'root-link'), ['escape', 'secret.txt'])).toBeNull()
  })
})
