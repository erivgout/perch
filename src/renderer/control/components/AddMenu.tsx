import { useEffect, useRef, useState, type KeyboardEvent, type ReactElement } from 'react'
import { IconFile, IconFolder, IconPlus } from './icons'

export function AddMenu({ onFile, onFolder }: { onFile: () => void; onFolder: () => void }): ReactElement {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const onDown = (e: PointerEvent): void => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [open])

  const close = (refocus: boolean): void => {
    setOpen(false)
    if (refocus) trigger.current?.focus()
  }

  const onKeyDown = (e: KeyboardEvent): void => {
    const items = [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') close(true)
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      items[next]?.focus()
    }
  }

  const choose = (action: () => void): void => {
    close(true)
    action()
  }

  return (
    <div className="menu-root" ref={root} onKeyDown={onKeyDown} onBlur={(e) => !root.current?.contains(e.relatedTarget) && setOpen(false)}>
      <button
        ref={trigger}
        type="button"
        className="button primary"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <IconPlus />
        Add
      </button>
      {open && (
        <div className="menu" role="menu" aria-label="Add wallpaper">
          <button type="button" role="menuitem" className="menu-item" onClick={() => choose(onFile)}>
            <IconFile />
            <span>
              Video or image
              <small>MP4, WebM, PNG, JPG, GIF…</small>
            </span>
          </button>
          <button type="button" role="menuitem" className="menu-item" onClick={() => choose(onFolder)}>
            <IconFolder />
            <span>
              Wallpaper folder
              <small>With a wallpaper.json or index.html</small>
            </span>
          </button>
        </div>
      )}
    </div>
  )
}
