# Pixel Sign Studio

Desktop animation editor for the 64 × 16 B.K. Light LED Fun Screen sold by Action.
Made with Codex for the most part.

## Open the app

- **macOS:** Unzip the Apple silicon or Intel build and open Pixel Sign Studio.app. The app is ad hoc signed and has no Apple notarization. macOS may ask for Bluetooth permission on the first attempt to connect.
- **Windows x64:** Extract the entire ZIP into one folder and run Pixel Sign Studio.exe. The executable is unsigned.

Power the sign by USB, turn on Bluetooth on the computer, and close the phone app to free the sign’s Bluetooth connection. Choose **Connect sign** and select your sign in the list. If the advertising name is unfamiliar, power the sign off and back on to identify it.

Try **Scrolling text** or **Presets**, or open a local image or GIF under **Image / GIF**. Use **Play** to preview and **Send to sign** to transfer.

**Upload for standalone playback** encodes the composition as a looping GIF or a PNG. It waits for the sign’s transfer confirmation. This mode requires iPixel-compatible upload support in the sign’s firmware. If the sign fails to confirm, reconnect and select **Stream live from this app**. Live streaming uses full RGB frames at about 4 FPS when the link can keep up and requires the app to stay open. The editor previews at the animation’s authored speed.

## Bluetooth troubleshooting

- If the sign is missing, close the phone app, disconnect the sign from any other computer, and unplug and reconnect its USB power with the picker open. On macOS, check **System Settings → Privacy & Security → Bluetooth** for Pixel Sign Studio.
- If the sign appears but connection fails, copy the exact status and save the **Debug console** log. The log shows whether discovery, opening the Bluetooth link, finding the panel service, or finding the write characteristic failed.

If an uploaded animation only updates part of the panel, try **Presets → Panel test**. Standalone playback should cycle four horizontal color bands that cover all 16 rows. Uploads use full-size frames with a shared palette. If the panel struggles with faster animations, choose **Compatibility (up to 10 fps)** under **Upload timing**. This option lengthens short delays and keeps every frame.

Under **Bluetooth upload speed**, choose **Fast** to send up to 244 bytes per write instead of 20. Both modes wait for the same sign acknowledgments. If Fast fails on your Bluetooth link, reconnect and choose **Compatible**. The progress bar shows the fraction of Bluetooth bytes written and then waits for the sign’s final confirmation. The status bar shows effective upload throughput. Sending the same animation again reuses its encoded media while it is still open.

## Compose in layers

Choose **Compose** and load a starting design or start from a blank canvas. Set a solid, two-color gradient, image, or animated background. The background stays below the layer stack. Add up to eight text or logo layers, then change their order, position, size, opacity, and loop motion. Text also has font, weight, independent width and height scaling (25–250%), solid or gradient fill, and outline controls. PNG and WebP logos can retain transparency. Choose **Crisp pixels** for thresholded text and nearest-neighbor image scaling, **Smooth edges** for native smoothing, or **Supersampled** to render at 3× and downsample. All modes preview, export, and send at 64 × 16. The current composition is saved locally in the app on this computer. Open **Saved presets** to save named designs or export them as portable JSON files. Presets include the layers, embedded images, shader, speed, frame rate, and color settings. Import a preset into the local library and choose **Load preset** when ready to open it.

**Presets** includes Sunset drive, Starfield, Equalizer, Pixel rain, and Neon plasma. These effects also work as backgrounds in Compose. Export a still scene as PNG or an animated scene as GIF, or send either directly to the sign.

## ShaderToy backgrounds

In **Compose → Background → Style → ShaderToy**, choose a built-in shader or paste GLSL from a ShaderToy **Image** pass, then select **Apply shader**. The app renders it locally through WebGL 2 behind the composition layers. Export and upload use the rendered 64 × 16 frames. **Shader speed** ranges from 0× (first frame) to 3× and changes only the shader clock. The composition keeps its selected loop length and frame rate. **Shader start frame** scrubs through the shader timeline and sets the first frame for preview, export, and upload. The timestamp is the shader’s starting time. Text and logo motion still starts at the beginning of the composition. A shader can jump at the loop boundary if the chosen speed ends partway through its motion cycle. No ShaderToy account or API key is needed. **Shader framing** controls the shader canvas separately from the 64 × 16 output. Auto renders built-in effects at the native 4:1 ratio and center-crops custom shaders from 16:9. Use **Native panel (4:1)** for shaders designed for a wide matrix, **Fill** to preserve proportions and crop the top and bottom, or **Stretch** to show the full 16:9 picture across all 16 rows.

The shader library adds 40 backgrounds in eight groups: Water and light, Space and sky, Neon city, Geometric loops, Nature and terrain, Particles and pixels, Retro displays, and Soft gradients. These are designed for 64 × 16 and loop at the default 1× shader speed.

Supported inputs include `iResolution`, `iTime`, `iTimeDelta`, `iFrame`, `iFrameRate`, `iDate`, and one optional image texture on `iChannel0`. `iMouse` is zero for offline rendering. Use the extra `iLoopDuration` uniform to sync an effect to the selected loop length. Buffer passes, cubemaps, sound, and video channels require adapting the original shader into a single Image pass. Paste shaders you have permission to reuse.

## Animation and video tools

- **3D text** extrudes the text and animates it with Spin, Tilt, or Tumble. Set color, depth, speed, and frame rate before previewing.
- **Frame rate** offers automatic timing or a 2–50 fps target for preview and exported/uploaded animations. Explicit rates use a fixed frame interval in preview. Standalone uploads match that timing by default and report the encoded GIF rate before sending. GIF timing has 10 ms precision, and the panel firmware determines actual playback. Live Bluetooth streaming targets up to 4 fps and reports the measured send rate.
- **Video loop** opens local video files supported by the installed Electron build. Select start and end times, Fit, Fill / crop, or Stretch, and Forward, Reverse, or Ping-pong. Choose **Build loop**, then preview, export as a silent GIF, or send. Automatic uses 12 fps for video. Each loop has a 300-frame limit. Try WebM if a video codec is unavailable.
- **Debug console** shows local, timestamped editor events, Bluetooth connection status, upload acknowledgments, and errors. Use **Save log** to export the current session log.

Both send modes target 64 × 16 panels. Actual device transfer and Windows runtime behavior require hardware verification.

## Color rendering

Expand **Color rendering** to choose **Source colors** for unadjusted RGB output, **Rich color** for more saturation, or **LED contrast** for darker shadows and brighter highlights. Editing the saturation, brightness, or gamma slider switches to **Custom**. The app applies the same settings to the preview, exports, and both send modes before GIF palette conversion. Use Source colors to reset the adjustments. Actual colors depend on the sign’s LEDs.

## Build from source

Install Node.js 24 and run:

```sh
npm ci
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
