import { useId, type ReactElement } from 'react'
import type { PropertyDef, PropertyValue, Settings, WallpaperInfo } from '@shared/types'
import { useLiveValue, useRun } from '../hooks'
import { resolveValue } from '../lib/wallpapers'
import { Select, Slider, Switch } from './controls'

function decimals(step: number): number {
  const s = String(step)
  return s.includes('.') ? s.length - s.indexOf('.') - 1 : 0
}

function PropertyField({
  def,
  value,
  commit
}: {
  def: PropertyDef
  value: PropertyValue
  commit: (v: PropertyValue) => void
}): ReactElement {
  const id = useId()
  // Text is sent less often: every keystroke would re-render the wallpaper for nothing.
  const [shown, set] = useLiveValue(value, commit, def.type === 'text' ? 300 : 80)

  switch (def.type) {
    case 'slider': {
      const step = def.step ?? (def.max - def.min) / 100
      return (
        <div className="prop prop-stack">
          <label className="prop-label" htmlFor={id}>
            {def.label}
          </label>
          <Slider
            id={id}
            label={def.label}
            value={Number(shown)}
            min={def.min}
            max={def.max}
            step={step}
            format={(v) => v.toFixed(Math.min(decimals(step), 3))}
            onChange={set}
          />
        </div>
      )
    }
    case 'color':
      return (
        <div className="prop">
          <label className="prop-label" htmlFor={id}>
            {def.label}
          </label>
          <span className="color">
            <span className="color-hex">{String(shown).toUpperCase()}</span>
            <span className="color-swatch" style={{ background: String(shown) }}>
              <input id={id} type="color" value={String(shown)} onChange={(e) => set(e.target.value)} />
            </span>
          </span>
        </div>
      )
    case 'bool':
      return (
        <div className="prop">
          <span className="prop-label">{def.label}</span>
          <Switch label={def.label} checked={Boolean(shown)} onChange={set} />
        </div>
      )
    case 'select':
      return (
        <div className="prop">
          <label className="prop-label" htmlFor={id}>
            {def.label}
          </label>
          <Select id={id} label={def.label} value={String(shown)} options={def.options} onChange={set} />
        </div>
      )
    case 'text':
      return (
        <div className="prop prop-stack">
          <label className="prop-label" htmlFor={id}>
            {def.label}
          </label>
          <input id={id} className="input" type="text" value={String(shown)} onChange={(e) => set(e.target.value)} />
        </div>
      )
  }
}

export function PropertyEditor({ wallpaper, settings }: { wallpaper: WallpaperInfo; settings: Settings }): ReactElement {
  const run = useRun()
  const entries = Object.entries(wallpaper.manifest.properties ?? {})
  if (entries.length === 0) return <p className="muted small">This wallpaper has no options.</p>
  return (
    <div className="props">
      {entries.map(([key, def]) => (
        <PropertyField
          key={`${wallpaper.id}:${key}`}
          def={def}
          value={resolveValue(settings, wallpaper.id, key, def)}
          commit={(v) => run(window.perch.setWallpaperProperty(wallpaper.id, key, v))}
        />
      ))}
    </div>
  )
}
