# Architectural FX — first experimental implementation

GlowDeck's original procedural 1D renderer keeps existing WLED effect IDs 0–222
and registers these fixed IDs in the pinned WLED revision:

| ID | Effect | Shape |
|---|---|---|
| 223 | Architectural Accent | Stationary bright pools with soft internal modulation |
| 224 | Architectural Color Bands | Traveling wide color bands |
| 225 | Architectural Comet Trails | Traveling, graded tails |
| 226 | Architectural Gable Burst | Matching patterns moving from the logical segment center |
| 227 | Architectural Aurora Drift | Two moving triangular brightness waves |
| 237 | Sonic Boom | A rocket speeds up and bursts, then shock waves spread from that spot |

The registered modes use WLED's segment pixel API (including mapping, grouping,
brightness, reverse, and mirroring), RGBW colors, palette selection and native
presets. Use separate segments for physical gables. Gable Burst's center is the
logical segment midpoint; it does not automatically discover a house's peaks.

Controls use ordinary WLED effect parameters:
- **Motion speed** (sx): zero stops motion; otherwise up to ~32 logical pixels/sec.
  Accent omits this slider because its pattern does not move.
- **Pattern width** (ix): 1–32 logical pixels (not inches or physical LED count).
- **Spacing** (c1): 0–31 logical pixels.
- **Background level** (c2): scales the background color.
- **Color drift** (c3): 0–31; zero keeps the pattern's color phase fixed.
- **Main, Background, Accent** and palette: choose colors; with no palette, the
  renderer interpolates main/accent (an unset/black accent defaults to main).
  The selected palette is retained when entering these effects, even when
  WLED loads the recommended effect slider defaults.

The renderer uses fixed-size control/frame/sample structs and no per-pixel
allocation, resident scene catalog, remote services, or new LED drivers.
Color interpolation and WLED's palette blending can differ slightly from
the browser's RGB preview; the preview mirrors the integer pattern
sampling and uses real segment lengths in the segment composition view.
The effects use WLED's synchronized clock, not a guaranteed phase lock across
differently positioned/length segments or differently configured controllers.

## Validation

```sh
g++ -std=c++17 -Wall -Wextra -Werror tests/architectural.cpp -o /tmp/gd-architectural
/tmp/gd-architectural
g++ -std=c++17 -Wall -Wextra -Werror tests/architectural_adapter.cpp -o /tmp/gd-architectural-adapter
/tmp/gd-architectural-adapter
node tests/preview.cjs
node tests/effects.cjs .build/WLED
```

The C++ and JS tests use a shared sample checksum (including the 32-bit
clock wrap boundary), distinct patterns, stationary accent, zero-motion
settings, even/odd gable symmetry and long runs. The adapter test uses a
fake WLED strip; actual firmware compilation and physical LED validation are
still required on the ESP32 profiles. CI should compile all eight profiles
and check OTA slot sizes. Verify preset save/restore and boot, palette and
mapping behavior, frame timing, memory headroom, and Sports takeover/restore
on real hardware before releasing.

## Research context and next steps

Public protocol research identifies separately timed color, brightness,
local movement and whole-pattern movement in Govee RGBIC type-2 scene
records ([decoder](https://github.com/algrym/govee-ble-h617a/blob/master/custom_components/govee-ble-lights/govee_scene_speed.py);
[protocol notes](https://github.com/damient/govee-toolkit/blob/main/docs/protocol/ble.md)).
This implementation uses those general concepts with independently authored
algorithms and metadata. It does not copy Govee's scene assets or parse,
download, reproduce, or claim exact playback of its proprietary catalog.

Future: independently timed layer compositor, user-authored versioned scene
format, bounded LittleFS storage, and direct Govee LAN compatibility as a
separate experimental transport (not part of this branch).

## Sonic Boom

Effect 237 runs one show per zone: a rocket launches from an end, bursts 30-70 % of the way along, and one to six waves spread outward from the burst. Each wave has a sharp front and a fainter second edge, like the double crack of a real sonic boom. Times and distances scale with the zone, so zones of different lengths burst and finish together.

| Control | What it does |
| --- | --- |
| Speed (`sx`) | One launch every 12 to 2.6 seconds |
| Waves (`ix`) | 1 to 6 |
| Wave width (`c1`) | Thin to broad rings |
| Flash (`c2`) | Brightness of the white burst. 0 turns it off |
| Burst in center (`o1`) | Always bursts in the middle |
| Launch from both ends (`o2`) | Alternates the launch side |
| Zones take turns (`o3`) | Each zone launches later than the one before, with its own burst spot |

Color 1 is the waves, color 2 the background and color 3 the rocket. A palette replaces color 1, one color per wave. The flash stays small and happens once per launch, but use a low speed or Flash 0 where people may be sensitive to flashing light.

`src/SonicBoom.h` holds the integer math and `gdBoom` in `index.js` repeats it for the previews. `tests/boom.cpp` and `tests/preview.cjs` check that both give the same result. The effect needs firmware that includes it. Older controllers do not list it.
