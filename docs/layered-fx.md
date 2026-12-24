# Layered FX engine — experimental

This is an original data-defined compositor for permanent outdoor and general 1D
addressable lights. Every GlowDeck layer is evaluated for the same logical pixel
and composed back-to-front. This is **not** the existing WLED segment stacking:
a single WLED segment/effect can now render several independently timed patterns.

## Effects and controls

| Native WLED ID | Effect | Base / overlay / detail |
|---|---|---|
| 228 | Layered Ribbon | moving palette bands / counter-moving comet / accent sparkle |
| 229 | Layered Skyline | soft accent pools / center-out comet / subtle light wave |
| 230 | Layered Aurora | broad palette wave / reverse palette wave / accent pools |
| 231 | Layered Celebration | center-out bands / inward comet / synchronized-center sparkle |
| 233 | Architectural Eave Wash | soft palette pools / slow counter-wave / accent glow |
| 234 | Architectural Peak Sweep | mirrored waves / center-out comet / inward color pools |
| 235 | Architectural Prism Chase | moving palette bands / reverse contrasting bands / accent streak |
| 236 | Architectural Starfall | dim drifting gradient / moving highlights / sparse accent sparkle |

Select **Effects → Layered** or **Effects → Architectural**, or use the segment effect picker. The four roofline presets also appear in Scene Builder. ID 232 remains the custom scene effect. Standard WLED
color slots and palettes apply. Entering a layered effect retains the selected
palette while loading recommended slider defaults. Gradient layers use that
palette; fixed-color and background layers use the corresponding segment colors.
With Default selected, gradient layers interpolate main/accent. The metadata exposes:

| WLED field | Control | Meaning |
|---|---|---|
| sx | Main motion | Base-motion speed; zero freezes this clock |
| ix | Pattern width | Width scale, in logical pixels |
| c1 | Color cycle | Palette/gradient phase rate; zero freezes the color clock |
| c2 | Brightness pulse | Opacity envelope rate; zero uses each layer's maximum |
| c3 | Overlay motion | Independent overlay-motion clock, 0–31 |
| o1 | Hide overlay | Disable layer 2 |
| o2 | Hide detail | Disable layer 3 |
| o3 | Reverse overlay | Reverse only layer 2 direction |

These controls are normal segment state, so they are available through the WLED
JSON API and can be saved in an ordinary WLED preset. Example (select segment 0):

```json
{"seg":[{"id":0,"fx":228,"sx":80,"ix":80,"c1":50,"c2":22,"c3":13,"o1":false,"o2":false,"o3":false,"pal":0,"col":[[85,180,255],[17,12,9],[255,119,32]]}]}
```

Color and brightness-rate scales are independent of movement. Layers have
different timing coefficients and phase offsets. Main and overlay movement can
be stopped independently; the detail motion derives from the overlay clock.
Fixed-color layers do not change hue with the color-cycle slider. Hiding the
overlay or detail layer leaves the others running. The normal WLED global and
segment brightness controls still apply to the resulting frame.

## Engine data model

`src/LayeredFX.h` defines a bounded `Scene` containing up to **four** `Layer`
records; all eight native layered presets use three layers. Each layer has:

- Spatial pattern (solid, bands, wave, comet, soft pools, deterministic sparkle),
  direction (forward, reverse, center out, outside in) and width/gap.
- Independent fixed-point motion velocity, color-cycle rate, opacity-pulse rate,
  and independent phase offsets.
- Color source (main, background, accent, palette/gradient), layer opacity,
  minimum/maximum pulse levels and sparkle density.
- Blend operator (alpha over, saturating add, screen, lighten).

The reusable engine validates count, enum values, width, gap and opacity
envelope; it prepares a fixed frame once per call then samples per pixel.
Invalid scenes are rejected and leave the prepared count zero. All four
packed RGBW channels participate in blending. There is no per-pixel buffer,
heap allocation, network request or filesystem I/O in the renderer.
The host tests measure a 74-byte Scene and 132-byte prepared Frame; actual
target alignment and stack usage need hardware verification. ESP32 timing
must be measured, especially on long strips and C3, before shipping.

The existing architectural IDs 223–227 and WLED IDs 0–222 stay unchanged.
Use the pinned WLED build helper: the layered patch builds on the architectural patch, reserves 232 slots and
registers the new IDs before boot-preset processing. The build helper applies
the new patch after phase one and supports reusing either an unpatched or
previously patched disposable checkout.
A stock WLED firmware does not have these effects.

## Verification and limitations

```sh
g++ -std=c++17 -Wall -Wextra -Werror tests/layered.cpp -o /tmp/gd-layered
/tmp/gd-layered
g++ -std=c++17 -Wall -Wextra -Werror tests/architectural_adapter.cpp -o /tmp/gd-adapter
/tmp/gd-adapter
node tests/preview.cjs
node tests/effects.cjs .build/WLED
```

The host engine tests cover the four-layer limit, invalid data, transparent
layers, independent clocks, blend saturation, white channels, even/odd
center symmetry, maximum control values, long logical segments and 32-bit
clock wrap. JS and C++ compose identical RGB bytes for shared fixture
inputs (checksum `abc2a204`). The browser previews use selected colors,
palette and controls, but actual WLED palette interpolation and RGBW
hardware behavior may differ; previews are not timing or brightness
calibration. Realtime input overrides effects as usual. A 32-bit clock
rollover may cause a phase discontinuity, not invalid indexing.

The preset scene table is compiled into the firmware in this phase.
The Scene Builder now provides an arbitrary per-layer scene editor, persistent
custom scenes, and an optional eight-keyframe timeline. It populates the same
validated `Scene` data model; no change to the compositor is required.
The firmware does not download or reproduce Govee's proprietary scenes.


## Compact legacy effect library

The original ESP32 (4 MB and 8 MB), ESP32-C3 (4 MB) and both 4 MB S3
profiles enable `GD_PRUNE_REDUNDANT_FX`. These stock variants no longer
register their original implementation. Instead they register a surviving
effect with matching control metadata under the same numeric ID. This
allows unused implementations to be discarded by the linker while retaining
preset/API compatibility at the ID level. The old effect appearance is
not preserved. GlowDeck hides the aliases in effect pickers (an already
selected alias is still identified in the controls). Larger S3 boards
retain all their stock effects.

| Legacy variant | Replacement |
|---|---|
| Scan Dual | Scan |
| Theater Rainbow | Theater |
| Dissolve Rnd | Dissolve |
| Chase Flash Rnd | Chase Flash |
| Rainbow Runner | Chase Rainbow |
| Scanner Dual | Scanner |
| Noise 2, 3, 4 | Noise 1 |
| Popcorn | Bouncing Balls |
| Sinelon Dual, Sinelon Rainbow | Sinelon |
| Ripple Rainbow | Ripple |
| Twinklecat | Twinklefox |

For manual builds remove `-D GD_PRUNE_REDUNDANT_FX=1` to restore the
original effects if flash space permits. No existing numerical IDs are
reassigned; the custom scene format, effect 232 and all previously added
GlowDeck effects are unchanged. New presets still use three layers with
the same 74-byte scene and 132-byte prepared frame on the host; no extra
LED-length allocations are added. Actual flash savings and performance
depend on the board and compiler.
