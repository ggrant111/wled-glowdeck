# Building and testing GlowDeck

## Standalone source

Use Git, Python 3.10 or later, PlatformIO Core, Node 20 or later and npm. The initial build downloads WLED, the Arduino platform, compiler and libraries. Allow several GB of disk space. Commands below assume a Linux or macOS shell in the GlowDeck directory.

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install platformio==6.2.0
python3 tools/build.py --help
python3 tools/build.py gd_s3_n8r8
python3 tools/check.py .build/WLED
```

Choose the profile in [README.md](README.md) before building. The example is for ESP32-S3 N8R8. The script creates its own `.build/WLED` tree at commit `c9fca5cb4be5200188babacb08d675ba0ff18340` from wled/WLED, copies the module and build profiles, builds the dashboard and firmware and verifies the results. It never uploads to a device. Treat `.build` as disposable. Do your editing in this source directory. Output files are in `dist`.

- **.factory.bin** contains bootloader, partition table, OTA selection and firmware for USB installation at offset 0.
- **.ota.bin** is the app alone for a matching existing controller via WLED's update page.

- **.gdu** contains both web pages for installation at /gd.

The optional GitHub Actions workflow expects the contents of this folder at the repository root. Select **Actions → GlowDeck firmware → Run workflow** and choose one profile. It builds and tests the selected profile, then makes the two binaries and UI package available as a workflow artifact. It does not publish a release. Existing projects can place these files in a subdirectory and adjust the workflow's working directory and artifact path.

Pass `--jobs N` to set PlatformIO's compiler parallelism. The local default is two jobs. GitHub Actions uses the runner's CPU count. Run one profile at a time in a local checkout because they share the generated headers and UI package. The pinned WLED pre-build hook installs the npm dependencies and rebuilds updated web assets. Keep the disposable checkout between builds to reuse generated assets and compiled objects.

The two tightest targets, `gd_c3_4m` and `gd_esp32_4m`, use link-time optimization (`-flto=2` with the SDK's `-fno-lto` removed). This can increase link time when editing a single file. To compare with the previous compiler behavior, remove both LTO options for that profile and rebuild. Always compare the final OTA file against the slot limit. PlatformIO's flash percentage can omit sections. GitHub Actions reports the verified file size and remaining slot space in each firmware job summary.

## Interface-only builds

For compatible changes confined to `web/sports.htm` or `web/glowdeck/index.htm`, `index.css`, `index.js`, `easy.css` and `easy.js`, select **ui-only** in the manual workflow or run

```sh
python3 tools/build.py --ui-only
python3 tools/check.py .build/WLED
```

This generates all eight board-specific packages under `dist/ui/` using Git, Python, Node and npm. PlatformIO is unnecessary. The helper builds the main page and compresses Sports once for every board. Each board still gets its own header and digest. This option does not publish a release or update firmware images. Use a full build for changes to shared `common.js`, `style.css`, recovery, firmware, or the UI contract. The manual workflow runs the common host tests. Only a full build checks the matching firmware and storage harness.

### Check the package on a controller

Open **/gd → Install from files** and select the **.gdu** for your board. Check the **Board** and **Size** rows before installing. These screenshots use simulated controller data and release filenames. Local builds use shorter names such as `gd_c3_4m.gdu`.

| Correct package | Wrong package |
| --- | --- |
| <img src="docs/images/interface.png" width="310" alt="A C3 interface package passes the board and space checks. Install is enabled."> | <img src="docs/images/mismatch.png" width="310" alt="The S3 interface package does not match this C3. Install is disabled."> |
| The C3 package fits and **Install** is enabled. | The S3 package fits in storage, but the board differs. Choose the C3 build. |

### Browser checks

With Playwright and Chromium available, use these checks after the UI build. Set `CHROMIUM` to the installed browser path if needed.

```sh
node tests/gdu.cjs dist/ui/gd_esp32_4m.gdu
node tests/gdu.cjs dist/ui/gd_c3_4m.gdu
node tests/easy.cjs
node tests/files.cjs
node tests/palettes.cjs
node tests/segments.cjs
node tests/effects.cjs
node tests/save.cjs
node tests/controllers.cjs
node tests/schedules.cjs
node tests/dashboard.cjs
node tests/sound.cjs
node tests/recovery.cjs dist/ui/gd_c3_4m.gdu
node --test pwa/test.cjs
```

`index.htm` holds the screens and `easy.js` and `easy.css` run them. `index.js` keeps the controller state and talks to WLED. All scripts end up in one scope in the package, so code that runs while the page loads can only use what is declared above it. Run `tests/gdu.cjs` against the package, not only the source tests.

A package may be at most 148 KB (`LIMIT` in `tools/ui_package.py`; the build stops above it). That is what a full 4 MB controller can hold beside its scenes, configuration and the space kept for presets. The firmware itself accepts up to 160 KB. `tools/pack_main.cjs` shortens the main screen's top-level names after WLED's bundler runs. Names used in strings, HTML or as `window.name` are kept.

The package tests exercise both compressed pages using simulated controller responses. Set `WEBKIT=1` for `tests/gdu.cjs` to run the touch checks in Playwright WebKit. The [HTTPS companion](pwa/README.md) runs separately from the firmware. Its test uses OpenSSL to create a temporary certificate.

## Automatic release builds

The release workflow sets `GD_VERSION` to the release tag (a leading `v` is dropped), so the firmware and `.gdu` report the release they came from. Controllers compare that with the latest release when they check GitHub for updates at /gd. Local builds use the version in `library.json`. Manual usermod integration without `tools/build.py` reports `dev`. Builds check `GD_REPO` (in GitHub Actions, the repository running the workflow) for updates, and fall back to `ggrant111/wled-glowdeck`. Set `GD_REPO=owner/name` to build a fork that updates from its own releases.

Publishing a GitHub release or prerelease from a commit containing `.github/workflows/release.yml` starts the **Release firmware** workflow. It builds the two SuperMini profiles, original ESP32 4 MB and 8 MB, ESP32-S3 4 MB and 8 MB, S3 N8R8 and S3 N16R8. Each job checks both images and exercises its board-specific filesystem installer. The C3 job also runs the common C++ suites against the pinned WLED headers. Once all eight pass, GitHub attaches 24 versioned files and `SHA256SUMS.txt` covering all 24. The controller discovers the tag through the latest checksum file and uses board-only names for older releases without versioned entries. Filenames use a single leading `v` before the version, including prerelease suffixes (for example `gd_c3_4m_v2.11.0-beta.1.ota.bin`). Pull requests use `v0.0.0-pr.1` for the packaging check only. The downloads appear after the jobs finish. For stable releases only, the workflow then replaces the `update-files` branch with a single commit holding `latest.json` (the tag and each board's `.gdu` size) and the 16 versioned `.ota.bin` and `.gdu` files plus 16 board-only copies for older browser updaters with their own `SHA256SUMS.txt` under a folder named after the tag. The /gd page on original ESP32 boards without PSRAM downloads from there through raw.githubusercontent.com, which, unlike release downloads, a web page may read. The branch only ever holds the latest release. Do not commit to it.

Prepare new tags from the intended code revision. Leave the generated filenames free. The workflow never replaces existing downloads. When a pull request changes the workflow, the same build and packaging jobs run with read-only access and publishing is skipped. The manual **GlowDeck firmware** workflow remains available for a single profile.

## Filesystem UI

Use `tools/build.py` for the filesystem edition. Manual usermod integration alone keeps the embedded Sports dashboard and skips the installer. The helper patches the disposable server, generates a board-specific recovery header and packs the WLED main page and compact Sports page. Each .gdu contains an eight-byte ABI tag, two 24-byte NUL-padded fields for profile and version, two little-endian uint32 lengths, both gzip streams and a SHA-256 trailer. Change the ABI tag in the packer, firmware and recovery page together if incompatible APIs are introduced.

Run the storage tests on Linux with OpenSSL development headers after building a profile.

```sh
g++ -std=c++17 -Itests/fsui -I.build/WLED/wled00 tests/fsui/test.cpp -lcrypto -o /tmp/gd-store-test
/tmp/gd-store-test .build/WLED/glowdeck.gdu
```

With Playwright and Chromium installed, run `node tests/recovery.cjs .build/WLED/glowdeck.gdu` to check the mobile installer against a simulated controller.

The test uses in-memory storage. On a spare board, verify first install, a second install that removes the replaced package, interrupted upload, restart and continued preset access before deploying broadly.

## Existing WLED checkout or complete source bundle

The complete WLED source bundle includes the usermod and the build profiles in place. For manual integration, use the same WLED revision. Copy `src/` and `library.json` into `usermods/GlowDeck/`, preserving the src subfolder. Merge the sections in `platformio_override.ini` into the WLED root's override file. The module self-registers. There is no need to modify the core usermod list.

Keep the pioarduino platform setting. The default platform for this revision omits TLS functionality required by the feed client. WLED has changed its usermod interface across releases. Older WLED releases may require porting.

The standalone helper applies `patches/wled-architectural-fx.patch`, `patches/wled-layered-fx.patch`, `patches/wled-scene-fx.patch`, then `patches/wled-roofline-fx.patch` automatically, including when updating an already patched checkout. For a manual build, apply these in that order before compiling with a supplied profile. Together they register IDs 223–236, including custom scene ID 232. The compact profiles alias 14 overlapping stock effects at their existing IDs; see [the compatibility mappings](docs/layered-fx.md#compact-legacy-effect-library).

The standalone helper applies `patches/wled-lwip-dns.patch` to the pinned build automatically. For a manual build, copy the patch to the WLED root and run `git apply wled-lwip-dns.patch` once before compiling. This protects WLED's asynchronous DNS lookup with the lwIP core lock required by the ESP32 SDK. Without it, saving a time server hostname can restart the controller before the setting is written.

From the complete WLED tree, an example build and check is

```sh
npm ci
npm run build
pio run -e gd_s3_n8r8 -j 2
python3 usermods/GlowDeck/tools/verify.py . gd_s3_n8r8
python3 usermods/GlowDeck/tools/check.py .
```

The outputs under `.pio/build/gd_s3_n8r8/` are `firmware.factory.bin` for USB and `firmware.bin` for OTA. Choose the correct file for the installation method described in README. Generic WLED updates replace custom firmware and can remove GlowDeck.

## Tests and editing

- The DNS regression test compiles the WLED checkout's actual `asyncDNS.h` with a mock network stack. It checks cached answers, asynchronous callbacks and lookup errors with and without a caller-held lock. Use the patched checkout for this test.

- The screenshot in the package shows simulated game data. The phone dashboard uses only WLED's local endpoints. After changing `web/sports.htm`, regenerate the flash copy with `python3 tools/embed.py`. The build helper does this automatically.
- `python3 tools/check.py PATH_TO_WLED` runs the parser, game engine, lighting and controller suites using a host C++17 compiler and WLED's bundled ArduinoJson. The suites include malformed or partial replies, PP and PK confirmation, stopped clocks, goal corrections, delay queues, network loss, busy JSON locks, late replies after Stop, snapshot round trips and the 32-bit millisecond rollover. There are no external API calls during these tests.
- Optional dashboard tests use Node and Playwright. From the standalone source directory install Playwright with `npm install --no-save --package-lock=false playwright`, install its browser with `npx playwright install chromium` and run `node tests/dashboard.cjs`. Set the CHROMIUM environment variable to use another installed Chromium binary. Tests use fake WLED endpoints, check controls and resizing and block external HTTP requests.
- To replay an NHL capture, compile `g++ -std=c++11 tests/parser.cpp -o /tmp/gd-parser`, then run `/tmp/gd-parser score.json landing.json WSH` with the scoreboard and matching landing responses. Strength codes 0–3 are unclear, even, power play and penalty kill.
- `tools/verify.py` checks ESP image digests, target chip ID, flash capacity, partition checksum and sizes, both app slots, the merged bootloader and application, the recovery page, external UI package and absence of both full pages in the app and the NHL endpoint. These checks cannot confirm a controller's existing flash layout or its physical LEDs.

## How the controller works

The main WLED loop applies lights, remembers the original scene in RAM and processes commands. It publishes a fixed-size status copy for web requests. One temporary FreeRTOS task handles each HTTPS request. A streaming parser reads chunks and skips unrelated fields instead of allocating a full scoreboard or play-by-play document. The client uses the ESP-IDF certificate bundle. Automatic redirects are disabled. For a /now lookup it accepts a single date substitution for the same NHL path. It constructs the target itself and closes each connection before the next. NHL discovery reads only the team's seven-day club schedule; ESPN reads the league's daily scoreboard only on a scan after arming, a team change, a manual refresh or repeated failures, and otherwise the team endpoint and the followed event. The SDK validates the certificate chain and hostname. In the supplied Arduino SDK, the mbedTLS build flag for certificate validity-date checks is off. Enabling NTP satisfies the application's clock requirement but cannot enable that SDK feature. It requests uncompressed responses up to 512 KiB. A 12 KiB task stack and TLS buffers are needed during requests. The preflight thresholds of 60,000 bytes free heap and an 18,000-byte block cannot guarantee enough internal RAM for a TLS handshake.

Persistent settings live in the `glowdeck` NVS namespace under `sports_v2`. Only an explicit Save writes them. The last six events, in-flight commands, delayed events and the lighting snapshot are volatile. No physical pins are reserved by the usermod.

The 2.2 settings preserve the original 18-byte prefix and the 2.0.1 layout with four six-byte IPv4 and length slots. The extended record adds receiver names, MAC addresses and the team-color preference. Old settings load with team colors enabled and no stored identities. Detect and save the receivers to retain their identities after restart.

During ordinary live play, the optional `matchup` scene paints the primary's existing pixel buffer through WLED's overlay hook. The away half comes first and the home half gets any odd pixel. The scene uses a secondary color to distinguish identical primaries. It follows TV delay, yields to game events and stays local to the primary.

At each event change, including an individual cyan test or restoration, the primary reads `GET /json/si` on each selected local IP, then sends `POST /json/state` on port 80. Each POST sets `udpn.nn` to suppress WLED sync notifications for that request and requires a successful JSON acknowledgment. The sender never follows redirects. The WLED loop owns the JSON lock and per-receiver snapshots. A short-lived FreeRTOS worker with a 6 KiB stack handles one exchange at a time, reusing one 10 KiB buffer for a read/write pair. GlowDeck serializes receiver exchanges with NHL requests.

The first read captures power, brightness, preset metadata and the segment fields that change, including RGBW colors. Only explicit segment IDs and scene fields go back. The receiver keeps its own layout. More than 12 active segments, a different MAC, incompatible state or an oversized reply prevents the write. The primary retries an event up to twice and a restore up to five times with exponential backoff. Stop cancels unsent effects. A POST that lost its acknowledgment still gets a restore attempt. If a restore fails permanently, the dashboard reports the error and affected IP. Snapshots are RAM-only. A primary reset requires manual recovery on affected receivers.

## Local API

Read `GET /json/info` and inspect its `glowdeck` object. Send JSON to `POST /json/state`. Check the next status read for completion or errors because commands are processed on the main loop. The shorter commands are

```json
{"glowdeck":{"cmd":"refresh"}}
```

```json
{"glowdeck":{"cmd":"stop"}}
```

A preview can include a team code, for example `{"glowdeck":{"cmd":"refresh","team":"UTA"}}`. A team change while stopped affects the in-memory selection only. The status includes `startUTC`, `http`, `updating`, `nodes`, `receiversActive`, `recovering`, `nodeError`, `nodeIP` (on failure), `colors`, `identifying` and `temporary`. The latter compares runtime settings against the last saved configuration. Send `{"glowdeck":{"cmd":"revert"}}` while stopped to reload saved settings and refresh the schedule.

For a five-second dim cyan test, send exactly one local receiver and a brightness limit of 1–255. The test caps brightness at 48, reports the target IP in `identifying` and leaves the local scene and receiver list unchanged. Stop cancels it early.

```json
{"glowdeck":{"cmd":"identify","limit":40,"nodes":[{"ip":"192.168.10.23","leds":120}]}}
```

Supply the complete configuration for `save`, `start` or `test`. The example shows a five-second power play test with all built-in effects.

```json
{"glowdeck":{"cmd":"test","team":"UTA","delay":20,"limit":100,"colors":true,"presets":[0,0,0,0,0,0,0,0,0,0,0,0],"event":"power"}}
```

Add `"nodes":[{"ip":"192.168.10.23","leds":120}]` inside `glowdeck` using your own receiver address. Each row accepts optional `leds` (1–65534, display only), `name` (31 bytes maximum) and `mac` (12 hexadecimal digits). Include all rows and `colors` on every Start, Save and group Test. Omitting the list selects only the primary. Omitting `colors` disables the live split for legacy API clients. Only Save persists the settings.

The browser reads the primary's `/json/nodes` and queries local receivers via `/json/info`, `/json/cfg` and, for mapped displays, `/json/state`. It checks identity when a MAC is available and asks before applying a new IP. It derives the output span from the largest `start + len` in `hw.led.ins`. A matrix's logical dimensions can exceed this span. Detection never writes to receivers. The firmware verifies stored MAC addresses before writing, even with the browser closed. An IP-only entry uses the first valid MAC for that event and checks it again on subsequent changes and restore.

The `event` key is only needed for a test. Preset positions and event keys follow this order

```text
pregame start goal against power kill intermission period overtime shootout win loss
```

## First hardware test

<img src="docs/images/sports-desktop.png" width="640" alt="Sports dashboard monitoring Utah versus Calgary with game events and two connected WLED lights">

*Example from the browser tests with simulated game data. On hardware, check for **Monitoring** under **Game lights** and confirm that the physical strip responds to **Test lights**.*

1. Confirm USB recovery is available. Back up, install and set the correct pins, LED type, current limit and NTP. Verify that WLED responds and shows a sensible time.
   Check `uptime` in `/json/info` before and after enabling NTP with a hostname and pressing Save. Verify uptime keeps increasing, the box stays checked on reload and the controller still synchronizes after a manual restart.
2. Start with a short strip or a low brightness limit. Run the five-second power play test, then a goal test using a known scene preset. Confirm that brightness, power and selected segments return to their prior values. Try Stop during the preview.
   Verify each receiver's detected count and individual test. Include a mapped display, then test all receivers together. Verify no receiver writes during schedule preview, one JSON scene change per event per receiver, and no repeated writes while holding a power play. Disconnect one receiver during Stop, reconnect during backoff and confirm it restores without affecting the others.
3. Refresh NHL status and check free heap and uptime in /json/info before and after repeated requests. Confirm that a live game updates the score, clock and event log with the phone closed.
4. During live play, verify away and home colors on the primary only. Check that an advantage lasts through a stoppage longer than 12 seconds and resumes after a goal if still in effect. Confirm the split returns at even strength after your TV delay. Repeat with team colors disabled and verify the original scene returns.
5. Check the two-minute data-loss safety release and recovery. Stop while an update is under way, then confirm no late lighting change. Restart the controller and confirm saved settings survive with monitoring off.
6. With monitoring stopped, change one option and run a group test. Confirm Temporary survives a page refresh, Revert recovers the saved values, and a saved receiver that moves to another discoverable IP requires confirmation before use.

If reporting a problem, record the board marking, profile, WLED version, free heap, team, game ID, game clock and displayed error. Keep private network credentials and complete configuration backups out of public reports.
For manual builds copy the four files in web/glowdeck/ into wled00/data/ before bundling WLED. These files incorporate the UI theme and palette sheet and replace the former wled-ui-theme.patch step.

`tools/build.py` replaces WLED's welcome and 404 pages with `web/wled/` and renames a few WLED titles and buttons (see `WLED_TEXT`). `tools/ui_package.py` sets the default access point to `GlowDeck-AP` with the password `glowdeck` (see `BRAND`). Each change must match the pinned WLED source exactly once, so a WLED update that moves them stops the build. At startup the usermod also renames WLED's untouched defaults for the AP name and password, device name and mDNS name.

GlowDeck removes the upstream upgrade survey (`version-info.json` prompt) from its interface on every board. This does not change OTA installation.

The filesystem package uses WLED's pinned HTML minifier and Zopfli dependencies for the copy of the Sports page in the disposable checkout. The original page is preserved for manual builds. The verifier regenerates the compact version for comparison. Run `node tests/preview.cjs` to check the 1D browser previews. After a build, run `node tests/segments.cjs .build/WLED` to drive the Segments page against a simulated controller. It uses `iro.js` and `rangetouch.js` from that checkout and checks dragging, Undo, the drawer, Apply, Auto Setup, Identify cleanup, bulk power, warnings, templates and the 2D fallback. `node tests/compact.cjs .build/WLED` checks that the controller card shrinks as soon as a tab scrolls, on phones, desktop and the wide layout. `node tests/drawers.cjs .build/WLED` checks the Effect and Segments drawers on the Colors tab. `node tests/effects.cjs .build/WLED` checks the Effects rows, chips, search and badges, and the palette swatches on quick presets. `node tests/save.cjs .build/WLED` checks Save as preset on Colors: new and updated presets, options, quick-load labels and a full preset list. `node tests/quickrow.cjs .build/WLED` checks that the quick preset row scrolls with arrows and the wheel, fades its cut-off edges and keeps the loaded preset in view. Distinct frames test coverage and motion, not exact agreement with firmware timing, live audio or user colors.
