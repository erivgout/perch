<img src="assets/icon.svg" width="64" height="64" alt="">

# Perch

Live wallpapers and a desktop mate for Windows 11, in one tray app.

- **Live wallpapers** render behind your desktop icons, one per display: GLSL shaders, web
  pages, videos and images. Six are built in (Aurora, Drift, Starfield, Constellation, Pulse,
  Daylight), each with options you can tweak live. Wallpapers can react to the cursor and to
  whatever audio is playing, pause when a fullscreen app is in front, and rotate on a timer.
- **A desktop mate** lives on top of your windows. Pip, the built-in bird, walks along window
  title bars and the taskbar, hops between them, rides along when you drag a window, naps, and
  can be picked up and thrown. You can import a 3D avatar in VRM format instead.
- **The control panel** (tray icon → Open Perch) manages the wallpaper library, per-display
  assignment, the mate and playback settings.

## Running

Requires Windows 11 and Node.js 22 or newer.

```sh
npm install
npm run dev        # run with hot reload
npm start          # build, then run the built app
npm run package    # unpacked app in dist/win-unpacked
npm run installer  # Windows installer in dist/
```

"Launch at startup" only takes effect in a packaged build.

Other scripts: `npm test` (unit tests), `npm run typecheck`.

## Making your own

- Wallpapers: see [docs/creating-wallpapers.md](docs/creating-wallpapers.md). Add them from
  the control panel with **Add**; a single video or image file works too.
- Mates: import any `.vrm` model from the **Mate** tab.

Imported content and settings live in `%APPDATA%\perch`.

## Layout

| path                    | what                                                              |
| ----------------------- | ----------------------------------------------------------------- |
| `src/shared`            | types and the IPC contract shared by every process                |
| `src/main/native`       | Win32 calls (koffi): desktop attach, window list, cursor          |
| `src/main/library`      | wallpapers and mates on disk, `perch-wp://` / `perch-mate://`     |
| `src/main/wallpaper`    | one window per display behind the icons, pause rules, rotation    |
| `src/main/mate`         | the transparent click-through overlay and the desktop feed        |
| `src/main/core`         | settings, tray, control-panel window and IPC                      |
| `src/renderer/wallpaper`| the page that plays a wallpaper                                   |
| `src/renderer/mate`     | mate simulation, Pip, the VRM renderer                            |
| `src/renderer/control`  | the control panel (React)                                         |
| `resources`             | built-in wallpapers, Pip, the wallpaper SDK, icons                |
