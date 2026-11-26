# Creating wallpapers for Perch

A wallpaper is a folder containing a `wallpaper.json` manifest and the files it refers to.
Import one from the control panel (**Add → Wallpaper folder**), or drop a single video or
image file on **Add → Video or image** and Perch writes the manifest for you.

```json
{
  "name": "Aurora",
  "author": "You",
  "description": "Slow northern lights.",
  "type": "shader",
  "entry": "aurora.glsl",
  "preview": "preview.png",
  "audio": false,
  "properties": {
    "speed": { "type": "slider", "label": "Speed", "default": 1, "min": 0, "max": 3, "step": 0.05 },
    "tint": { "type": "color", "label": "Tint", "default": "#44ffaa" },
    "stars": { "type": "bool", "label": "Stars", "default": true },
    "mode": {
      "type": "select",
      "label": "Mode",
      "default": "calm",
      "options": [
        { "value": "calm", "label": "Calm" },
        { "value": "storm", "label": "Storm" }
      ]
    },
    "caption": { "type": "text", "label": "Caption", "default": "" }
  }
}
```

| field         | meaning                                                                       |
| ------------- | ----------------------------------------------------------------------------- |
| `type`        | `web`, `video`, `image` or `shader`                                           |
| `entry`       | file inside the folder: an `.html`, a video, an image, or a `.glsl`           |
| `preview`     | optional thumbnail; Perch captures one automatically when it is missing       |
| `audio`       | `true` if the wallpaper reacts to system audio                                |
| `properties`  | options shown in the control panel; keys must match `[A-Za-z_][A-Za-z0-9_]*`  |

Property keys are yours to choose. A folder without `wallpaper.json` but with an `index.html`
is imported as a `web` wallpaper named after the folder.

## Web wallpapers

`entry` is an HTML page. It is shown full-screen in a sandboxed frame with its own origin
(a private `perch-wp://` address), so relative URLs to files in the folder just work, and
other wallpapers cannot read them.

Load the SDK to receive properties, the cursor and audio:

```html
<script src="/__perch/sdk.js"></script>
<script>
  perch.on('properties', (values) => {
    // Full set of values, fired once at start-up and again on every change.
    document.body.style.background = values.tint
  })
  perch.on('pointer', (p) => {
    // p.x, p.y: CSS px in the page. p.buttons: 1 = left, 2 = right, 4 = middle.
    // p.overDesktop: false when the cursor is over a window or another display.
  })
  perch.on('audio', (bins, level) => {
    // bins: Float32Array(64), low -> high frequency, each 0..1. level: overall loudness 0..1.
    // Fired about 60 times a second while audio is enabled. Needs "audio": true in the manifest.
  })
  perch.on('paused', (paused) => {
    // Stop animating while paused (a fullscreen app is in front, or the user paused Perch).
  })
</script>
```

Also available: `perch.properties` (latest values), `perch.pointer`, `perch.paused` and
`perch.fpsLimit` (0 = uncapped). The page must still work when opened without Perch
(`window.perch` undefined) if you want to develop it in a normal browser.

A page that does not load the SDK cannot be told to pause, so Perch unloads it while paused and
loads it again on resume. Load the SDK and handle `paused` to keep your state and your last
frame on screen.

The wallpaper sits behind the desktop icons, so it never gets real mouse or keyboard events;
use the `pointer` event instead.

## Shader wallpapers

`entry` is a GLSL ES 3.00 fragment shader body in the Shadertoy style. Perch supplies the
`#version`, precision and uniform declarations; you write:

```glsl
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = fragCoord / iResolution.xy;
  fragColor = vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0);
}
```

Built-in uniforms:

| uniform                  | meaning                                                        |
| ------------------------ | -------------------------------------------------------------- |
| `vec3  iResolution`      | viewport size in pixels (z = 1)                                |
| `float iTime`            | seconds since the wallpaper started (stops while paused)       |
| `float iTimeDelta`       | seconds since the previous frame                               |
| `int   iFrame`           | frame counter                                                  |
| `vec4  iMouse`           | xy = cursor in pixels (origin bottom-left), z = 1 while the left button is down on the desktop, w = 1 while the cursor is over the desktop |
| `vec4  iDate`            | year, month (0-11), day, seconds since midnight                |
| `float iAudio[64]`       | spectrum, low → high, each 0..1 (all 0 when audio is off)      |
| `float iAudioLevel`      | overall loudness 0..1                                          |

Each property becomes a uniform named `u_<key>`, which you declare yourself if you use it:

| property type | uniform                                           |
| ------------- | ------------------------------------------------- |
| `slider`      | `uniform float u_<key>;`                          |
| `bool`        | `uniform float u_<key>;` (0.0 or 1.0)             |
| `color`       | `uniform vec3 u_<key>;` (linear 0..1 RGB as typed, no gamma conversion) |
| `select`      | `uniform float u_<key>;` (index of the chosen option) |
| `text`        | not available in shaders                          |

## Video and image wallpapers

`entry` is the media file. Videos loop; the volume and fit mode come from Perch's settings.
