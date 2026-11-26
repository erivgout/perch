import type { ReactElement } from 'react'
import type { AppState, DeepPartial, FitMode, Settings, WallpaperSettings } from '@shared/types'
import { useLiveValue, useRun } from '../hooks'
import { Row, Segmented, Select, Slider, SwitchRow } from './controls'
import { Bird } from './icons'

const FIT_OPTIONS: { value: FitMode; label: string }[] = [
  { value: 'cover', label: 'Fill' },
  { value: 'contain', label: 'Fit' },
  { value: 'stretch', label: 'Stretch' },
  { value: 'center', label: 'Center' }
]

const FPS_OPTIONS = [15, 30, 60, 120, 0].map((v) => ({ value: v, label: v === 0 ? 'Uncapped' : String(v) }))

const INTERVALS = [5, 10, 15, 30, 60, 120, 240, 720, 1440]

function intervalLabel(minutes: number): string {
  if (minutes < 60) return `Every ${minutes} minutes`
  const hours = minutes / 60
  return hours === 1 ? 'Every hour' : hours === 24 ? 'Every day' : `Every ${+hours.toFixed(1)} hours`
}

export function SettingsView({ state }: { state: AppState }): ReactElement {
  const run = useRun()
  const { general, wallpaper } = state.settings
  const update = (patch: DeepPartial<Settings>): void => run(window.perch.updateSettings(patch))
  const updateWp = (patch: DeepPartial<WallpaperSettings>): void => update({ wallpaper: patch })
  const [volume, setVolume] = useLiveValue(wallpaper.volume, (v) => updateWp({ volume: v }))
  // Keep a value that came from elsewhere (hand-edited settings) selectable.
  const intervals = INTERVALS.includes(wallpaper.rotation.intervalMinutes)
    ? INTERVALS
    : [...INTERVALS, wallpaper.rotation.intervalMinutes].sort((a, b) => a - b)

  return (
    <div className="page settings">
      <div className="page-head">
        <h1 className="page-title">Settings</h1>
      </div>

      <section className="panel" aria-labelledby="set-general">
        <h2 className="eyebrow" id="set-general">
          General
        </h2>
        <SwitchRow label="Launch when Windows starts" checked={general.launchAtStartup} onChange={(v) => update({ general: { launchAtStartup: v } })} />
        <SwitchRow
          label="Start minimized to the tray"
          hint="Open quietly without showing this window."
          checked={general.startMinimized}
          onChange={(v) => update({ general: { startMinimized: v } })}
        />
      </section>

      <section className="panel" aria-labelledby="set-playback">
        <h2 className="eyebrow" id="set-playback">
          Wallpaper playback
        </h2>
        <SwitchRow label="Live wallpapers" hint="Turn off to go back to your regular Windows wallpaper." checked={wallpaper.enabled} onChange={(v) => updateWp({ enabled: v })} />
        <Row label="Fit" hint="How videos and images fill the screen.">
          <Segmented label="Fit" value={wallpaper.fit} options={FIT_OPTIONS} onChange={(v) => updateWp({ fit: v })} />
        </Row>
        <Row label="Frame rate limit" hint="Lower saves power; uncapped follows your display.">
          <Segmented label="Frame rate limit" value={wallpaper.fpsLimit} options={FPS_OPTIONS} onChange={(v) => updateWp({ fpsLimit: v })} />
        </Row>
        <Row label="Video volume">
          <Slider
            label="Video volume"
            value={volume}
            min={0}
            max={1}
            step={0.01}
            format={(v) => (v === 0 ? 'Muted' : `${Math.round(v * 100)}%`)}
            onChange={setVolume}
          />
        </Row>
        <SwitchRow label="Audio-reactive wallpapers" hint="Let wallpapers that ask for it react to what you're playing." checked={wallpaper.audioReactive} onChange={(v) => updateWp({ audioReactive: v })} />
        <SwitchRow label="Cursor interaction" hint="Let wallpapers follow your pointer on the desktop." checked={wallpaper.interactive} onChange={(v) => updateWp({ interactive: v })} />
      </section>

      <section className="panel" aria-labelledby="set-pause">
        <h2 className="eyebrow" id="set-pause">
          Pause automatically
        </h2>
        <SwitchRow label="When an app is fullscreen" checked={wallpaper.pauseOnFullscreen} onChange={(v) => updateWp({ pauseOnFullscreen: v })} />
        <SwitchRow label="When a window is maximized" checked={wallpaper.pauseOnMaximized} onChange={(v) => updateWp({ pauseOnMaximized: v })} />
        <SwitchRow label="On battery power" checked={wallpaper.pauseOnBattery} onChange={(v) => updateWp({ pauseOnBattery: v })} />
      </section>

      <section className="panel" aria-labelledby="set-rotation">
        <h2 className="eyebrow" id="set-rotation">
          Rotation
        </h2>
        <SwitchRow
          label="Change wallpaper automatically"
          checked={wallpaper.rotation.enabled}
          onChange={(v) => updateWp({ rotation: { enabled: v } })}
        />
        <div className={wallpaper.rotation.enabled ? '' : 'dimmed'}>
          <Row label="Interval">
            <Select
              label="Rotation interval"
              value={String(wallpaper.rotation.intervalMinutes)}
              options={intervals.map((m) => ({ value: String(m), label: intervalLabel(m) }))}
              onChange={(v) => updateWp({ rotation: { intervalMinutes: Number(v) } })}
            />
          </Row>
          <Row label="Order">
            <Segmented
              label="Rotation order"
              value={wallpaper.rotation.order}
              options={[
                { value: 'sequential', label: 'In order' },
                { value: 'shuffle', label: 'Shuffle' }
              ]}
              onChange={(v) => updateWp({ rotation: { order: v } })}
            />
          </Row>
        </div>
      </section>

      <section className="panel about" aria-labelledby="set-about">
        <h2 className="eyebrow" id="set-about">
          About
        </h2>
        <div className="about-body">
          <Bird className="about-bird" />
          <div>
            <p className="about-name">Perch</p>
            <p className="muted small">Version {state.appVersion}</p>
          </div>
        </div>
      </section>
    </div>
  )
}
