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

The optional GitHub Actions workflow expects the contents of this folder at the repository root. Select **Actions → GlowDeck firmware → Run workflow** and choose one profile. It builds and tests the selected profile, then makes the two binaries available as a workflow artifact. It does not publish a release. Existing projects can place these files in a subdirectory and adjust the workflow's working directory and artifact path.

## Automatic release builds

Publishing a GitHub release or prerelease from a commit containing `.github/workflows/release.yml` starts the **Release firmware** workflow. It builds the two SuperMini profiles, original ESP32 4 MB, ESP32-S3 4 MB, S3 N8R8 and S3 N16R8. Each job checks both images and runs the host tests. Once all six pass, GitHub attaches 12 binaries and `SHA256SUMS.txt` to the triggering release. The downloads appear after the jobs finish.

Prepare new tags from the intended code revision. Leave the generated filenames free. The workflow never replaces existing downloads. When a pull request changes the workflow, the same build and packaging jobs run with read-only access and publishing is skipped. The manual **GlowDeck firmware** workflow remains available for a single profile.

## Existing WLED checkout or complete source bundle

The complete WLED source bundle includes the usermod and the build profiles in place. For manual integration, use the same WLED revision. Copy `src/` and `library.json` into `usermods/GlowDeck/`, preserving the src subfolder. Merge the sections in `platformio_override.ini` into the WLED root's override file. The module self-registers. There is no need to modify the core usermod list.

Keep the pioarduino platform setting. The default platform for this revision omits TLS functionality required by the feed client. WLED has changed its usermod interface across releases. Older WLED releases may require porting.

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
- `tools/verify.py` checks ESP image digests, target chip ID, flash capacity, partition checksum and sizes, both app slots, the merged bootloader and application, the embedded compressed dashboard and the NHL endpoint. These checks cannot confirm a controller's existing flash layout or its physical LEDs.

## How the controller works

The main WLED loop applies lights, remembers the original scene in RAM and processes commands. It publishes a fixed-size status copy for web requests. One temporary FreeRTOS task handles each HTTPS request. A streaming parser reads chunks and skips unrelated fields instead of allocating a full scoreboard or play-by-play document. The client uses the ESP-IDF certificate bundle. Automatic redirects are disabled. For a /now lookup it accepts a single date substitution for the same NHL path. It constructs the target itself and closes each connection before the next. Only an empty team result on a valid scoreboard triggers the seven-day club schedule lookup. The SDK validates the certificate chain and hostname. In the supplied Arduino SDK, the mbedTLS build flag for certificate validity-date checks is off. Enabling NTP satisfies the application's clock requirement but cannot enable that SDK feature. It requests uncompressed responses up to 512 KiB. A 12 KiB task stack and TLS buffers are needed during requests. The preflight thresholds of 60,000 bytes free heap and an 18,000-byte block cannot guarantee enough internal RAM for a TLS handshake.

Persistent settings live in the `glowdeck` NVS namespace under `sports_v2`. Only an explicit Save writes them. The last six events, in-flight commands, delayed events and the lighting snapshot are volatile. No physical pins are reserved by the usermod.

Each opt-in receiver adds a six-byte IPv4 and length record. The original 18-byte settings are still read with zero receivers. The primary reads rendered pixels during active effects and sends WLED DNRGB packets to the configured local IPv4 addresses on the primary UDP port. It starts at most 12 frames per second, sends up to 480 pixels per packet and spreads data packets over loop iterations. A dedicated socket uses a single transmit buffer. A zero-timeout packet releases each receiver when the effect ends. A two-second timeout covers packet loss. Receivers do not need matching presets.

## Local API

Read `GET /json/info` and inspect its `glowdeck` object. Send JSON to `POST /json/state`. Check the next status read for completion or errors because commands are processed on the main loop. The shorter commands are

```json
{"glowdeck":{"cmd":"refresh"}}
```

```json
{"glowdeck":{"cmd":"stop"}}
```

A preview can include a team code, for example `{"glowdeck":{"cmd":"refresh","team":"UTA"}}`. A team change while stopped affects the in-memory selection only. The status includes `startUTC`, `http`, `updating`, `nodes`, `port`, `streaming` and `nodeError`. The node picker uses WLED's local `GET /json/nodes`.

Supply the complete configuration for `save`, `start` or `test`. The example shows a five-second power play test with all built-in effects.

```json
{"glowdeck":{"cmd":"test","team":"UTA","delay":20,"limit":100,"presets":[0,0,0,0,0,0,0,0,0,0,0,0],"event":"power"}}
```

For a group test, add `"nodes":[{"ip":"192.168.1.21","leds":120}]` inside `glowdeck` using your own receiver address. An omitted or empty list selects only the primary. Include the full list on each Start, Save and Test command. The dashboard does this automatically.

The `event` key is only needed for a test. Preset positions and event keys follow this order

```text
pregame start goal against power kill intermission period overtime shootout win loss
```

## First hardware test

1. Confirm USB recovery is available. Back up, install and set the correct pins, LED type, current limit and NTP. Verify that WLED responds and shows a sensible time.
   Check `uptime` in `/json/info` before and after enabling NTP with a hostname and pressing Save. Verify uptime keeps increasing, the box stays checked on reload and the controller still synchronizes after a manual restart.
2. Start with a short strip or a low brightness limit. Run the five-second power play test, then a goal test using a known scene preset. Confirm that brightness, power and selected segments return to their prior values. Try Stop during the preview.
   With sharing enabled, test receivers of different lengths. Verify a distinct idle scene on each, no packets during preview, the same TV delay on all strips and automatic recovery after disconnecting the sender.
3. Refresh NHL status and check free heap and uptime in /json/info before and after repeated requests. Confirm that a live game updates the score, clock and event log with the phone closed.
4. During a real advantage, verify that a stoppage longer than 12 seconds keeps the effect. Check that a goal during a continuing advantage returns to the correct held scene. Check for restoration after confirmed even strength plus your TV delay.
5. Check the two-minute data-loss safety release and recovery. Stop while an update is under way, then confirm no late lighting change. Restart the controller and confirm saved settings survive with monitoring off.

If reporting a problem, record the board marking, profile, WLED version, free heap, team, game ID, game clock and displayed error. Keep private network credentials and complete configuration backups out of public reports.
