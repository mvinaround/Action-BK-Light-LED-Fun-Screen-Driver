# Pixel Sign Studio

Desktop animation editor for the 64 × 16 B.K. Light LED Fun Screen sold by Action.
Made with Codex for the most part.

## Open the app

- **macOS:** Unzip the Apple silicon or Intel build and open Pixel Sign Studio.app. The app is ad hoc signed and has no Apple notarization. macOS may ask for Bluetooth permission on the first attempt to connect.
- **Windows x64:** Extract the entire ZIP into one folder and run Pixel Sign Studio.exe. The executable is unsigned.

Power the sign by USB, turn on Bluetooth on the computer, and close the phone app to free the sign’s Bluetooth connection. Choose **Connect sign** and select your sign in the list. If the advertising name is unfamiliar, power the sign off and back on to identify it.

Try **Scrolling text** or **Presets**, or open a local image or GIF under **Image / GIF**. Use **Play** to preview and **Send to sign** to transfer.

**Upload for standalone playback** encodes the composition as a looping GIF or a PNG. It waits for the sign’s transfer confirmation. This mode requires iPixel-compatible upload support in the sign’s firmware. If the sign fails to confirm, reconnect and select **Stream live from this app**. Live mode continuously repeats even still images and unchanged dashboard readings until stopped. The Debug console records long gaps between frames. Live streaming uses full RGB frames at about 4 FPS when the link can keep up and requires the app to stay open. The editor previews at the animation’s authored speed.

## Live dashboard

Choose **Live dashboard** to preview the computer's local 24-hour clock, orange Nixie digits, weather, fuel or a public JSON value. Rotate cycles through both clocks and configured feeds. Apply changes, connect the sign and choose **Start dashboard**. Keep the app running and computer awake. After a disconnect, reconnect and restart the stream.

