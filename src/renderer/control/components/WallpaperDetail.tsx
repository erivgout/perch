import { useState, type ReactElement } from 'react'
import type { AppState, WallpaperInfo } from '@shared/types'
import { useRun } from '../hooks'
import { hasOverrides, TYPE_LABELS } from '../lib/wallpapers'
import { ConfirmDialog, Preview } from './chrome'
import { IconFolder, IconReset, IconTrash } from './icons'
import { PropertyEditor } from './PropertyEditor'

export function WallpaperDetail({
  wallpaper,
  state,
  showingOn,
  onRemoved
}: {
  wallpaper: WallpaperInfo
  state: AppState
  /** Labels of the displays showing it. */
  showingOn: string[]
  onRemoved: () => void
}): ReactElement {
  const run = useRun()
  const [confirming, setConfirming] = useState(false)
  const { manifest } = wallpaper
  const isUser = wallpaper.source === 'user'
  const status =
    showingOn.length === 0 ? null : state.displays.length > 1 ? `Showing on ${showingOn.join(', ')}` : 'Showing now'

  return (
    <aside className="detail" aria-label={`${manifest.name} details`}>
      <div className="detail-scroll">
        <div className="detail-hero">
          <Preview id={wallpaper.id} url={wallpaper.previewUrl} className="detail-glow" />
          <Preview id={wallpaper.id} url={wallpaper.previewUrl} className="detail-preview" />
        </div>
        <div className="detail-head">
          <div className="detail-meta">
            <span className="badge solid">{TYPE_LABELS[manifest.type]}</span>
            <span className="muted small">{isUser ? 'Added by you' : 'Included with Perch'}</span>
          </div>
          <h2 className="detail-title">{manifest.name}</h2>
          {manifest.author && <p className="muted small">by {manifest.author}</p>}
          {status && <p className="showing">{status}</p>}
          {manifest.description && <p className="detail-description">{manifest.description}</p>}
        </div>

        <div className="detail-section">
          <h3 className="eyebrow">Options</h3>
          <PropertyEditor wallpaper={wallpaper} settings={state.settings} />
        </div>
      </div>

      <div className="detail-actions">
        <button
          type="button"
          className="button"
          disabled={!hasOverrides(state.settings, wallpaper.id)}
          onClick={() => run(window.perch.resetWallpaperProperties(wallpaper.id))}
        >
          <IconReset /> Reset
        </button>
        <button type="button" className="button" onClick={() => run(window.perch.revealWallpaper(wallpaper.id))}>
          <IconFolder /> Show in folder
        </button>
        {isUser && (
          <button type="button" className="button icon-only danger-quiet" aria-label={`Remove ${manifest.name}`} title="Remove" onClick={() => setConfirming(true)}>
            <IconTrash />
          </button>
        )}
      </div>

      {confirming && (
        <ConfirmDialog
          title={`Remove “${manifest.name}”?`}
          body="It will be taken out of your library. Displays showing it switch to another wallpaper."
          confirmLabel="Remove"
          onConfirm={() => {
            onRemoved()
            run(window.perch.removeWallpaper(wallpaper.id))
          }}
          onClose={() => setConfirming(false)}
        />
      )}
    </aside>
  )
}
