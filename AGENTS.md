# Working on Pixel Sign Studio

Pixel Sign Studio is an Electron desktop app for the 64 × 16 B.K. Light LED Fun Screen. It runs on macOS and Windows. Media stays local to the app until the user sends it to the selected sign over Bluetooth.

## Build and run

- Use Node.js 24 and run `npm ci`, `npm run build`, then `npm start`.
- Use `npm run preview` to check the built editor in a browser. Use Electron for native Bluetooth picker and packaged-app checks.
- Keep generated `dist/`, local dependencies, release binaries, and test media out of Git.

## Code map

- `studio.js` wires the editor, playback, and send actions. `index.html` and `style.css` define the UI.
- `scene-editor.js` handles local composition state and layer controls. `scene-render.js` renders backgrounds, text, logos and media layers into the common preview and send pipeline. `shader-background.js` compiles the single ShaderToy Image pass to WebGL 2 and provides frames to the composition renderer.
- `media.js`, `text3d.js`, `timeline.js`, and `video.js` handle 64 × 16 rendering, 3D text, frame timing, and video sampling. `background-gallery.js` builds the preview picker. `layer-media.js` prepares and crops GIF and video layers.
- `bluetooth.js` handles panel discovery and writes, including acknowledgments for uploads. `main.cjs` and `preload.cjs` bridge the Electron Bluetooth picker.
- `debug.js` keeps a bounded local log and exports it on request. Avoid recording media contents or hardware identifiers in diagnostics.

## Verification

- After UI changes, build and check scrolling text, 3D motion, a changed frame rate, GIF import/export, and trimmed video loops when relevant.
- Report browser/editor checks separately from packaged-app and physical-panel checks. On real hardware, check both standalone upload and live streaming, including disconnect and retry.
- Keep Bluetooth writes serialized. Wait for the upload acknowledgments before reporting success. Preserve the documented 64 × 16 RGB layout and the live-stream pacing unless measurements with supported hardware justify a change.
- Update the README when changing supported formats, packaging steps, playback limits, or Bluetooth behavior.
