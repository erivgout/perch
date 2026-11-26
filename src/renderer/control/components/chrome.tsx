import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import type { RuntimeStatus } from '@shared/types'
import type { Toast } from '../hooks'
import { placeholderBackground } from '../lib/placeholder'
import { Bird, IconAlert, IconClose, IconMinimize } from './icons'

export type Section = 'wallpapers' | 'mate' | 'settings'

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'wallpapers', label: 'Wallpapers' },
  { id: 'mate', label: 'Mate' },
  { id: 'settings', label: 'Settings' }
]

export function TitleBar({ section, onSection }: { section: Section; onSection: (s: Section) => void }): ReactElement {
  return (
    <header className="titlebar">
      <div className="brand" aria-hidden="true">
        <Bird className="brand-bird" />
        <span className="brand-word">perch</span>
      </div>
      <nav className="tabs" aria-label="Sections">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            className="tab"
            aria-current={s.id === section ? 'page' : undefined}
            onClick={() => onSection(s.id)}
          >
            {s.label}
          </button>
        ))}
      </nav>
      <div className="window-buttons">
        <button type="button" className="window-button" aria-label="Minimize" onClick={() => void window.perch.windowAction('minimize')}>
          <IconMinimize />
        </button>
        <button
          type="button"
          className="window-button close"
          aria-label="Close to tray"
          title="Close to tray: Perch keeps running"
          onClick={() => void window.perch.windowAction('close')}
        >
          <IconClose />
        </button>
      </div>
    </header>
  )
}

export function StatusBanners({ runtime }: { runtime: RuntimeStatus }): ReactElement | null {
  const [dismissed, setDismissed] = useState<string | null>(null)
  const error = runtime.lastError && runtime.lastError !== dismissed ? runtime.lastError : null
  if (runtime.desktopAttached && !error) return null
  return (
    <div className="banners">
      {!runtime.desktopAttached && (
        <div className="banner" role="alert">
          <IconAlert />
          <p>
            <strong>Wallpapers can't be shown right now.</strong> Perch couldn't get behind your desktop icons. Your
            mate still works; restarting Perch or Explorer usually fixes this.
          </p>
        </div>
      )}
      {error && (
        <div className="banner" role="alert">
          <IconAlert />
          <p>{error}</p>
          <button type="button" className="banner-dismiss" aria-label="Dismiss message" onClick={() => setDismissed(error)}>
            <IconClose />
          </button>
        </div>
      )}
    </div>
  )
}

export function Toasts({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: number) => void }): ReactElement {
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast">
          <IconAlert />
          <p>{t.message}</p>
          <button type="button" className="banner-dismiss" aria-label="Dismiss" onClick={() => onDismiss(t.id)}>
            <IconClose />
          </button>
        </div>
      ))}
    </div>
  )
}

/** The preview image, or a generated wash that is unique to the id. */
export function Preview({ id, url, className, children }: { id: string; url: string | null; className?: string; children?: ReactNode }): ReactElement {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [url])
  return (
    <div className={`preview ${className ?? ''}`} style={{ background: placeholderBackground(id) }}>
      {url && !broken && <img src={url} alt="" draggable={false} onError={() => setBroken(true)} />}
      {children}
    </div>
  )
}

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onClose
}: {
  title: string
  body: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
}): ReactElement {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onClose={onClose} onCancel={onClose}>
      <h2 id="dialog-title">{title}</h2>
      <p>{body}</p>
      <div className="dialog-actions">
        <button type="button" className="button" autoFocus onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="button danger"
          onClick={() => {
            onConfirm()
            onClose()
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
