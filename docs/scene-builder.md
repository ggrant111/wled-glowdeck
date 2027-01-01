# Custom Scene Builder and Timeline — experimental

> The simple interface leaves out the Scene Builder editor to save space. Scenes already saved on a controller still play. This page describes the editor in releases up to 3.7.

Open **Effects → Scene Builder** (or choose **Layered Custom Scene** in the
Effects library or a segment's effect picker). This is an original GlowDeck
compositor, not a Govee protocol or animation decoder.

1. Choose one of eight controller-local slots. An empty slot opens a starter
   scene. Optionally choose a different starter template, including Eave Wash,
   Peak Sweep, Prism Chase and Starfall.
2. Pick a name (up to 23 ASCII letters, digits, spaces, dashes or underscores)
   and a background color. Each scene can hold one to four stacked layers.
3. Set each layer's pattern, direction, blend, independently chosen RGBW color
   or two-color gradient, width, gap, movement speed and opacity. Advanced
   controls include color cycle, brightness pulse, phase offsets and sparkle
   density. Move layers up/down to change their composition order.
4. On live-capable firmware, **Play on lights** starts the native effect.
   While **Live updates on lights** is checked, edits are debounced and
   applied to the selected segments; turn it off for on-screen editing only.
   The preview pixel count never changes LED geometry.
5. **Save scene** persists the slot. Unlock the settings PIN before
   saving, if enabled. Saved playback uses **Play saved**; live playback
   continues after closing the browser but is discarded at controller reboot.
   With older firmware the editor retains the explicit save-then-play flow.
6. Use **Colors → Save as preset**, or save on the **Presets** tab, to keep the
   current animation and brightness/layout. The preset holds the scene itself,
   so it needs no scene slot, and up to 250 presets can each have their own.
   It works in schedules, playlists, buttons and as the boot preset. Changing
   or clearing a slot later does not change a preset. To edit a scene from a
   preset, play it, open Scene Builder and save the preset again.
   Older firmware without this keeps using a slot: it promotes a live scene
   into an identical or vacant slot, and asks for a replacement when all
   eight are full. Presets saved that way still refer to their slot. Load and
   save them again to make them independent.

## Import, share and generate with AI

Open **Effects → Import scene**. Choose a scene JSON file from your phone or
computer, or paste the JSON directly. GlowDeck validates it and animates a
preview before making any change to the lights.

- **Play on lights** uses the RAM-only scene on compatible firmware.
- **Save as preset** plays the scene and saves it as a regular preset with the
  scene's name. It needs no scene slot.
- **Save to scene slot** keeps the scene in Scene Builder across reboot. It reuses an exact match
  or chooses the first empty saved slot; it never overwrites an occupied
  slot. If all eight are filled, save it as a preset, or open the scene editor to choose a replacement.
- **Open in Scene Builder** lets you adjust an imported scene before playing
  or saving it. Live updates are initially off.
- **Export JSON** in Scene Builder downloads the current draft, including
  all its layers and timeline keys. You can share the file, back it up, or
  import it into another GlowDeck controller with compatible firmware.

For an AI-generated animation, tap **Copy AI prompt** in Import scene.
Paste those instructions into your preferred AI chat, describe the scene you
want (holiday, colors, movement, duration, mood), then paste or select its
returned JSON in GlowDeck. The instructions ask for JSON on a single line, which
survives copying on a phone. The importer also repairs curly quotes, line breaks
inside values and text around the JSON. No AI account, API key or internet access is
required on the device; generation happens in the external AI chat.
The download example button provides a working file. Try
[Christmas Spectacular](examples/Christmas-Spectacular.json), a 44-second
show with three layers and eight keyframes.

More scenes to paste into **Import scene**: [Rudolphs Flight](examples/Rudolphs-Flight.json),
[Jingle Bells](examples/Jingle-Bells.json) and [Mammoth Gameday](examples/Mammoth-Gameday.json).

Portable scene JSON has its own format version, independent of firmware
wire formats. For example:

```json
{
  "format": "glowdeck-scene",
  "version": 1,
  "name": "Warm Holiday",
  "background": "#100803",
  "layers": [
    {"pattern": "bands", "source": "gradient", "colorA": "#C91C35",
     "colorB": "#F7E0A0", "width": 8, "gap": 12, "speed": 4},
    {"pattern": "comet", "direction": "center-out", "blend": "screen",
     "colorA": "#168040", "width": 6, "gap": 18, "speed": 8, "opacity": 0}
  ],
  "timeline": {
    "duration": 20,
    "mode": "loop",
    "keyframes": [
      {"time": 10, "layer": 2, "speed": 12, "opacity": 200},
      {"time": 20, "layer": 2, "speed": 8, "opacity": 0}
    ]
  }
}
```

The in-app prompt lists all accepted fields and ranges. Times are seconds,
layer numbers are one-based, speed is pixels/second, opacity is 0–255,
and colors are six-digit RGB hex strings with optional dedicated white
channels. Missing keyframe values inherit the preceding values on that
layer. Use up to four layers, eight timeline keys, and 120 seconds. Export
includes all fields so a round trip preserves the native scene exactly.
The preview is an approximation of the lights, not a physical roof layout.

The earlier `Christmas-Show-Install.json` style (a `gdScene.data` record)
also imports directly: GlowDeck validates and extracts the scene only,
ignoring the requested slot, CRC, segment IDs and all other commands.
A regular WLED preset referencing a scene slot is not a portable scene.
Older scene firmware can play imported static scenes after saving; imported
timelines need timeline-capable firmware. No import changes LED counts,
segment geometry, Wi-Fi credentials or board configuration.

## Animate with keyframes

1. Open a scene and configure the starting values for each layer. These
   are the implicit keyframes at time 0.
2. Select **Enable timeline**. Choose a duration from 1–120 seconds in
   0.1-second increments and **Loop**, **Ping-pong** or **Play once**.
3. Drag the playhead to the desired time, select a target layer, and press
   **+ Keyframe**. Select a diamond on a layer track (or choose it from the
   keyframe list) to edit that keyframe's time and settings.
4. Set Color A and Color B (if the layer uses gradients), RGBW white,
   opacity, motion speed, color cycle, pulse rate, pattern and direction.
   Colors, opacity and rates interpolate smoothly; pattern and direction
   switch at the keyframe. Width, gap, blend mode, source, pulse bounds,
   offsets, sparkle density and background remain base scene settings.
5. Add up to **eight keyframes total** across the four possible layers.
   Each layer can have an independent schedule. For a delayed fade-in,
   set the base opacity to zero, add a zero-opacity key at the desired
   start time, and a higher-opacity key at the end of the fade.
6. **Play preview**, **Pause**, **Restart** or scrub manually. Save the scene
   when happy to keep it across reboot; live firmware already plays edits.

Playback uses the native segment effect 232, not streaming from the
browser. A timeline begins on activation, a slot change, or a saved edit;
select another effect then reselect the scene to restart the same unchanged
native slot. For Play once the last frame holds. Ping-pong reverses the
entire timeline including spatial clocks. Loop restarts the local timeline
at zero; a visible reset is possible if the endpoints do not match.
For seamless loops, align initial and final colors, opacity, direction and
pattern and choose motion rates that return to the initial spatial phase.
The base scene can be previewed at the exact final time using the scrubber.

The initial limit is eight keyframes on every board to preserve 4 MB
controller headroom. Keyframes follow their layer when reordered; deleting
a layer deletes its keys. Existing scenes without timelines retain their
previous timing and file bytes. Colors only recolors keyframe endpoints,
preserving their timing and RGBW white values; Randomize scene replaces the
layer identities and clears the timeline (Undo restores the draft).
The new dashboard also supports v1 firmware, with the Timeline panel hidden.

## Color themes and holiday presets

**Colors → Color theme** and **Effects → Color themes** change the active
animation's colors without choosing a new animation. There are nine curated
holiday themes. The native GlowDeck effects use the primary/background/accent
slots and a Main-to-Accent gradient when palette 0 is selected; the UI labels
that source **Your colors**, instead of the misleading Default. Stock WLED
palette-compatible effects use the dynamic three-color palette (4).
Selecting an alternate actual WLED palette is still supported for native
effects. Effects with fixed colors may not support themes.

On timeline firmware with live support, applying a theme makes a recolored
temporary copy of the active scene, mapping the same original RGB value to
the same theme color across layers and all keyframes (preserving white
channels, movement, opacity and timing). The motion and intensity sliders
scale the base layers and keyframes together without moving their times.

**Effects → Holiday presets** shows all compatible animations. Tap **Play on
lights** to apply either a native effect or a timeline immediately. Use
**Customize** to open the timeline editor. Earlier firmware still offers the
editable timeline draft and explicit save-then-play flow.

| Holiday | Native effect preset | Editable timeline |
|---|---|---|
| Christmas | Holly and Gold | Candy Cane Parade |
| Halloween | Pumpkin Glow | Haunted Night |
| Thanksgiving | Harvest Ember | Autumn Cascade |
| New Year | Midnight Gold | Midnight Finale |
| Valentine's Day | Rose Quartz | Hearts Aglow |
| St. Patrick's Day | Emerald and Gold | Celtic Shimmer |
| Independence Day | Liberty Sweep | Stars and Stripes |
| Easter | Spring Pastels | Easter Dawn |
| Hanukkah | Blue and Silver | Festival Lights |

Each timeline uses three layers, independently colored patterns and seven
keyframes (one spare keyframe is available for customization). Loop templates
fade the layers to the same dim background at both endpoints; the other
templates use ping-pong for smooth returns. The animated previews use the
same native effect or timeline parameters, not static illustrations.
Live timeline cards do not use saved slots. Customizing a holiday opens a
draft with the first vacant saved slot preselected if one is available.
Saving over an occupied slot always asks for confirmation.
The library lives in the GDU. Older firmware without the live capability
continues to offer the compatible legacy behavior.

## Randomize a scene

Select a **Color harmony**: Surprise me, Complementary, Split complementary,
Analogous, Triadic or Monochromatic. **Randomize scene** generates two to four
layers, coordinated RGB colors/gradients, a dim tinted background, patterns,
directions, blend modes and moderate movement, pulse and sparkle settings.
It keeps the scene name and selected slot. **Colors only** changes the color
combinations without touching existing layer order, patterns, timing, or
dedicated RGBW white-channel values. **Undo** restores the previous draft
until another manual edit, a slot change or a save.

Both actions update the actual lights when Live updates is enabled. Undo
restores the prior draft on the lights too. Live updates are coalesced and
written only to RAM. With preview-only mode or older firmware, they affect
only the preview. No randomization writes flash.

## Firmware contract

- Native effect **232** uses the existing WLED segment field `c3` as a
  zero-based saved slot (0–7), or volatile slot 8 when supported, e.g. `{"seg":{"fx":232,"c3":0,"fxdef":false}}`.
  Existing phase 1/2 effects retain all their IDs. WLED global and segment
  brightness, mapping, grouping, reverse and mirror apply normally.
- An immutable, bounded scene holds one to four layers with individual solid
  or gradient colors; no per-pixel allocations, extra full-strip buffers,
  cloud access, external palette dependencies or continuous DDP streaming.
- `GET /gd-scenes` returns eight canonical hex payloads, the format version,
  and the most recent save command status. Version 2 adds `timelineMax:8` and accepts both V1 and V2 payloads. `POST /json/state` with
  `gdScene:{id,slot,data,expected}` (positive request ID, 0–7 slot, 258 (V1) or 554 (V2)
  lowercase hex characters, CRC32 of the previously read slot) submits a
  save to the main loop. A conflicting write is rejected. The UI polls for
  confirmed persistence before enabling playback. All-zero payload clears
  a slot. Reads do not mutate state; writes respect the WLED settings PIN.
- New controllers advertise `liveSlot:8` and `live` (canonical hex) in
  `GET /gd-scenes`. A CRC-checked command for slot 8 updates one additional
  RAM entry only, even when the settings PIN is locked (ordinary lighting
  control). Saved slots 0–7 still require the PIN. The optional `restart`
  flag defaults to true; live edits send false to preserve the epoch unless
  duration/mode changes. Play requests use the existing effect 232, c3=8.
  This one scratch scene is shared by the controller; UI refuses to replace
  it when non-target segments already reference it. External WLED API
  clients should not write c3=8 without a scene, or expect slot 8 to persist on reboot.
- Controllers that advertise `presetScenes:true` add `"gdScene":{"data":"<hex>"}` to
  each preset whose segments play a scene, whoever saves it, and set those segments
  to c3=8. Without `id`, that object loads the scene into RAM slot 8 at once, needs no
  PIN and writes no flash. One scene travels with a preset: segments that play
  different saved scenes keep their slots. `patches/wled-preset-scene.patch` adds the
  call where WLED writes a preset.
- Each saved slot has two alternating files, `/gd-scN-0.bin` and
  `/gd-scN-1.bin`: magic GDS1 (141 bytes) or GDS2 (289 bytes), little-endian
  sequence, 129- or 277-byte canonical payload and CRC32. Load selects the newest valid copy, including a
  deliberate clear. The preceding valid copy is retained if a new write
  fails or is interrupted. Flash is written only on explicit save/clear;
  scenes do not change the existing WLED presets/config format.
- Payload: 24-byte null-padded name, 4-byte base WWRRGGBB (little-endian),
  layer count, 4 × 25-byte layer records. Layer record: pattern, direction,
  blend, source (0 solid, 3 gradient), width, gap, 16-bit motion Q8
  pixels/second, color rate, pulse rate, pulse min/max, opacity, position,
  color and pulse offsets, density, 4-byte from and 4-byte to colors.
  Unused records are zeroed. A zero count is an all-zero V1 payload.
- V2 appends duration (16-bit 100 ms ticks), playback mode (0 loop, 1
  ping-pong, 2 once), key count and eight 18-byte key records. Each record
  stores 16-bit tick, layer, pattern, direction, opacity, 16-bit motion,
  color rate, pulse rate, and 4-byte from/to RGBW colors. Keys are sorted by
  tick and layer, unique per layer/time; unused bytes must be zero.
  The controller loads both versions, retaining dual-copy CRC and revision
  semantics. Back up scenes before firmware downgrade: older firmware cannot
  read GDS2 timelines and may load a previous V1 copy or an empty slot.
- The timeline integrates motion/color/pulse rates once per layer per frame
  instead of multiplying changing rates against elapsed time. It uses a
  bounded 300-byte host scene structure and the existing 132-byte prepared
  frame. A timeline adds 148 bytes to the canonical scene payload; no
  per-pixel frame allocation or write during playback. Actual firmware
  flash, RAM and frame-rate depend on the board and build.

## Verification

The host codec tests check round trips, invalid records, CRC corruption,
sequence wrap, and RGBW samples at five times. Browser parity exercises the
same 129-byte fixture and four-channel composite hash; the randomizer tests
500 full and 500 color-only suggestions for hue relationships, valid wire
encoding, bounded parameters and preservation of the original draft; the mock WLED adapter
checks native ID, slot selection, timeline restart and empty-slot fallback. V2 codec, keyframe validation, all three playback modes and native/browser RGBW parity are tested at boundaries and extreme elapsed times. Browser UI tests
use the mocked controller, not real LEDs.

Test on a spare controller before merging or releasing: save/clear/reboot,
lock/unlock settings, change a scene while it is playing, select distinct
slots on different segments, restore through a WLED preset, disconnect Wi-Fi,
interrupt power during an explicit save, and compare the animation on a
physical RGBW and RGB strip. Measure frame rate and free heap on the C3 with
long strips, while Sports and network operations also run. The browser
preview isn't a photometric or physical layout simulation.

The editor adapts to small displays: controls wrap rather than extending beyond
the dialog. Advanced layer controls stay available through vertical scrolling.
