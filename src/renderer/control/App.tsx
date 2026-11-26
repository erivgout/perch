import { useCallback, useState, type ReactElement } from 'react'
import { RunContext, useAppState, useToasts } from './hooks'
import { readableError } from './lib/wallpapers'
import { StatusBanners, TitleBar, Toasts, type Section } from './components/chrome'
import { MateView } from './components/MateView'
import { SettingsView } from './components/SettingsView'
import { WallpapersView } from './components/WallpapersView'

export function App(): ReactElement {
  const { state, error } = useAppState()
  const [section, setSection] = useState<Section>('wallpapers')
  const { toasts, notify, dismiss } = useToasts()
  const run = useCallback((task: Promise<unknown>) => void task.catch((e: unknown) => notify(readableError(e))), [notify])

  return (
    <RunContext.Provider value={run}>
      <div className="app">
        <TitleBar section={section} onSection={setSection} />
        {state && <StatusBanners runtime={state.runtime} />}
        <main className="content">
          {!state ? (
            <div className="empty loading">
              <p className={error ? 'empty-title' : 'muted'}>{error ? `Perch couldn't load: ${error}` : 'Loading…'}</p>
            </div>
          ) : section === 'wallpapers' ? (
            <WallpapersView state={state} />
          ) : section === 'mate' ? (
            <MateView state={state} />
          ) : (
            <SettingsView state={state} />
          )}
        </main>
        <Toasts toasts={toasts} onDismiss={dismiss} />
      </div>
    </RunContext.Provider>
  )
}
