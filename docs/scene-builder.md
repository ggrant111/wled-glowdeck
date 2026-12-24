# Custom Scene Builder and Timeline — experimental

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
4. Preview locally; the preview count is adjustable and does not change
   your LED configuration. White pixels are approximated using RGB on screen.
5. **Save scene** persists the slot on the selected controller. If the WLED
   settings PIN is locked, unlock settings before saving. **Play saved**
   requests native playback on the selected segments; when opened from the
   segment effect picker it targets those explicit segments. You may close
   the browser after playback starts.
6. Save a regular WLED preset to recall the selected custom scene slot,
   brightness and segment geometry. It references, rather than copies, the
   scene slot. Editing/clearing that slot consequently changes any presets
   referencing it. An empty or invalid slot renders the segment's primary color.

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
   when happy, then **Play saved** to run on the controller.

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

## Holiday presets

In **Effects → Holiday presets**, browse native presets and animated timeline
templates using the holiday filter. Native presets use a deliberate main,
background and accent color combination on the Default palette, with
recommended movement, width and overlay controls. Apply one to the selected
segments, then use **Save as preset** on the Colors tab if you want it in your
own WLED preset list. Applying an effect does not save a preset or change
brightness, power, LED counts or segment geometry.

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
Timeline cards open as unsaved drafts in the first available scene slot.
When all eight slots are occupied the interface asks before loading a draft
over an existing slot; **Save scene** is still required to replace that slot.
All nine timeline templates are also available from **Start from** inside
the Scene Builder so you can explicitly choose the scene slot first.
The library is built into the GDU package and does not use extra ESP32
firmware flash or saved-scene storage until a user saves a timeline.
If the controller has the previous scene firmware, only compatible native
presets appear; update firmware to use timeline templates.

## Randomize a scene

Select a **Color harmony**: Surprise me, Complementary, Split complementary,
Analogous, Triadic or Monochromatic. **Randomize scene** generates two to four
layers, coordinated RGB colors/gradients, a dim tinted background, patterns,
directions, blend modes and moderate movement, pulse and sparkle settings.
It keeps the scene name and selected slot. **Colors only** changes the color
combinations without touching existing layer order, patterns, timing, or
dedicated RGBW white-channel values. **Undo** restores the previous draft
until another manual edit, a slot change or a save.

Both actions update only the local preview; they never save or start playback
automatically. Repeated randomization is possible without flash writes. The
randomizer runs in the browser; it does not itself add runtime buffers or bytes to each saved scene.

## Firmware contract

- Native effect **232** uses the existing WLED segment field `c3` as a
  zero-based slot (0–7), e.g. `{"seg":{"fx":232,"c3":0,"fxdef":false}}`.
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
- Each slot has two alternating files, `/gd-scN-0.bin` and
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