Weather uses the first matching town from [Open-Meteo](https://open-meteo.com/) every 15 minutes. Verify the resolved location in the feed status. Use the [TechSane feed maker](https://techsane.co.uk/fuel/feed-maker.php) to create a cheapest-price URL for your area and fuel. Prices refresh every five minutes in pence per litre. OLD marks prices over 24 hours old. For custom data enter a public HTTPS endpoint allowing cross-origin requests and a field path such as stats.visitors. JSON refreshes every minute. Only the custom URL is excluded from saved dashboard settings. Failed feeds display NO DATA and retry after one minute.

## Device programs

Under standalone playback, optionally save PNG or GIF uploads to numbered device slots and recall them with **Play slot**. This is experimental and may overwrite existing programs. See [device storage findings and verification](DEVICE-STORAGE.md).

## Bluetooth troubleshooting

On Windows, complete the app's **Pair with your sign** dialog if it appears. The app handles pairing confirmation, matching codes, and PIN entry; use the PIN supplied with the sign rather than guessing one. Connection setup allows up to 60 seconds for pairing and service discovery, with up to three attempts after transient GATT network errors. Cancelled or timed-out pairing prompts are cleared before another attempt. macOS continues to use its system pairing prompts.

- If the sign is missing, close the phone app, disconnect the sign from any other computer, and unplug and reconnect its USB power with the picker open. On macOS, check **System Settings → Privacy & Security → Bluetooth** for Pixel Sign Studio.
- If the sign appears but connection fails, copy the exact status and save the **Debug console** log. The log shows whether discovery, opening the Bluetooth link, finding the panel service, or finding the write characteristic failed.

If an uploaded animation only updates part of the panel, try **Presets → Panel test**. Standalone playback should cycle four horizontal color bands that cover all 16 rows. Uploads use full-size frames with a shared palette. If the panel struggles with faster animations, choose **Compatibility (up to 10 fps)** under **Upload timing**. This option lengthens short delays and keeps every frame.

Use **Cancel connection** to stop setup. **Reconnect** retries the last selected sign without scanning again until you close the app. Use **Connect sign** to choose another device.

**Balanced** uses up to 120 bytes per write. Balanced and Fast pause for 120 ms between acknowledged blocks. Both revert to Compatible after a failed transfer. If notification cleanup fails after final confirmation, the app closes the link and preserves the confirmed result.

Under **Bluetooth upload speed**, choose **Fast** to send up to 244 bytes per write instead of 20. Both modes wait for the same sign acknowledgments. Compatible is the default and is recommended for unreliable Windows links. If a Fast transfer fails, the app saves **Compatible** as the upload speed for subsequent attempts. Transfer failures close the connection; reconnect and send again. Native transfer operations that stop responding for 12 seconds also close the link, rather than leaving it available for further sends. Partially accepted packets are never automatically replayed. The Debug console reports the write method and byte offset when a write fails. The progress bar shows the fraction of Bluetooth bytes written and then waits for the sign’s final confirmation. The status bar shows effective upload throughput. Sending the same animation again reuses its encoded media while it is still open.

## Layer effects

Load **Chromatic echo** to edit three staggered text layers, or **Day & night** for opposite motion. **Duplicate layer** copies the selected layer to the front. Set **Motion** to Orbit, Figure eight, Flutter or Breathe. Choose 1–8 cycles per loop and shift the start by a percentage of one cycle. Timing affects motion and 3D rotation, while media playback keeps its own speed. Screen and Add light brighten overlaps, Multiply darkens them and Difference contrasts colours. These settings travel with saved presets and apply to preview, export and sign output.

## Composition studio

Load a starting design or start from a blank canvas. Click the current background to open the searchable gallery of 56 choices, including ShaderToy previews and classic presets. Set a solid, two-color gradient, image, or animated background. The background stays below the layer stack. Add up to eight text, scrolling text, 3D text, image, GIF, or video layers, then change their order, position, size, opacity, and loop motion. Text layers share font, weight, slant, spacing, independent width and height scaling, and solid or gradient fill. Flat text also supports an outline. 3D text adds depth and Still, Spin, Tilt, Tumble, Rock, Flip, and Corkscrew rotations. PNG and WebP logos can retain transparency. Choose **Crisp pixels** for thresholded text and nearest-neighbor image scaling, **Smooth edges** for native smoothing, or **Supersampled** to render at 3× and downsample. All modes preview, export, and send at 64 × 16. The current composition is saved locally in the app on this computer. Open **Saved presets** to save named designs or export them as portable JSON files. Presets include the layers, embedded images, shader, speed, frame rate, and color settings. Import a preset into the local library and choose **Load preset** when ready to open it.

The background gallery includes Panel test, Sunset drive, Starfield, Equalizer, Pixel rain, Neon plasma, and the complete ShaderToy library. Export a still scene as PNG or an animated scene as GIF, or send either directly to the sign.

## ShaderToy backgrounds

In **Background**, open the gallery and choose a built-in shader. Choose **Custom shader** to paste GLSL from a ShaderToy **Image** pass, then select **Apply shader**. The app renders it locally through WebGL 2 behind the composition layers. Export and upload use the rendered 64 × 16 frames. **Shader speed** ranges from 0× (first frame) to 3× and changes only the shader clock. The composition keeps its selected loop length and frame rate. **Shader start frame** scrubs through the shader timeline and sets the first frame for preview, export, and upload. The timestamp is the shader’s starting time. Text and logo motion still starts at the beginning of the composition. A shader can jump at the loop boundary if the chosen speed ends partway through its motion cycle. No ShaderToy account or API key is needed. **Shader framing** controls the shader canvas separately from the 64 × 16 output. Auto renders built-in effects at the native 4:1 ratio and center-crops custom shaders from 16:9. Use **Native panel (4:1)** for shaders designed for a wide matrix, **Fill** to preserve proportions and crop the top and bottom, or **Stretch** to show the full 16:9 picture across all 16 rows.

The shader library adds 40 backgrounds in eight groups: Water and light, Space and sky, Neon city, Geometric loops, Nature and terrain, Particles and pixels, Retro displays, and Soft gradients. These are designed for 64 × 16 and loop at the default 1× shader speed.

Supported inputs include `iResolution`, `iTime`, `iTimeDelta`, `iFrame`, `iFrameRate`, `iDate`, and one optional image texture on `iChannel0`. `iMouse` is zero for offline rendering. Use the extra `iLoopDuration` uniform to sync an effect to the selected loop length. Buffer passes, cubemaps, sound, and video channels require adapting the original shader into a single Image pass. Paste shaders you have permission to reuse.

## Animation and video tools

- Add a **GIF** layer to decode a local animation, or add **Video clip**, select a file, choose start and end times and a sample rate, then select **Build video loop**. Each source clip can contain up to 300 sampled frames. Video import uses supported local codecs and samples silent frames. A portable preset includes the built frames. Reopen the original video to change its trim after reload.
- **Box width** and **Box height** set the layer size. Apply **Fit**, **Fill / crop**, or **Stretch**, adjust crop zoom and focus, then use **X position** and **Y position** to place the resulting box. Each media layer has independent speed and Forward, Reverse, or Ping-pong playback. The composition loops at its own duration.
- **Frame rate** offers automatic timing or a 2–50 fps target. Standalone uploads match preview timing by default and report the encoded GIF rate. GIF timing has 10 ms precision, and the panel firmware determines actual playback. Live Bluetooth streaming targets up to 4 fps.
- **Debug console** shows local, timestamped editor events, Bluetooth connection status, upload acknowledgments, and errors. Use **Save log** to export the current session log.

Both send modes target 64 × 16 panels. The packaged Windows app was checked with a physical LED_BLE sign: a 48-frame Compatible upload received final confirmation, live streaming sent frames at about 4 fps, and disconnect/reconnect succeeded. Fast uploads can intermittently fail on this Windows link. These checks do not establish long-term reliability across adapters or firmware. PIN-based pairing still requires hardware verification.

## Color rendering

Expand **Color rendering** to choose **Source colors** for unadjusted RGB output, **Rich color** for more saturation, or **LED contrast** for darker shadows and brighter highlights. Editing the saturation, brightness, or gamma slider switches to **Custom**. The app applies the same settings to the preview, exports, and both send modes before GIF palette conversion. Use Source colors to reset the adjustments. Actual colors depend on the sign’s LEDs.

## Build from source

Install Node.js 24 and run:

```sh
npm ci
npm test
npm run build
npm start
```

To package a release, run one of these commands after building:

```sh
npx electron-packager . "Pixel Sign Studio" --platform=darwin --arch=arm64,x64 --app-bundle-id=local.pixelsign.studio --extend-info=bluetooth-info.plist --asar --out=release
npx electron-packager . "Pixel Sign Studio" --platform=win32 --arch=x64 --asar --out=release
```

For macOS, sign the resulting app bundle after packaging. The distributed builds use an ad hoc signature.

## Protocol references

- [B.K. Light 64 × 16 reverse-engineered toolkit](https://github.com/mvinaround/Dutch-LED-thing-from-action) documents the full-frame Bluetooth command.
- [led-send](https://github.com/o-valo/led-send) uses [pypixelcolor](https://github.com/lucagoc/pypixelcolor), the reference for the PNG/GIF upload framing and acknowledgements.
