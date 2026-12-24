# Custom Scene Builder — experimental phase 3

Open **Effects → Scene Builder** (or choose **Layered Custom Scene** in the
Effects library or a segment's effect picker). This is an original GlowDeck
compositor, not a Govee protocol or animation decoder.

1. Choose one of eight controller-local slots. An empty slot opens a starter
   scene. Optionally choose a different starter template.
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

## Firmware contract

- Native effect **232** uses the existing WLED segment field `c3` as a
  zero-based slot (0–7), e.g. `{"seg":{"fx":232,"c3":0,"fxdef":false}}`.
  Existing phase 1/2 effects retain all their IDs. WLED global and segment
  brightness, mapping, grouping, reverse and mirror apply normally.
- An immutable, bounded scene holds one to four layers with individual solid
  or gradient colors; no per-pixel allocations, extra full-strip buffers,
  cloud access, external palette dependencies or continuous DDP streaming.
- `GET /gd-scenes` returns eight canonical hex payloads, the format version,
  and the most recent save command status. `POST /json/state` with
  `gdScene:{id,slot,data,expected}` (positive request ID, 0–7 slot, 258
  lowercase hex characters, CRC32 of the previously read slot) submits a
  save to the main loop. A conflicting write is rejected. The UI polls for
  confirmed persistence before enabling playback. All-zero payload clears
  a slot. Reads do not mutate state; writes respect the WLED settings PIN.
- Each slot has two alternating 141-byte files, `/gd-scN-0.bin` and
  `/gd-scN-1.bin`: magic GDS1, little-endian sequence, 129-byte canonical
  payload and CRC32. Load selects the newest valid copy, including a
  deliberate clear. The preceding valid copy is retained if a new write
  fails or is interrupted. Flash is written only on explicit save/clear;
  scenes do not change the existing WLED presets/config format.
- Payload: 24-byte null-padded name, 4-byte base WWRRGGBB (little-endian),
  layer count, 4 × 25-byte layer records. Layer record: pattern, direction,
  blend, source (0 solid, 3 gradient), width, gap, 16-bit motion Q8
  pixels/second, color rate, pulse rate, pulse min/max, opacity, position,
  color and pulse offsets, density, 4-byte from and 4-byte to colors.
  Unused records are zeroed. A zero count is an all-zero payload.

## Verification

The host codec tests check round trips, invalid records, CRC corruption,
sequence wrap, and RGBW samples at five times. Browser parity exercises the
same 129-byte fixture and four-channel composite hash; the mock WLED adapter
checks native ID, slot selection, and empty-slot fallback. Browser UI tests
use the mocked controller, not real LEDs.

Test on a spare controller before merging or releasing: save/clear/reboot,
lock/unlock settings, change a scene while it is playing, select distinct
slots on different segments, restore through a WLED preset, disconnect Wi-Fi,
interrupt power during an explicit save, and compare the animation on a
physical RGBW and RGB strip. Measure frame rate and free heap on the C3 with
long strips, while Sports and network operations also run. The browser
preview isn't a photometric or physical layout simulation.
