# Hikvision Plus Card

<p align="center"><img src="docs/wall.jpg" alt="The camera wall with simulated cameras and detections"><br><sub>Card preview with simulated cameras and detections.</sub></p>

**Sick of the boring Hikvision layout and its limits?** This card turns your Hikvision recorder into a modern camera wall inside Home Assistant, with abilities Hik-Connect and iVMS never had. Inspired by UniFi Protect, built for Hikvision. No cloud, no extra app: it talks to your recorder on your own network.

[![HACS: custom](https://img.shields.io/badge/HACS-custom-41BDF5.svg)](https://hacs.xyz/)
[![Release](https://img.shields.io/github/v/release/benwillcox/hikvision-plus-card?sort=semver)](https://github.com/benwillcox/hikvision-plus-card/releases)

> Not affiliated with or endorsed by Hikvision or Ubiquiti. "Hikvision", "UniFi" and "UniFi Protect" are their trademarks.

## What you get

| | |
|---|---|
| **A live wall that fills the screen** | One big live picture, every other camera as a live tile beside it. Tap a tile and it swaps in instantly. On a tablet or PC it lays itself out to fill the screen whether you have 3 cameras or 18: **Focus**, **Grid** or **Single** at a tap. |
| **Person and vehicle detections** | Green for people, amber for vehicles, on a 24-hour bar under the live wall. The detection list shows available events and photos; tap one to watch that moment. |
| **History that's quick to use** | Play or pause any moment straight from the recorder's disks: day stepper, previous / next event, ±10 s, a zoomable timeline, and saving a clip. |
| **A PTZ you can actually drive** | A joystick that moves in any direction and speed, hold to zoom, **tap the picture to aim the camera there**, and your camera's named presets as saved views. |
| **PERSON / VEHICLE tags** | Pop up on a camera's tile while the recorder is recording something on it. |
| **LIVE and REC badges** | Show what the recorder is really doing. Tap REC to open that recording. |
| **Doorbells and gates** | Point a camera at your doorbell sensor and rings show up in the detections list, with a photo if you save one (see [Doorbell photos](#doorbell-photos)). |
| **Twin-lens cameras** | A panoramic lens that steers a PTZ (TandemVu and the like) is paired automatically: the PTZ shows the panoramic lens's detections, and each one gets a ▶ PTZ button to see what the PTZ lens recorded at that moment. |
| **Phones and tablets** | Portrait and landscape layouts. Swipe the detections list away for a bigger wall. |
| **Dashboard themes** | Card surfaces, text and controls follow the Home Assistant theme, including light and dark themes. Camera overlays stay dark for readability. |
| **Screenshot mode** | Add `?blur` to the page address and every camera picture is blurred, so you can share your wall without sharing your house. |

<p align="center">
  <img src="docs/ptz.jpg" width="300" alt="Joystick, tap-to-aim and zoom on the big picture">
  &nbsp;&nbsp;
  <img src="docs/detections.jpg" width="230" alt="Simulated detections with placeholder pictures">
</p>
<p align="center"><img src="docs/timeline.jpg" alt="The 24-hour bar: green for people, amber for vehicles, the red Live marker at now"></p>
<p align="center"><sub>PTZ controls, detections and timeline shown with simulated data.</sub></p>

## What Hikvision Plus Card changes

The card builds on [Ultimate Hikvision NVR card](https://github.com/deekay2153/ultimate-hikvision-nvr-card),
using the renamed Hikvision Plus integration and adding Home Assistant theme
styling, 16:9 camera pictures, play / pause controls and updated playback
behaviour. See [Acknowledgements](#acknowledgements) for the project's origins.

## Requirements

- A **Hikvision NVR** with ISAPI (practically every recent model). Person and vehicle markers need compatible recorder smart search or direct alerts from supported AcuSense cameras.
- **[Hikvision Plus](https://github.com/benwillcox/hikvision-plus)**, the integration that talks to the recorder and cameras.
- **[Advanced Camera Card](https://github.com/dermotduffy/advanced-camera-card)**, which plays the live video.
- Home Assistant 2025.2 or newer. go2rtc is optional (faster starts, see [Options](#options)).

An NVR is still required for channel discovery and recordings. Direct camera
alerts can provide classifications when the NVR itself lacks AcuSense smart
search; see the [integration's camera detection setup](https://github.com/benwillcox/hikvision-plus#acusense-camera-detections-without-an-acusense-nvr)
for camera connectivity, alert and photo limitations.

## Install

**HACS (recommended)**

1. Install the [integration](https://github.com/benwillcox/hikvision-plus) and add your recorder (*Settings → Devices & services → Add integration → Hikvision Plus*).
2. In HACS, install **Advanced Camera Card** (it's in the default list).
3. HACS → three-dot menu → *Custom repositories* → add `https://github.com/benwillcox/hikvision-plus-card`, type *Dashboard*.
4. Install **Hikvision Plus Card**, then reload your browser.

This card uses the `hikvision_plus` integration and its API; it is not compatible
with the old `hikvision_nvr` domain. Existing dashboards must be updated to use
the new card type and resource when migrating.

**Manual:** download [`dist/hikvision-plus-card.js`](https://github.com/benwillcox/hikvision-plus-card/blob/main/dist/hikvision-plus-card.js) from the desired branch or release tag, put it in `config/www/`, and add `/local/hikvision-plus-card.js` under *Settings → Dashboards → ⋮ → Resources* as a **JavaScript module**.

## Set up

Add a card with one line:

```yaml
type: custom:hikvision-plus-card
```

That's all it needs. It finds by itself:

- your recorder and its cameras (cameras that are offline are left off),
- each camera's Home Assistant camera entity and motion sensors,
- the first PTZ camera, its named presets, and its twin lens if it has one.

For the wall, put it on a **panel view** (one card, whole page): *Edit dashboard → add view → View type: Panel*.

## Options

Everything is optional; anything you set wins over what the card works out.

| Option | Default | What it does |
|---|---|---|
| `device` | first recorder | Which recorder, if you have more than one. |
| `channels` | all online | Which cameras, in this order, e.g. `[1, 2, 5]`. |
| `default_mode` | `live` | Open on `live` or `playback` (History). |
| `view` | `focus` | Wall layout to start in: `focus`, `grid` or `single`. The header switch remembers each browser's choice. |
| `fill` | `true` | Fit the wall to the screen on wide screens, keeping camera pictures 16:9. `false` keeps plain 16:9 rows. |
| `columns` / `columns_narrow` | `5` / `2` | Tiles per row when not filling, and on a phone. (Filling picks 3 to 7 itself.) |
| `live_tiles` | `true` | Live video on the small tiles. Off on phones unless `all`. |
| `show_offline` | `false` | Show recorder slots with no camera. |
| `go2rtc_url` | none | Play go2rtc streams instead of Home Assistant's own streaming (faster starts). |
| `apple_fast_replays` | `false` | iPhone / iPad (iOS 17.1+): play replays from the recorder's fast download, starting in about a second instead of 10-20 s. See [Replays](#replays). |
| `ring_photo_days` | off | Delete doorbell photos older than this many days. See [Doorbell photos](#doorbell-photos). |
| `fast_live` | found for you | Per camera: `name`, `ring`, `ring_label`, `buttons`, `stream`. |
| `ptz` | found for you | `channel`, `presets`, `linked`, `ring_follow`, `joystick`. |

A fuller example:

```yaml
type: custom:hikvision-plus-card
channels: [1, 2, 3, 4, 5, 6]
view: focus
fast_live:
  3:
    name: Front Gate
    ring: binary_sensor.gate_ringing        # rings in the detections list
    buttons:                                # buttons on the big picture
      - { label: Open, icon: mdi:gate, entity: script.open_gate }
ptz:
  channel: 1
  presets:
    - { name: Driveway, icon: mdi:car, preset: 3 }        # a camera preset
    - { name: Night watch, entity: script.night_watch }    # or your own script
  linked: [2]       # the PTZ's twin lens; [] to turn the pairing off
```

**Saved views** come from the presets you have *named* in the camera's own web page. Hikvision PTZs report every slot as in use with a default name, and some numbers are commands (94 reboots the camera), so unnamed slots and command numbers are never listed.

**go2rtc:** set `go2rtc_url` and a `stream:` name per camera in `fast_live` (`<name>_main`; tiles use `<name>_sub`).

## Using it

- **Swap the big picture:** tap a tile.
- **Full screen:** use the button at the bottom left or tap the picture. Live status overlays are hidden for a clear picture. Swipe left / right for the next camera when using Advanced Camera Card, pinch or scroll to zoom (double-tap resets), and tap to mute or unmute live video or pause or play a recording.
- **Aim the PTZ:** tap the aim button, then tap the spot in the picture (or draw a box to zoom in to it).
- **Watch a detection:** tap a dot on the 24-hour bar or a row in the detections list.
- **Zoom the timeline:** use the mouse wheel or pinch to zoom, then drag to pan. Use **Whole day** to reset the Live or History timeline.
- **Save a clip:** after requesting a download, check your browser's downloads for progress or errors. The recorder may take a moment to prepare it.
- **Detection counts:** detections of the same kind on the same camera within 20 seconds of the first detection are grouped across counts, timeline markers and lists. History filter counts cover the selected camera and day; tile counts cover today. Markers use the first detection's time and may overlap when zoomed out.
- **Camera alerts:** administrators can use the settings cog in the card header to configure phone notifications and Android notification channels per camera. The minimum interval between alerts is 10–3600 seconds, and the suppression window is 5–1800 seconds. To open the triggering camera in live view, select **Hikvision Plus Card (live)** while viewing the dashboard containing the card; the editor saves that dashboard as the destination. The card must include that camera in its configured and exposed channels. Existing card alerts need to be saved again to capture the dashboard. Hikvision Plus 1.2.0 or newer is required.
- **Slide the detections list away:** swipe it to the right, then swipe back in from the edge or tap the handle. On an iPad use the handle: its screen edges belong to iPadOS.

## Doorbell photos

Give a doorbell or gate camera a `ring:` sensor and each ring shows in the detections list. To show a photo with it, save one per ring into Home Assistant's media folder as `doorbell/<YYYY-MM-DD>/<camera>_<HHMMSS>.jpg`, where `<camera>` is the camera entity without `camera.`:

```yaml
automation:
  - alias: Doorbell - save a photo of each ring
    triggers:
      - trigger: state
        entity_id: binary_sensor.doorbell_ringing
        to: "on"
    actions:
      - action: camera.snapshot
        target:
          entity_id: camera.front_door
        data:
          filename: >-
            /media/doorbell/{{ now().strftime('%Y-%m-%d') }}/front_door_{{ now().strftime('%H%M%S') }}.jpg
```

**PTZ to the door:** Hikvision intercoms can no longer record themselves. If you have an automation that turns the PTZ to the door and records it when it rings, list those cameras in `ptz.ring_follow` (e.g. `[3, 4]`) and each ring gets a ▶ PTZ button that plays that recording from the ring.

Photos are never deleted unless you ask: with `ring_photo_days: 14`, a wall opened by an admin removes photos older than 14 days, twice a day at most.

## Troubleshooting

| Problem | Fix |
|---|---|
| The big picture stays black | The camera's main stream is probably H.265 and the browser can't decode it. Switch that stream to H.264 on the recorder, or use a browser with hardware H.265 (Safari, Edge). |
| Live video freezes after a few seconds in Firefox | Turn **H.265+ / Smart Codec** off for that stream on the recorder (plain H.265 is fine). |
| No person / vehicle dots | Check the [camera detection setup](https://github.com/benwillcox/hikvision-plus#acusense-camera-detections-without-an-acusense-nvr) for direct alerts, or disable direct detections to use a compatible recorder's smart search. |
| The PTZ has no dots but you know it saw people | Twin-lens cameras file detections under the panoramic lens. Check `ptz.linked` points at it. |
| The card doesn't appear after an update | Hard-refresh the browser (Ctrl+Shift+R), or *Settings → Reset frontend cache* in the app. |
| Replays on iPhone / iPad take a while | Turn on `apple_fast_replays: true`. Without it, 10-20 s to start is normal: that's Home Assistant's streaming route. |
| A detection says "No recording of this one" | The recorder saved no video for that moment (check the camera's recording schedule / event triggers on the recorder). For a recent detection, "Recording not available yet" means the recorder could not play it yet; try again shortly. Saving becomes available once the recording appears on the timeline. |

## Replays

Replay routing depends on the browser. The Save button remains available on
every route.

- **Desktop Chrome:** replays use the recorder's paced MP4 stream. The
  integration converts supported recording audio to AAC; unsupported or
  unrecognized audio codecs are silent. Startup and playback performance can
  vary by recorder and network.
- **PC (Edge, Firefox):** replays use the recorder's fast download.
- **iPhone / iPad:** add `apple_fast_replays: true`. The page fetches the
  download itself and feeds it to Safari's player (ManagedMediaSource, iOS
  17.1+); older iOS keeps the old route. AirPlay is off for replays on this
  route. Replays on Apple devices then carry sound too.
- **Android:** replays use the paced MP4 stream, as on desktop Chrome.
- If the fast route fails, the card falls back to the paced route.

Tapping a detection on a phone scrolls the page back up to the picture.
Live view starts muted so it can autoplay; use the speaker button to enable
sound. On Android, each newly selected live camera starts muted.

## Tested on

| Recorder | Cameras | Browsers |
|---|---|---|
| 10-channel Hikvision NVR (AcuSense) | dual-lens PTZ, bullets and turrets (H.265 main, H.264 sub), HiLook turret | Chrome, Edge, Firefox (PC); Safari / HA app (iPhone, iPad) |

That is an Ultimate Hikvision NVR card test installation. For the Hikvision Plus
direct-detection test hardware, see the [integration's camera detection setup](https://github.com/benwillcox/hikvision-plus#acusense-camera-detections-without-an-acusense-nvr).
Other models should work as far as their firmware offers the same ISAPI
features; please open an issue with your model and firmware either way.

## Known limits

- **Firefox + H.265+ (SmartCodec):** live video freezes after a few seconds.
  Turn H.265+ off for that camera's stream on the recorder (plain H.265 is fine).
- **H.265 in desktop Chrome / Firefox** depends on hardware decoding; the
  sub stream in H.264 is the safe choice for tiles.

## Building

`python build.py` joins `src/` into `dist/hikvision-plus-card.js`.
`preview/index.html` runs the built card against a made-up recorder
(`python -m http.server` in the repo root, then open `/preview/`; add
`?theme=light` to preview a light dashboard).

## Support

Found a bug or have an idea? [Open an issue](https://github.com/benwillcox/hikvision-plus-card/issues).

## Acknowledgements

Thanks to [deekay2153](https://github.com/deekay2153/ultimate-hikvision-nvr-card)
for Ultimate Hikvision NVR card, which this card builds on, and to
[techmarkai](https://github.com/techmarkai/hikvision-nvr-ha) for the original
Hikvision NVR integration and card, on which the Ultimate projects were based.
This project also includes deekay2153's
[Arcane PTZ joystick](https://github.com/deekay2153/arcane-ptz-joystick).

## Licence

MIT — see [LICENSE](LICENSE) for the retained copyright and licence notices.
Not affiliated with or endorsed by Hikvision or Ubiquiti.
