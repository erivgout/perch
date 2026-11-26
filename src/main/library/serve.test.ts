import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createLibrary } from './library'
import { createHandler, mateResolver, parseRange, wallpaperResolver } from './serve'

describe('parseRange', () => {
  it.each([
    [null, 100, null],
    ['bytes=0-9', 100, { start: 0, end: 9 }],
    ['bytes=90-', 100, { start: 90, end: 99 }],
    ['bytes=90-500', 100, { start: 90, end: 99 }],
    ['bytes=-10', 100, { start: 90, end: 99 }],
    ['bytes=-500', 100, { start: 0, end: 99 }],
    ['bytes=100-', 100, 'invalid'],
    ['bytes=5-2', 100, 'invalid'],
    ['bytes=-0', 100, 'invalid'],
    ['bytes=0-1,5-6', 100, null],
    ['items=0-1', 100, null],
    ['bytes=-', 100, null]
  ])('%j of %d -> %j', (header, size, expected) => {
    expect(parseRange(header, size)).toEqual(expected)
  })
})

describe('protocol handler', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'perch-serve-'))
  const resourcesDir = join(tmp, 'resources')
  const userDir = join(tmp, 'user')
  const wp = join(resourcesDir, 'wallpapers', 'site')
  const big = Buffer.alloc(256 * 1024, 0).map((_, i) => i % 251)
  const lib = createLibrary({ resourcesDir, userDir })
  let wallpaper: (r: Request) => Promise<Response>
  let mate: (r: Request) => Promise<Response>

  beforeAll(async () => {
    mkdirSync(join(wp, 'sub'), { recursive: true })
    writeFileSync(join(wp, 'wallpaper.json'), JSON.stringify({ name: 'Site', type: 'web', entry: 'index.html' }))
    writeFileSync(join(wp, 'index.html'), '<p>hi</p>')
    writeFileSync(join(wp, 'sub', 'my file.glsl'), 'void main(){}')
    writeFileSync(join(wp, 'big.mp4'), big)
    writeFileSync(join(wp, 'empty.txt'), '')
    mkdirSync(join(tmp, 'outside'))
    writeFileSync(join(tmp, 'outside', 'secret.txt'), 'secret')
    symlinkSync(join(tmp, 'outside'), join(wp, 'escape'), 'junction')
    mkdirSync(join(resourcesDir, 'mates', 'm'), { recursive: true })
    writeFileSync(join(resourcesDir, 'mates', 'm', 'mate.json'), JSON.stringify({ name: 'M', kind: 'vrm', entry: 'model.vrm' }))
    writeFileSync(join(resourcesDir, 'mates', 'm', 'model.vrm'), 'glTF')
    await lib.refresh()
    wallpaper = createHandler(wallpaperResolver(lib))
    mate = createHandler(mateResolver(lib))
    site = new URL(lib.getWallpaper('builtin-site')!.entryUrl).host
  })
  afterAll(() => rmSync(tmp, { recursive: true, force: true }))

  /** Host of builtin-site's origin; `get` puts it in place of the bare id. */
  let site: string
  const get = (url: string, init?: RequestInit): Promise<Response> =>
    wallpaper(new Request(url.replace('//builtin-site/', `//${site}/`), init))

  it('serves files with type, length and CORS headers', async () => {
    const res = await get('perch-wp://builtin-site/index.html')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8')
    expect(res.headers.get('content-length')).toBe('9')
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(res.headers.get('accept-ranges')).toBe('bytes')
    expect(await res.text()).toBe('<p>hi</p>')
  })

  it('decodes percent-encoded paths', async () => {
    const res = await get('perch-wp://builtin-site/sub/my%20file.glsl')
    expect(res.headers.get('content-type')).toBe('text/plain; charset=utf-8')
    expect(await res.text()).toBe('void main(){}')
  })

  it('answers HEAD without a body', async () => {
    const res = await get('perch-wp://builtin-site/big.mp4', { method: 'HEAD' })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-length')).toBe(String(big.length))
    expect(res.body).toBeNull()
  })

  it('rejects other methods', async () => {
    const res = await get('perch-wp://builtin-site/index.html', { method: 'POST', body: 'x' })
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('GET, HEAD')
  })

  it('serves byte ranges', async () => {
    const res = await get('perch-wp://builtin-site/big.mp4', { headers: { Range: 'bytes=1000-1999' } })
    expect(res.status).toBe(206)
    expect(res.headers.get('content-range')).toBe(`bytes 1000-1999/${big.length}`)
    expect(res.headers.get('content-length')).toBe('1000')
    expect(Buffer.from(await res.arrayBuffer())).toEqual(big.subarray(1000, 2000))

    const tail = await get('perch-wp://builtin-site/big.mp4', { headers: { Range: 'bytes=-16' } })
    expect(Buffer.from(await tail.arrayBuffer())).toEqual(big.subarray(big.length - 16))

    const bad = await get('perch-wp://builtin-site/big.mp4', { headers: { Range: `bytes=${big.length}-` } })
    expect(bad.status).toBe(416)
    expect(bad.headers.get('content-range')).toBe(`bytes */${big.length}`)
  })

  it('serves the whole file in order without a range', async () => {
    const res = await get('perch-wp://builtin-site/big.mp4')
    expect(Buffer.from(await res.arrayBuffer())).toEqual(big)
  })

  it('serves an empty file', async () => {
    const res = await get('perch-wp://builtin-site/empty.txt')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('')
  })

  it.each([
    ['encoded slash', 'perch-wp://builtin-site/..%2f..%2foutside%2fsecret.txt'],
    ['encoded backslash', 'perch-wp://builtin-site/..%5c..%5coutside%5csecret.txt'],
    ['drive letter', 'perch-wp://builtin-site/C%3A%5CWindows%5Cwin.ini'],
    ['bad escape', 'perch-wp://builtin-site/%E0%A4%A']
  ])('rejects traversal: %s', async (_, url) => {
    expect((await get(url)).status).toBe(403)
  })

  it('normalises literal dot-dot within the origin, so it cannot leave the folder', async () => {
    // The URL parser collapses ".." before the handler sees it; it can only climb to the origin root.
    expect((await get('perch-wp://builtin-site/../../../outside/secret.txt')).status).toBe(404)
    expect((await get('perch-wp://builtin-site/%2e%2e/%2E%2E/outside/secret.txt')).status).toBe(404)
  })

  it('rejects a link that escapes the folder', async () => {
    expect((await get('perch-wp://builtin-site/escape/secret.txt')).status).toBe(404)
  })

  it('404s for unknown ids, missing files and directories', async () => {
    expect((await get('perch-wp://builtin-nope/index.html')).status).toBe(404)
    expect((await get('perch-wp://builtin-site/missing.html')).status).toBe(404)
    expect((await get('perch-wp://builtin-site/sub')).status).toBe(404)
    // A wallpaper id is not served on the mate scheme and vice versa.
    expect((await mate(new Request('perch-mate://builtin-site/index.html'))).status).toBe(404)
  })

  it('serves the sdk once it exists', async () => {
    expect((await get('perch-wp://builtin-site/__perch/sdk.js')).status).toBe(404)
    mkdirSync(join(resourcesDir, 'sdk'))
    writeFileSync(join(resourcesDir, 'sdk', 'perch-sdk.js'), 'window.perch={}')
    const res = await get('perch-wp://builtin-site/__perch/sdk.js')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('text/javascript; charset=utf-8')
    expect(await res.text()).toBe('window.perch={}')
  })

  it('serves an item only at its own unguessable host', async () => {
    const mateHost = new URL(lib.getMate('builtin-m')!.entryUrl!).host
    const tagOfMate = mateHost.slice(mateHost.indexOf('.'))
    expect(site).toMatch(/^builtin-site\.[0-9a-f]{32}$/)
    expect((await wallpaper(new Request('perch-wp://builtin-site/index.html'))).status).toBe(404)
    expect((await wallpaper(new Request(`perch-wp://builtin-site${tagOfMate}/index.html`))).status).toBe(404)
    expect((await mate(new Request('perch-mate://builtin-m/model.vrm'))).status).toBe(404)
  })

  it('serves the captured preview at its virtual path', async () => {
    await lib.setCapturedPreview('builtin-site', Buffer.from('PNG!'))
    const url = lib.getWallpaper('builtin-site')!.previewUrl!
    const res = await get(url)
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(await res.text()).toBe('PNG!')
  })

  it('serves mate files as gltf-binary', async () => {
    const res = await mate(new Request(lib.getMate('builtin-m')!.entryUrl!))
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('model/gltf-binary')
    expect(await res.text()).toBe('glTF')
  })

  it('returns 500 rather than throwing when the resolver fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const broken = createHandler(async () => {
      throw new Error('boom')
    })
    expect((await broken(new Request('perch-wp://x/y'))).status).toBe(500)
    vi.restoreAllMocks()
  })
})
