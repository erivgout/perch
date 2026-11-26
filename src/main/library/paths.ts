import { createHmac } from 'node:crypto'
import { realpath, stat } from 'node:fs/promises'
import { extname, isAbsolute, join, relative, sep } from 'node:path'

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** Lowercase ASCII slug for a display name; `fallback` if nothing usable remains. */
export function slugify(name: string, fallback: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 48)
    .replace(/^-+|-+$/g, '')
  return slug || fallback
}

/** A single path segment that cannot escape or alias its directory on Windows or POSIX. */
function isSafeSegment(segment: string): boolean {
  // ':' blocks drive letters and NTFS alternate data streams.
  return segment !== '' && segment !== '.' && segment !== '..' && !/[/\\:\0]/.test(segment)
}

/** A `/`-separated relative path that stays inside its folder. */
export function isSafeRelPath(path: string): boolean {
  return path.split('/').every(isSafeSegment)
}

/** Decoded segments of a URL pathname, or null if it is malformed or tries to escape. */
export function parseUrlPath(pathname: string): string[] | null {
  const raw = pathname.replace(/^\//, '').split('/')
  try {
    const segments = raw.map((s) => decodeURIComponent(s))
    return segments.every(isSafeSegment) ? segments : null
  } catch {
    return null
  }
}

/**
 * Real path of the regular file `root/<segments>`, or null if it does not exist, is not a file,
 * or (after resolving symlinks and junctions) lies outside `root`.
 */
export async function resolveInside(root: string, segments: string[]): Promise<string | null> {
  if (!segments.every(isSafeSegment)) return null
  try {
    const realRoot = await realpath(root)
    const target = await realpath(join(realRoot, ...segments))
    const rel = relative(realRoot, target)
    if (rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return null
    return (await stat(target)).isFile() ? target : null
  } catch {
    return null
  }
}

/**
 * Host of an item's origin: `<id>.<tag>`. Electron does not apply CORS to custom protocols, so any
 * page could read any URL it can name; the tag (keyed by a per-install secret) makes an item's
 * URLs unguessable. Perch's own pages are handed them, and a web wallpaper only learns its own.
 */
export function itemHost(secret: Buffer, scheme: string, id: string): string {
  return `${id}.${createHmac('sha256', secret).update(`${scheme}://${id}`).digest('hex').slice(0, 32)}`
}

/** The item id if `host` is the genuine host of an item of this scheme, else null. */
export function idFromHost(secret: Buffer, scheme: string, host: string): string | null {
  const id = host.split('.')[0]
  return itemHost(secret, scheme, id) === host ? id : null
}

/** `<scheme>://<host>/<path>` with each path segment percent-encoded. */
export function itemUrl(scheme: string, host: string, relPath: string): string {
  return `${scheme}://${host}/${relPath.split('/').map(encodeURIComponent).join('/')}`
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.glsl': 'text/plain; charset=utf-8',
  '.frag': 'text/plain; charset=utf-8',
  '.vert': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/opus',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.vrm': 'model/gltf-binary',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json'
}

export function contentType(file: string): string {
  return CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream'
}
