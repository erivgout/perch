import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative } from 'node:path'
import { MATE_SCHEME, WALLPAPER_SCHEME } from '@shared/defaults'
import type { MateInfo, MateManifest, WallpaperInfo, WallpaperManifest, WallpaperType } from '@shared/types'
import type { Library, LibraryOptions } from '../contracts'
import { parseMateManifest, parseWallpaperManifest, resolvePropertyValues } from './manifest'
import { idFromHost, itemHost, itemUrl, resolveInside, SLUG_PATTERN, slugify } from './paths'

/** Virtual path on every wallpaper origin that serves `<userDir>/previews/<id>.png`. */
export const CAPTURED_PREVIEW_PATH = '/__perch/preview.png'

const VIDEO_EXTS = ['.mp4', '.webm', '.mkv', '.mov', '.m4v']
const IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.bmp']

type Source = 'builtin' | 'user'

interface Entry<T> {
  info: T
  root: string
}

/** What the protocol handlers need beyond the `Library` contract. */
export interface LibraryInternals extends LibraryOptions {
  /** The item id a URL host stands for, or null if the host is not genuine. */
  idFromHost(scheme: string, host: string): string | null
}

const internals = new WeakMap<Library, LibraryInternals>()

export function libraryInternals(library: Library): LibraryInternals {
  const found = internals.get(library)
  if (!found) throw new Error('Library was not created by createLibrary()')
  return found
}

/** Per-install, so a wallpaper keeps the same origin (and its own storage) across launches. */
function loadHostSecret(userDir: string): Buffer {
  const file = join(userDir, 'host-secret')
  try {
    const secret = readFileSync(file)
    if (secret.length === 32) return secret
  } catch {
    // First run: created below.
  }
  const secret = randomBytes(32)
  mkdirSync(userDir, { recursive: true })
  writeFileSync(file, secret)
  return secret
}

async function readJson(file: string): Promise<unknown> {
  const text = await readFile(file, 'utf8')
  try {
    return JSON.parse(text)
  } catch (err) {
    throw new Error(`${basename(file)} is not valid JSON: ${(err as Error).message}`)
  }
}

async function requireFile(root: string, relPath: string, what: string): Promise<void> {
  if (!(await resolveInside(root, relPath.split('/')))) throw new Error(`${what} "${relPath}" not found in ${root}`)
}

async function hasFile(root: string, relPath: string): Promise<boolean> {
  return (await resolveInside(root, relPath.split('/'))) !== null
}

async function listSlugDirs(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    return entries.filter((e) => e.isDirectory() && SLUG_PATTERN.test(e.name)).map((e) => e.name)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw err
  }
}

/** Recursive copy that skips symlinks/junctions and anything else that is not a plain file or dir. */
async function copyTree(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true })
  for (const e of await readdir(from, { withFileTypes: true })) {
    if (e.isDirectory()) await copyTree(join(from, e.name), join(to, e.name))
    else if (e.isFile()) await copyFile(join(from, e.name), join(to, e.name))
  }
}

