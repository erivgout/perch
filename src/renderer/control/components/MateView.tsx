import { useState, type FormEvent, type ReactElement } from 'react'
import type { AppState, DeepPartial, MateCommand, MateInfo, MateSettings } from '@shared/types'
import { useLiveValue, useRun } from '../hooks'
import { ConfirmDialog, Preview } from './chrome'
import { Row, Select, Slider, Switch, SwitchRow } from './controls'
import { Bird, IconCursor, IconDrop, IconMoon, IconPlus, IconSend, IconSun, IconTrash } from './icons'

function MateCard({
  mate,
  selected,
  onSelect,
  onRemove
}: {
  mate: MateInfo
  selected: boolean
  onSelect: () => void
  onRemove: () => void
}): ReactElement {
  return (
    <li className={`mate-card ${selected ? 'selected' : ''}`}>
      <button type="button" className="mate-pick" aria-pressed={selected} onClick={onSelect}>
        <Preview id={mate.id} url={mate.previewUrl} className="mate-preview">
          {!mate.previewUrl && mate.manifest.kind === 'procedural' && <Bird className="mate-glyph" />}
          {!mate.previewUrl && mate.manifest.kind === 'vrm' && <span className="mate-monogram">{mate.manifest.name.slice(0, 1)}</span>}
        </Preview>
        <span className="mate-name">{mate.manifest.name}</span>
        <span className="muted small">{mate.manifest.kind === 'vrm' ? '3D model' : mate.source === 'builtin' ? 'Built in' : 'Custom'}</span>
      </button>
      {mate.source === 'user' && (
        <button type="button" className="mate-remove" aria-label={`Remove ${mate.manifest.name}`} title="Remove" onClick={onRemove}>
          <IconTrash />
        </button>
      )}
    </li>
  )
}

function Say({ disabled, onSay }: { disabled: boolean; onSay: (text: string) => void }): ReactElement {
  const [text, setText] = useState('')
  const submit = (e: FormEvent): void => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    onSay(t)
    setText('')
  }
  return (
    <form className="say" onSubmit={submit}>
      <input
        className="input"
        type="text"
        aria-label="Make your mate say something"
        placeholder="Say something…"
        maxLength={140}
        value={text}
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="button icon-only primary" aria-label="Say it" disabled={disabled || !text.trim()}>
        <IconSend />
      </button>
    </form>
  )
}

export function MateView({ state }: { state: AppState }): ReactElement {
  const run = useRun()
  const [removing, setRemoving] = useState<MateInfo | null>(null)
  const mate = state.settings.mate
  const update = (patch: DeepPartial<MateSettings>): void => run(window.perch.updateSettings({ mate: patch }))
  const command = (c: MateCommand): void => run(window.perch.mateCommand(c))
  const [scale, setScale] = useLiveValue(mate.scale, (v) => update({ scale: v }))
  const [activity, setActivity] = useLiveValue(mate.activity, (v) => update({ activity: v }))
  const current = state.mates.find((m) => m.id === mate.mateId)
  const primary = state.displays.find((d) => d.primary) ?? state.displays[0]

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="page-title">Your mate</h1>
          <p className="muted">
            {mate.enabled
              ? `${current?.manifest.name ?? 'Your mate'} is out on your desktop.`
              : `${current?.manifest.name ?? 'Your mate'} is resting. Turn it on to let it out.`}
          </p>
        </div>
        <label className="big-switch">
          <span>{mate.enabled ? 'On' : 'Off'}</span>
          <Switch label="Show the desktop mate" checked={mate.enabled} onChange={(v) => update({ enabled: v })} />
        </label>
      </div>

      <ul className="mates" aria-label="Mates">
        {state.mates.map((m) => (
          <MateCard key={m.id} mate={m} selected={m.id === mate.mateId} onSelect={() => update({ mateId: m.id })} onRemove={() => setRemoving(m)} />
        ))}
        <li>
          <button type="button" className="mate-import" onClick={() => run(window.perch.importMate().then((m) => m && update({ mateId: m.id })))}>
            <IconPlus />
            <span>Import VRM model</span>
            <span className="muted small">A .vrm avatar file</span>
          </button>
        </li>
      </ul>

      <div className={`columns ${mate.enabled ? '' : 'dimmed'}`}>
        <section className="panel" aria-labelledby="mate-behaviour">
          <h2 className="eyebrow" id="mate-behaviour">
            Behaviour
          </h2>
          <Row label="Size">
            <Slider label="Size" value={scale} min={0.5} max={2} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={setScale} />
          </Row>
          <Row label="Liveliness" hint="Calm sits a lot; lively is always on the move.">
            <Slider
              label="Liveliness"
              value={activity}
              min={0}
              max={1}
              step={0.01}
              format={(v) => (v < 0.34 ? 'Calm' : v < 0.67 ? 'Curious' : 'Lively')}
              onChange={setActivity}
            />
          </Row>
          <SwitchRow label="Roam around" hint="Wander on its own." checked={mate.roam} onChange={(v) => update({ roam: v })} />
          <SwitchRow label="Perch on windows" hint="Stand on top of open windows, not just the taskbar." checked={mate.perchOnWindows} onChange={(v) => update({ perchOnWindows: v })} />
          <SwitchRow label="Follow the cursor" hint="Turn to look at your pointer." checked={mate.followCursor} onChange={(v) => update({ followCursor: v })} />
          <SwitchRow label="Speech bubbles" hint="Say something now and then." checked={mate.speech} onChange={(v) => update({ speech: v })} />
          <SwitchRow label="Hide during fullscreen apps" hint="Games, videos and presentations." checked={mate.hideOnFullscreen} onChange={(v) => update({ hideOnFullscreen: v })} />
          {state.displays.length > 1 && (
            <Row label="Lives on">
              <Select
                label="Display the mate lives on"
                value={mate.displayKey ?? ''}
                options={[
                  { value: '', label: `Main display${primary ? ` (${primary.label})` : ''}` },
                  ...state.displays.map((d) => ({ value: d.key, label: d.label }))
                ]}
                onChange={(v) => update({ displayKey: v || null })}
              />
            </Row>
          )}
        </section>

        <section className="panel" aria-labelledby="mate-actions">
          <h2 className="eyebrow" id="mate-actions">
            Right now
          </h2>
          <div className="actions-grid">
            <button type="button" className="action" disabled={!mate.enabled} onClick={() => command({ type: 'comeHere' })}>
              <IconCursor /> Come here
            </button>
            <button type="button" className="action" disabled={!mate.enabled} onClick={() => command({ type: 'sleep' })}>
              <IconMoon /> Sleep
            </button>
            <button type="button" className="action" disabled={!mate.enabled} onClick={() => command({ type: 'wake' })}>
              <IconSun /> Wake up
            </button>
            <button type="button" className="action" disabled={!mate.enabled} onClick={() => command({ type: 'reset' })}>
              <IconDrop /> Reset position
            </button>
          </div>
          <Say disabled={!mate.enabled} onSay={(text) => command({ type: 'say', text })} />
          {!mate.enabled && <p className="muted small">Turn your mate on to use these.</p>}
        </section>
      </div>

      {removing && (
        <ConfirmDialog
          title={`Remove “${removing.manifest.name}”?`}
          body="The model is taken out of Perch. If it is your current mate, the default one takes its place."
          confirmLabel="Remove"
          onConfirm={() => run(window.perch.removeMate(removing.id))}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  )
}
