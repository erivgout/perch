import { useMemo, useState, type ReactElement } from 'react'
import type { AppState, DisplayInfo, WallpaperInfo, WallpaperType } from '@shared/types'
import { useRun } from '../hooks'
import { appliedDisplays, displayWallpaperId, filterWallpapers, pauseReasonText, TYPE_LABELS, type TypeFilter } from '../lib/wallpapers'
import { AddMenu } from './AddMenu'
import { Preview } from './chrome'
import { Segmented, Select } from './controls'
import { Bird, IconFile, IconFolder, IconNext, IconPause, IconPlay, IconSearch } from './icons'
import { WallpaperDetail } from './WallpaperDetail'

const TYPE_FILTERS: { value: TypeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  ...(Object.entries(TYPE_LABELS) as [WallpaperType, string][]).map(([value, label]) => ({ value, label }))
]

function displayNumber(displays: DisplayInfo[], key: string): number {
  return displays.findIndex((d) => d.key === key) + 1
}

function Card({
  wallpaper,
  on,
  displays,
  selected,
  onClick
}: {
  wallpaper: WallpaperInfo
  on: string[]
  displays: DisplayInfo[]
  selected: boolean
  onClick: () => void
}): ReactElement {
  const applied = on.length > 0
  const where =
    displays.length > 1 && applied ? on.map((k) => displays.find((d) => d.key === k)?.label ?? k).join(', ') : ''
  return (
    <li>
      <button
        type="button"
        className={`card ${selected ? 'selected' : ''} ${applied ? 'applied' : ''}`}
        onClick={onClick}
        aria-label={`${wallpaper.manifest.name}, ${TYPE_LABELS[wallpaper.manifest.type]}${applied ? `, showing${where ? ` on ${where}` : ''}` : ''}`}
      >
        <Preview id={wallpaper.id} url={wallpaper.previewUrl} className="card-preview">
          <span className="badge">{TYPE_LABELS[wallpaper.manifest.type]}</span>
          {applied && displays.length > 1 && (
            <span className="on-displays">{on.map((k) => displayNumber(displays, k)).join(' · ')}</span>
          )}
        </Preview>
        {applied && <Bird className="perched" />}
        <span className="card-name">{wallpaper.manifest.name}</span>
      </button>
    </li>
  )
}

