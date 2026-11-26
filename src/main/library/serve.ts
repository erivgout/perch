import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { MATE_SCHEME, SDK_PATH, WALLPAPER_SCHEME } from '@shared/defaults'
import type { Library } from '../contracts'
import { CAPTURED_PREVIEW_PATH, libraryInternals } from './library'
import { contentType, parseUrlPath, resolveInside } from './paths'

/** Maps a URL host and decoded path segments to a real file, or null. */
export type Resolver = (host: string, segments: string[]) => Promise<string | null>

const BASE_HEADERS = { 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' }

function plain(status: number, extra: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { ...BASE_HEADERS, ...extra } })
}

/** Inclusive byte range for a single-range `Range` header; null = serve whole file; 'invalid' = 416. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null | 'invalid' {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  // Multi-range and other units are legal to ignore; the client then gets the full body.
  if (!m || (m[1] === '' && m[2] === '')) return null
  if (m[1] === '') {
    const suffix = Number(m[2])
    if (suffix === 0 || size === 0) return 'invalid'
    return { start: Math.max(0, size - suffix), end: size - 1 }
  }
  const start = Number(m[1])
  const end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  if (start >= size || end < start) return 'invalid'
  return { start, end }
}

export async function serveFile(request: Request, file: string): Promise<Response> {
  const { size } = await stat(file)
  const headers: Record<string, string> = {
    ...BASE_HEADERS,
    'Content-Type': contentType(file),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache'
  }
  const range = parseRange(request.headers.get('range'), size)
  if (range === 'invalid') return plain(416, { 'Content-Range': `bytes */${size}` })
  const { start, end } = range ?? { start: 0, end: size - 1 }
  headers['Content-Length'] = String(Math.max(0, end - start + 1))
  if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  const status = range ? 206 : 200
  if (request.method === 'HEAD' || size === 0) return new Response(null, { status, headers })
  const body = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream<Uint8Array>
  return new Response(body, { status, headers })
}

export function createHandler(resolve: Resolver): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') return plain(405, { Allow: 'GET, HEAD' })
    const url = new URL(request.url)
    const segments = parseUrlPath(url.pathname)
    if (!segments) return plain(403)
    try {
      const file = await resolve(url.hostname, segments)
      return file ? await serveFile(request, file) : plain(404)
    } catch (err) {
      console.warn(`[library] failed to serve ${request.url}: ${(err as Error).message}`)
      return plain(500)
    }
  }
}

/** Files of a wallpaper, plus the SDK and captured-preview virtual paths on its origin. */
export function wallpaperResolver(library: Library): Resolver {
  const { resourcesDir, userDir, idFromHost } = libraryInternals(library)
  return async (host, segments) => {
    const id = idFromHost(WALLPAPER_SCHEME, host)
    const root = id && library.wallpaperRoot(id)
    if (!root) return null
    const path = `/${segments.join('/')}`
    if (path === SDK_PATH) return resolveInside(join(resourcesDir, 'sdk'), ['perch-sdk.js'])
    if (path === CAPTURED_PREVIEW_PATH) return resolveInside(join(userDir, 'previews'), [`${id}.png`])
    return resolveInside(root, segments)
  }
}

export function mateResolver(library: Library): Resolver {
  const { idFromHost } = libraryInternals(library)
  return async (host, segments) => {
    const id = idFromHost(MATE_SCHEME, host)
    const root = id && library.mateRoot(id)
    return root ? resolveInside(root, segments) : null
  }
}