export function createLibrary({ resourcesDir, userDir }: LibraryOptions): Library {
  const userWallpapers = join(userDir, 'wallpapers')
  const userMates = join(userDir, 'mates')
  const previewsDir = join(userDir, 'previews')
  const capturedPreviewFile = (id: string): string => join(previewsDir, `${id}.png`)
  const secret = loadHostSecret(userDir)
  const wallpaperHost = (id: string): string => itemHost(secret, WALLPAPER_SCHEME, id)
  const mateHost = (id: string): string => itemHost(secret, MATE_SCHEME, id)

  let wallpapers = new Map<string, Entry<WallpaperInfo>>()
  let mates = new Map<string, Entry<MateInfo>>()
  const listeners = new Set<() => void>()
  let refreshing: Promise<void> = Promise.resolve()

  const emit = (): void => {
    for (const cb of listeners) cb()
  }

  async function wallpaperPreviewUrl(id: string, root: string, m: WallpaperManifest): Promise<string | null> {
    if (m.preview && (await hasFile(root, m.preview))) return itemUrl(WALLPAPER_SCHEME, wallpaperHost(id), m.preview)
    if (m.type === 'image') return itemUrl(WALLPAPER_SCHEME, wallpaperHost(id), m.entry)
    try {
      const { mtimeMs } = await stat(capturedPreviewFile(id))
      return `${WALLPAPER_SCHEME}://${wallpaperHost(id)}${CAPTURED_PREVIEW_PATH}?v=${Math.floor(mtimeMs)}`
    } catch {
      return null
    }
  }

  async function loadWallpaper(source: Source, slug: string, root: string): Promise<WallpaperInfo> {
    const manifest = parseWallpaperManifest(await readJson(join(root, 'wallpaper.json')))
    await requireFile(root, manifest.entry, 'entry')
    const id = `${source}-${slug}`
    return {
      id,
      source,
      manifest,
      entryUrl: itemUrl(WALLPAPER_SCHEME, wallpaperHost(id), manifest.entry),
      previewUrl: await wallpaperPreviewUrl(id, root, manifest)
    }
  }

  async function loadMate(source: Source, slug: string, root: string): Promise<MateInfo> {
    const manifest = parseMateManifest(await readJson(join(root, 'mate.json')))
    if (manifest.entry) await requireFile(root, manifest.entry, 'entry')
    const id = `${source}-${slug}`
    return {
      id,
      source,
      manifest,
      entryUrl: manifest.entry ? itemUrl(MATE_SCHEME, mateHost(id), manifest.entry) : null,
      previewUrl: manifest.preview && (await hasFile(root, manifest.preview)) ? itemUrl(MATE_SCHEME, mateHost(id), manifest.preview) : null
    }
  }

  async function scan<T extends { manifest: { name: string } }>(
    kind: 'wallpapers' | 'mates',
    load: (source: Source, slug: string, root: string) => Promise<T>
  ): Promise<Map<string, Entry<T>>> {
    const result = new Map<string, Entry<T>>()
    for (const [source, base] of [['builtin', join(resourcesDir, kind)], ['user', join(userDir, kind)]] as const) {
      const found: Entry<T>[] = []
      for (const slug of await listSlugDirs(base)) {
        const root = join(base, slug)
        try {
          found.push({ info: await load(source, slug, root), root })
        } catch (err) {
          console.warn(`[library] skipping ${root}: ${(err as Error).message}`)
        }
      }
      found.sort((a, b) => a.info.manifest.name.localeCompare(b.info.manifest.name))
      for (const entry of found) result.set(`${source}-${basename(entry.root)}`, entry)
    }
    return result
  }

  function refresh(): Promise<void> {
    // Chained so overlapping refreshes cannot apply an older scan after a newer one.
    refreshing = refreshing
      .catch(() => {})
      .then(async () => {
        await Promise.all([mkdir(userWallpapers, { recursive: true }), mkdir(userMates, { recursive: true })])
        const [w, m] = await Promise.all([scan('wallpapers', loadWallpaper), scan('mates', loadMate)])
        wallpapers = w
        mates = m
        emit()
      })
    return refreshing
  }

  /** Create and claim a fresh `<base>/<slug>` folder, suffixing the slug until it is unused. */
  async function claimFolder(base: string, name: string, fallback: string): Promise<{ slug: string; dir: string }> {
    await mkdir(base, { recursive: true })
    const stem = slugify(name, fallback)
    for (let n = 1; ; n++) {
      const slug = n === 1 ? stem : `${stem}-${n}`
      const dir = join(base, slug)
      try {
        await mkdir(dir)
        return { slug, dir }
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      }
    }
  }

  /** Fill a claimed folder, check that it loads, then rescan; removes the folder on any failure. */
  async function install<T>(dir: string, fill: () => Promise<void>, load: () => Promise<T>): Promise<T> {
    try {
      await fill()
      const info = await load()
      await refresh()
      return info
    } catch (err) {
      await rm(dir, { recursive: true, force: true })
      throw err
    }
  }

  async function importWallpaperFile(filePath: string): Promise<WallpaperInfo> {
    const ext = extname(filePath).toLowerCase()
    const type: WallpaperType | null = VIDEO_EXTS.includes(ext) ? 'video' : IMAGE_EXTS.includes(ext) ? 'image' : null
    if (!type) throw new Error(`Unsupported file type "${ext || basename(filePath)}": expected a video or image`)
    if (!(await stat(filePath)).isFile()) throw new Error(`${filePath} is not a file`)
    const name = basename(filePath, extname(filePath))
    const { slug, dir } = await claimFolder(userWallpapers, name, 'wallpaper')
    const entry = `wallpaper${ext}`
    const manifest: WallpaperManifest = { name, type, entry }
    return install(
      dir,
      async () => {
        await copyFile(filePath, join(dir, entry))
        await writeFile(join(dir, 'wallpaper.json'), JSON.stringify(manifest, null, 2))
      },
      () => loadWallpaper('user', slug, dir)
    )
  }

  async function importWallpaperFolder(dirPath: string): Promise<WallpaperInfo> {
    const src = await realpath(dirPath)
    if (!(await stat(src)).isDirectory()) throw new Error(`${dirPath} is not a folder`)
    const fromSrc = relative(src, userWallpapers)
    if (!fromSrc.startsWith('..') && !isAbsolute(fromSrc)) throw new Error('Cannot import a folder that contains the Perch library')

    let generated: WallpaperManifest | null = null
    let manifest: WallpaperManifest
    if (await hasFile(src, 'wallpaper.json')) {
      manifest = parseWallpaperManifest(await readJson(join(src, 'wallpaper.json')))
      await requireFile(src, manifest.entry, 'entry')
    } else if (await hasFile(src, 'index.html')) {
      manifest = generated = { name: basename(src), type: 'web', entry: 'index.html' }
    } else {
      throw new Error(`${dirPath} has neither a wallpaper.json nor an index.html`)
    }

    const { slug, dir } = await claimFolder(userWallpapers, manifest.name, 'wallpaper')
    return install(
      dir,
      async () => {
        await copyTree(src, dir)
        if (generated) await writeFile(join(dir, 'wallpaper.json'), JSON.stringify(generated, null, 2))
      },
      // Re-validates the copy: an entry that was a symlink in the source is not copied.
      () => loadWallpaper('user', slug, dir)
    )
  }

  async function importMate(filePath: string): Promise<MateInfo> {
    if (extname(filePath).toLowerCase() !== '.vrm') throw new Error('Only .vrm files can be imported as mates')
    if (!(await stat(filePath)).isFile()) throw new Error(`${filePath} is not a file`)
    const name = basename(filePath, extname(filePath))
    const { slug, dir } = await claimFolder(userMates, name, 'mate')
    const manifest: MateManifest = { name, kind: 'vrm', entry: 'model.vrm' }
    return install(
      dir,
      async () => {
        await copyFile(filePath, join(dir, 'model.vrm'))
        await writeFile(join(dir, 'mate.json'), JSON.stringify(manifest, null, 2))
      },
      () => loadMate('user', slug, dir)
    )
  }

  function userEntry<T extends { source: Source }>(map: Map<string, Entry<T>>, id: string, what: string): Entry<T> {
    const entry = map.get(id)
    if (!entry) throw new Error(`Unknown ${what} "${id}"`)
    if (entry.info.source !== 'user') throw new Error(`Built-in ${what} "${id}" cannot be removed`)
    return entry
  }

  const library: Library = {
    refresh,
    onChange(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },

    listWallpapers: () => [...wallpapers.values()].map((e) => e.info),
    getWallpaper: (id) => wallpapers.get(id)?.info ?? null,
    wallpaperRoot: (id) => wallpapers.get(id)?.root ?? null,
    resolveValues: (id, overrides) => resolvePropertyValues(wallpapers.get(id)?.info.manifest.properties, overrides),
    importWallpaperFile,
    importWallpaperFolder,

    async removeWallpaper(id) {
      const { root } = userEntry(wallpapers, id, 'wallpaper')
      await rm(root, { recursive: true, force: true })
      await rm(capturedPreviewFile(id), { force: true })
      await refresh()
    },

    async setCapturedPreview(id, png) {
      const entry = wallpapers.get(id)
      if (!entry) throw new Error(`Unknown wallpaper "${id}"`)
      await mkdir(previewsDir, { recursive: true })
      // Write-then-rename so a concurrent protocol read never sees a half-written file.
      const tmp = `${capturedPreviewFile(id)}.${process.pid}.tmp`
      await writeFile(tmp, png)
      await rename(tmp, capturedPreviewFile(id))
      const current = wallpapers.get(id)
      if (current) {
        current.info = { ...current.info, previewUrl: await wallpaperPreviewUrl(id, current.root, current.info.manifest) }
      }
      emit()
    },

    listMates: () => [...mates.values()].map((e) => e.info),
    getMate: (id) => mates.get(id)?.info ?? null,
    mateRoot: (id) => mates.get(id)?.root ?? null,
    importMate,

    async removeMate(id) {
      const { root } = userEntry(mates, id, 'mate')
      await rm(root, { recursive: true, force: true })
      await refresh()
    }
  }
  internals.set(library, { resourcesDir, userDir, idFromHost: (scheme, host) => idFromHost(secret, scheme, host) })
  return library
}