export function WallpapersView({ state }: { state: AppState }): ReactElement {
  const run = useRun()
  const [query, setQuery] = useState('')
  const [type, setType] = useState<TypeFilter>('all')
  const [target, setTarget] = useState<string>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const { displays, runtime, wallpapers } = state
  const multi = displays.length > 1
  // A display that went away leaves the target pointing nowhere: fall back to all.
  const effectiveTarget = target !== 'all' && displays.some((d) => d.key === target) ? target : 'all'
  const applied = useMemo(() => appliedDisplays(state), [state])
  const visible = useMemo(() => filterWallpapers(wallpapers, query, type), [wallpapers, query, type])
  const filtering = query.trim() !== '' || type !== 'all'

  const targetDisplay = effectiveTarget === 'all' ? (displays.find((d) => d.primary) ?? displays[0]) : displays.find((d) => d.key === effectiveTarget)
  const fallbackId = targetDisplay ? displayWallpaperId(state, targetDisplay.key) : null
  const selected =
    wallpapers.find((w) => w.id === selectedId) ?? wallpapers.find((w) => w.id === fallbackId) ?? wallpapers[0] ?? null

  const apply = (w: WallpaperInfo): void => {
    setSelectedId(w.id)
    run(window.perch.setWallpaper(effectiveTarget, w.id))
  }

  const importWith = (pick: () => Promise<WallpaperInfo | null>): void => {
    run(
      pick().then((item) => {
        if (item) {
          setQuery('')
          setType('all')
          setSelectedId(item.id)
        }
      })
    )
  }

  const pausedDisplays = displays.filter((d) => runtime.displays[d.key]?.paused)
  const userWallpapers = visible.filter((w) => w.source === 'user')
  const builtins = visible.filter((w) => w.source === 'builtin')

  const grid = (list: WallpaperInfo[]): ReactElement => (
    <ul className="grid">
      {list.map((w) => (
        <Card
          key={w.id}
          wallpaper={w}
          on={applied.get(w.id) ?? []}
          displays={displays}
          selected={w.id === selected?.id}
          onClick={() => apply(w)}
        />
      ))}
    </ul>
  )

  return (
    <div className="wallpapers">
      <section className="library" aria-label="Wallpaper library">
        <div className="toolbar">
          <label className="search">
            <IconSearch />
            <input
              type="search"
              placeholder="Search wallpapers"
              aria-label="Search wallpapers by name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="toolbar-end">
            <button
              type="button"
              className="button icon-only"
              aria-label={runtime.userPaused ? 'Resume wallpapers' : 'Pause wallpapers'}
              title={runtime.userPaused ? 'Resume' : 'Pause'}
              aria-pressed={runtime.userPaused}
              onClick={() => run(window.perch.setPaused(!runtime.userPaused))}
            >
              {runtime.userPaused ? <IconPlay /> : <IconPause />}
            </button>
            <button type="button" className="button icon-only" aria-label="Next wallpaper" title="Next wallpaper" onClick={() => run(window.perch.nextWallpaper())}>
              <IconNext />
            </button>
            <AddMenu onFile={() => importWith(() => window.perch.importWallpaperFile())} onFolder={() => importWith(() => window.perch.importWallpaperFolder())} />
          </div>
        </div>

        <div className="subbar">
          <Segmented label="Filter by type" value={type} options={TYPE_FILTERS} onChange={setType} />
          {multi && (
            <label className="target">
              <span>Apply to</span>
              <Select
                label="Apply to display"
                value={effectiveTarget}
                options={[{ value: 'all', label: 'All displays' }, ...displays.map((d) => ({ value: d.key, label: d.label }))]}
                onChange={setTarget}
              />
            </label>
          )}
        </div>

        {pausedDisplays.length > 0 && (
          <ul className="pause-status" aria-label="Paused displays">
            {pausedDisplays.map((d) => (
              <li key={d.key}>
                <span className="dot" aria-hidden="true" />
                {multi && <strong>{d.label}:</strong>}
                {pauseReasonText(runtime.displays[d.key]?.pauseReason ?? null)}
              </li>
            ))}
          </ul>
        )}

        <div className="library-scroll">
          {visible.length === 0 ? (
            <div className="empty">
              <p className="empty-title">Nothing matches{query.trim() ? ` “${query.trim()}”` : ''}</p>
              <p className="muted">Try another name, or show every type.</p>
              <button
                type="button"
                className="button"
                onClick={() => {
                  setQuery('')
                  setType('all')
                }}
              >
                Clear search
              </button>
            </div>
          ) : (
            <>
              {(userWallpapers.length > 0 || !filtering) && (
                <div className="group">
                  <h2 className="eyebrow">
                    Yours <span className="count">{userWallpapers.length}</span>
                  </h2>
                  {userWallpapers.length > 0 ? (
                    grid(userWallpapers)
                  ) : (
                    <div className="drop-hint">
                      <p>
                        <strong>Bring your own.</strong> Any video or image works, or a folder made with the wallpaper
                        format.
                      </p>
                      <div className="drop-hint-actions">
                        <button type="button" className="button" onClick={() => importWith(() => window.perch.importWallpaperFile())}>
                          <IconFile /> Video or image
                        </button>
                        <button type="button" className="button" onClick={() => importWith(() => window.perch.importWallpaperFolder())}>
                          <IconFolder /> Wallpaper folder
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {builtins.length > 0 && (
                <div className="group">
                  <h2 className="eyebrow">
                    Included <span className="count">{builtins.length}</span>
                  </h2>
                  {grid(builtins)}
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {selected ? (
        <WallpaperDetail
          key={selected.id}
          wallpaper={selected}
          state={state}
          showingOn={(applied.get(selected.id) ?? []).map((k) => displays.find((d) => d.key === k)?.label ?? k)}
          onRemoved={() => setSelectedId(null)}
        />
      ) : (
        <aside className="detail detail-empty">
          <p className="muted">Pick a wallpaper to see its details.</p>
        </aside>
      )}
    </div>
  )
}
