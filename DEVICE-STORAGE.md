# Device storage in Pixel Sign Studio 1.9.0

## Save and recall a program

1. Connect the sign and choose **Playback and delivery → Upload for standalone playback**.
2. Choose a device slot known to be safe to replace. Enable **Save upload to a device slot**. The default unchecked setting keeps the original upload behaviour.
3. Click **Send to sign** and confirm the slot number. Wait for final upload confirmation.
4. Use **Play slot** to request that number again. This sends no image data. The checkbox only controls uploads.

The input range 1–255 is the protocol's byte range. It does not establish how many slots a particular sign has. An occupied slot may be overwritten. There is no inventory or backup function here. An empty slot may cause cycling according to the protocol reference. Dashboard frames are streamed and are never saved by these controls.

## What the supplied APK establishes

Static inspection of iPixel Color 3.8.0 (com.wifiled.ipixels), SHA-256 41191C5F7F8E0B3B5983FFDCD93F16A9357D9CB348FB74A15DFF25A67FD0162F. The app was not executed.

The Android manifest declares ChannelListActivity and separate clock, alarm and DIY animation screens. English resources include title_channel_list (Program List), channel_list_sending_title, channel_list_del_cursel and send_failed_deivce_space (insufficient device space, error 10016). Together these support device-side program management. The music playlist string is insufficient evidence for a display playlist protocol.

The manifest uses com.sagittarius.v6.StubApplication. The APK contains libbaiduprotect.so and the four visible DEX files did not expose the expected app BLE implementation in the static scan. The APK does not establish the byte values below, the supported capacity of this panel, or the live timeout.

## Independent protocol evidence

The implementation follows [pypixelcolor image framing](https://github.com/lucagoc/pypixelcolor/blob/6c4d4c86cc6fdcd076eac5463cc4804d2d7ffb6f/src/pypixelcolor/commands/send_image.py#L303-L332) and [slot selection](https://github.com/lucagoc/pypixelcolor/blob/6c4d4c86cc6fdcd076eac5463cc4804d2d7ffb6f/src/pypixelcolor/commands/show_slot.py).

| Zero-based offset | PNG / GIF upload window |
| --- | --- |
| 0–1 | Total packet length, little endian |
| 2–3 | 02 00 for PNG or 03 00 for GIF |
| 4 | 00 first, 02 continuation |
| 5–8 | Whole file byte count, little endian |
| 9–12 | Whole file CRC32, little endian |
| 13 | 00 for PNG or 02 for GIF |
| 14 | Save slot repeated on every window, previously always zero |
| 15 onward | Up to 12 KiB of file data |

Recall uses hex 07 00 08 80 01 00 NN with NN the slot byte. Both operations use FA02 writes and FA03 notifications. The [acknowledgment handler](https://github.com/lucagoc/pypixelcolor/blob/6c4d4c86cc6fdcd076eac5463cc4804d2d7ffb6f/src/pypixelcolor/lib/transport/ack_manager.py) accepts codes 00, 01 or 03 at offset 4 of a response starting with 05. Uploads additionally require 03. Recall reports acknowledgment only. No delete, clear or firmware commands were added.

## Verification and remaining questions

Automated checks cover slot bytes across multiple PNG/GIF windows, default framing, invalid slots and simulated recall. No physical storage writes were made during development.

To verify persistence, use two known disposable slots with visibly different designs. Recall each, disconnect and remove USB power. Restore power, note the startup image, reconnect and recall both without uploading again. Successful recall of both after power loss distinguishes persistent storage from a last-image cache. Record firmware, slot numbers, observed output and acknowledgment codes. Startup selection and persistence are separate behaviours.
