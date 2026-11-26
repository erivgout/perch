import { join } from 'node:path'
import { Menu, Tray, nativeImage } from 'electron'
import { resourcesDir } from './paths'

export interface TrayView {
  /** Wallpapers are running and can be paused / advanced. */
  wallpapersAvailable: boolean
  paused: boolean
  mateAvailable: boolean
  mateEnabled: boolean
}

export interface TrayActions {
  openControlPanel(): void
  setPaused(paused: boolean): void
  nextWallpaper(): void
  setMateEnabled(enabled: boolean): void
  quit(): void
}

export interface AppTray {
  update(view: TrayView): void
  destroy(): void
}

export function createTray(actions: TrayActions): AppTray {
  const tray = new Tray(nativeImage.createFromPath(join(resourcesDir(), 'icons', 'tray.png')))
  tray.setToolTip('Perch')
  tray.on('click', () => actions.openControlPanel())

  let last = ''
  return {
    update(view) {
      const key = JSON.stringify(view)
      if (key === last) return
      last = key
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: 'Open Perch', click: () => actions.openControlPanel() },
          { type: 'separator' },
          {
            label: view.paused ? 'Resume wallpapers' : 'Pause wallpapers',
            enabled: view.wallpapersAvailable,
            click: () => actions.setPaused(!view.paused)
          },
          { label: 'Next wallpaper', enabled: view.wallpapersAvailable, click: () => actions.nextWallpaper() },
          {
            label: 'Mate',
            type: 'checkbox',
            checked: view.mateEnabled,
            enabled: view.mateAvailable,
            click: (item) => actions.setMateEnabled(item.checked)
          },
          { type: 'separator' },
          { label: 'Quit Perch', click: () => actions.quit() }
        ])
      )
    },
    destroy: () => tray.destroy()
  }
}
