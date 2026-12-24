# GlowDeck reference guide

[Quick start](README.md) · [Boards](#1-match-the-controller) · [USB installation](#2-install-once) · [Updates](#update-from-github) · [Controls](#using-glowdeck) · [Sports](#3-start-game-lights) · [Troubleshooting](#troubleshooting-and-testing)

This is a **preview build** based on [WLED 17.0.0-devV5 at c9fca5cb](https://github.com/wled/WLED/tree/c9fca5cb4be5200188babacb08d675ba0ff18340). It is a native firmware extension. Uploading an HTML file to WLED's file manager cannot install it. Host simulations and image verification do not prove operation on a physical controller. Test on a spare device first.

## Download

Get ready-made files from the **Assets** list on the [latest release](https://github.com/ggrant111/wled-glowdeck/releases/latest). Each board has three versioned downloads. For example, release `v2.11.0` includes `gd_c3_4m_v2.11.0.factory.bin`, `gd_c3_4m_v2.11.0.ota.bin` and `gd_c3_4m_v2.11.0.gdu` for the C3. Older controllers that cannot find these files automatically need a one-time manual update. Download the matching `.ota.bin` and `.gdu` and select both at **/gd**. If an older installer rejects a filename, remove the version suffix locally (for example, `gd_c3_4m.ota.bin`). Find yours in the [board table](#1-match-the-controller); for example, an ESP32-C3 SuperMini uses `gd_c3_4m`.

| File | What it is | Where it goes |
| --- | --- | --- |
| `<profile>_v<version>.ota.bin` | Firmware update. Keeps your settings. | GlowDeck **/gd** (or WLED **/update**) |
| `<profile>_v<version>.factory.bin` | Full USB image, for a first install or a partition layout change. Can erase settings. | USB flash tool at offset 0x0, see [Install once](#2-install-once) |
| `<profile>_v<version>.gdu` | GlowDeck interface: main screen and Sports. | GlowDeck **/gd** |

`SHA256SUMS.txt` lists a checksum for every file. At **/gd** you can choose the `.ota.bin` and the `.gdu` together: the firmware installs first, and after the restart the page installs the interface. Keep the page open until it finishes. The page shows your board's profile name at the top. When a release changes only the interface, installing the new `.gdu` is enough.

Once a controller runs a release that includes **Update from GitHub**, you no longer need to download files by hand. See [Update from GitHub](#update-from-github).

## 1. Match the controller

Open `http://<controller-IP>/json/info` in the existing WLED installation. Look for `arch`, `flash` in MB and, when present, `psrSz` in MB. Check the module marking and manufacturer documentation as well. Older firmware can omit these fields. A missing PSRAM field does not identify the hardware. The JSON cannot reliably tell you the installed partition layout or memory interface.

| Build profile | Chip | Flash | Memory setup | App slot |
| --- | --- | ---: | --- | ---: |
| `gd_s3_supermini_4m` | ESP32-S3 SuperMini **S3FH4R2** | 4 MB | QIO flash, 2 MB quad PSRAM | 1,900,544 B |
| `gd_s3_4m` | ESP32-S3 | 4 MB | QIO flash, PSRAM disabled | 1,900,544 B |
| `gd_s3_8m` | ESP32-S3 | 8 MB | QIO flash, PSRAM disabled | 2,097,152 B |
| `gd_s3_n8r8` | ESP32-S3 N8R8 | 8 MB | QIO flash, 8 MB octal PSRAM | 2,097,152 B |
| `gd_s3_n16r8` | ESP32-S3 N16R8 | 16 MB | QIO flash, 8 MB octal PSRAM | 3,145,728 B |
| `gd_esp32_4m` | Original ESP32, e.g. WROOM-32 | 4 MB | DIO, PSRAM disabled | 1,900,544 B |
| `gd_esp32_8m` | Original ESP32 | 8 MB | Generic esp32dev_8M, PSRAM disabled | 2,097,152 B |
| `gd_c3_4m` | ESP32-C3 | 4 MB | DevKitM-1, DIO, USB CDC | 1,900,544 B |

**SuperMini owners** — sellers use the same name for two incompatible chips. Confirm the chip marking or check it over USB. The following command reads the chip type, features and detected flash size with esptool 5. It does not write firmware.

```sh
python3 -m esptool flash-id
```

Connect one board with a USB data cable and disconnect any external power first. If the board does not appear, hold BOOT, tap RESET and release BOOT.

- For **ESP32-S3FH4R2**, use `gd_s3_supermini_4m`. This chip has 4 MB of flash and 2 MB of quad PSRAM. Check for `psrSz` of 2 at `/json/info` after installation.
- For **ESP32-C3 with 4 MB flash**, use `gd_c3_4m` with DIO flash and USB CDC. A C3 has no GPIO48.
- If the detected chip or memory layout differs from these profiles, check the module documentation before flashing. Choose the actual strip data pin in LED Preferences. An onboard status LED and an external strip may be wired to different pins.

Check the available files under **Assets** on the release page. Never substitute a different chip, flash size, PSRAM type or flash mode. These generic builds do not include board-specific pin maps, Ethernet, relay setup or vendor extensions. For a specialized controller, integrate GlowDeck into the vendor's matching WLED environment.

- All profiles use WLED's optional pioarduino 55.03.39 platform with the ESP-IDF HTTPS client and certificate bundle. WLED's Audio Reactive usermod is included on the original ESP32 (4 MB and 8 MB) and the 8 MB and 16 MB S3 profiles, but not on the C3, `gd_s3_4m` or the S3 SuperMini, where flash is too tight.
- 4 MB and 8 MB builds trim infrared, Alexa, Hue sync, Loxone, MQTT and DMX input. The 4 MB builds also trim PixelForge, 2D effects and 2D particle effects. `gd_esp32_4m` and `gd_c3_4m` keep the 1D particle (PS) effects; `gd_s3_4m` and the S3 SuperMini trim them too. Keep a backup of presets that depend on these features.
- **Audio Reactive** is off until you enable it under Config → Usermods → AudioReactive. Choose a microphone type and pins to use a local mic. To follow another WLED controller's audio without a microphone, choose the microphone type **None - network receive only**, set Sync mode to **Receive** and use the same sync port as the sender, then reboot. When enabled it runs an audio task that takes roughly 15–25 KB of RAM. On boards without PSRAM, check `freeheap` in /json/info during a live game; Sports needs memory for HTTPS. Without Audio Reactive, the ♪ and ♫ effects run on WLED's simulated beat. A GlowDeck speaker can share the board with an I2S microphone on the S3 and original ESP32; see the [speaker wiring guide](docs/SOUND.md).
- The C3 profile also disables GIF playback, ESP-NOW, and serial lighting protocols including Adalight. WebSockets are enabled for WLED Native. With the app connected, check for a positive `ws` count at `/json/info`. The main interface uses GlowDeck branding. The WLED base is still a preview. The sports dashboard uses HTTP. Check the final image size with the included verifier because PlatformIO's size summary can exclude sections that are present in the actual file.
- **4 MB boards require WLED's larger app partition layout.** The stock 1.5 MiB OTA slots are too small. Each slot in `WLED_ESP32_4MB_256KB_FS.csv` is 0x1D0000 bytes, leaving a 256 KiB filesystem. Check that your presets, configuration and custom files will fit. Changing layouts requires USB.
- The 8 MB and 16 MB profiles use WLED's `WLED_ESP32_8MB.csv` and `WLED_ESP32_16MB_9MB_FS.csv` respectively. Support for ESP8266, 2 MB boards, octal flash and other ESP32 variants is outside this release.

## 2. Install once

**Back up first.** Under WLED → Config → Security & Updates → Backup & Restore, download both presets and configuration. Save custom files and your Wi-Fi details separately. Record LED pins, relay settings, LED count and current limit. Keep the original board firmware and a USB recovery method available. Secure Boot or flash-encrypted hardware needs the vendor's install process.

### New board or changed partition layout

Use a matching **.factory.bin** over USB. This merged image includes the bootloader, partition table, OTA selection and app. Writing it can erase network credentials, other settings and presets. Use the board's recommended USB flash tool in full image mode at offset **0x0**. With Espressif esptool 5 and a suitable USB data cable, an example for an S3 N8R8 on Linux is

```sh
python3 -m pip install "esptool>=5,<6"
python3 -m esptool --port /dev/ttyACM0 flash-id
python3 -m esptool --port /dev/ttyACM0 write-flash 0x0 gd_s3_n8r8_v2.11.0.factory.bin
```

Replace the port and example filename with your own. On Windows, use `py` in place of `python3` and the COM port from Device Manager (for example, `COM5`) in place of `/dev/ttyACM0`. Stop if the detected flash size or chip differs. A previously used board with a different layout may need a full erase using the manufacturer's directions after backup. Without saved Wi-Fi, the controller opens its own **GlowDeck-AP** network (password `glowdeck`). Join it and the welcome page opens, or browse to `http://4.3.2.1`. Choose **WiFi settings**, save your network, reconnect to your home Wi-Fi and open the controller at `http://glowdeck-XXXXXX.local` (shown under mDNS address) or its IP address. Then verify the LED configuration and restore compatible presets and settings.

Controllers that still use WLED's default names are renamed when GlowDeck firmware starts. The setup network `WLED-AP` becomes `GlowDeck-AP`, its default password `wled1234` becomes `glowdeck`, and the device name `WLED` becomes `GlowDeck`. A controller that has never saved its own network name answers at `glowdeck-XXXXXX.local`. Names and an AP password you chose are kept. Restoring a backup configuration brings back the names it holds. A replacement partition table can make previous files inaccessible.

### Existing compatible installation

Only if the chip, memory configuration, bootloader and installed partition layout already match, install the corresponding **.ota.bin** at **/gd** (or WLED's **/update** page). OTA preserves the current partition table. Never put a factory image into /update, and never write an OTA image at offset zero. If unsure about the layout, use the documented USB process after backup.

**Upgrading from GlowDeck 2.0 through 2.1** — Stop monitoring and record your Sports settings separately from WLED's backup. Update only the primary. Version 2.2 reads the earlier team, delay, brightness limit, presets and any saved receiver addresses and lengths. Reopen **/sports**, check the new **Team colors** option, then run **Detect** and **Test 5s** for each receiver before saving. Earlier firmware may not read settings saved by 2.2.

## Install the interface after flashing

Back up configuration, presets, LED maps and other custom files first. Follow the firmware instructions above for **one** matching image. The existing partition layout stays the same for OTA.

1. After reboot, connect to the controller's local network. Open `http://<controller-IP>/gd` in a browser and unlock WLED settings if needed.
2. Choose the **.gdu** for the displayed board, for example `gd_c3_4m_v2.11.0.gdu`. Tap **Install**, then **Open GlowDeck**. Check Effects and Sports. Use only trusted builds. The SHA-256 check detects damage and does not authenticate the publisher.
3. For compatible UI-only changes repeat step 2 at **/gd**. This updates the main screen and Sports together. Firmware changes still need an app update. The controller keeps only the installed interface. During an update the current one keeps working until the new package is received and verified, then it is replaced and deleted. A failed or interrupted upload leaves the current interface in place. If there is not room for both, the current interface is deleted first, once the new package's header shows it is built for this board and fits. A failed upload then leaves the recovery page at **/gd**, where you can try again. Firmware and lighting settings are not affected. To go back to an older interface, install its .gdu. Firmware from before this change kept a second copy for rollback. The first boot after updating the firmware deletes that copy to free space.

If the UI is missing or damaged, reopen **/gd** directly. It installs firmware and the interface. The **Updates** button on the main screen opens it. Settings remain available at **/settings**, and WLED's own **/update** page is still there for bootloader updates. If storage is low, back up and remove unused custom files. Do not format LittleFS or upload a filesystem image. The updater reserves at least 48 KiB or the presets file size plus 16 KiB, whichever is larger. An update fits if the package fits in the free space plus the space of the installed interface. Firmware from before this change also needs room for both at once, so install the firmware update first; that firmware may refuse a larger .gdu.

The WLED settings, update and file pages use the GlowDeck header and colors from `web/glowdeck/style.css` and `web/glowdeck/common.js`. Colors, text sizes and corner radii come from `web/tokens.css`, which the main screen, Sports and these pages share: edit that file, run `python tools/tokens.py` to copy it into each page, then `python tools/embed.py` for the Sports page built into the firmware. `tools/check.py` fails if a copy is out of date. They are built into the firmware rather than the .gdu, so changes to them need a firmware update. On these pages each setting sits on its own row with the label on the left: text fields stack under their label on phones, and screens 768 px and wider show labels and fields in two columns. The settings menu shows an icon and a short description for each page, and an **Unsaved changes** marker appears next to Save once you edit a field.

At **/gd**, Install stays disabled until you choose files. For a `.gdu` the page shows its name, size against the free space, the board it was built for and its version. For firmware it shows the name, size and the board in the file name. It refuses `.factory.bin` files, firmware named for another board and firmware while OTA updates are locked. WLED checks the firmware's compatibility data before writing it.

### Installing both files together

Select the **.ota.bin** and **.gdu** from the same release. Check both **Board** rows before tapping **Install**. Leave the page open through the restart.

<img src="docs/images/pair.png" width="340" alt="Two files selected. Both firmware and interface match the C3 controller.">

*Simulated C3 controller. The two green checks confirm that both files match the board.*

## Update from GitHub

Open `http://<controller-IP>/gd` and unlock WLED settings if needed. The page asks the controller to check the latest GitHub release for its board. On most boards the controller connects to GitHub itself and the browser downloads nothing. The original ESP32 without PSRAM (`gd_esp32_4m`, `gd_esp32_8m`) has too little memory left for a secure connection, so on those the /gd page downloads the files from GitHub in the browser instead. See [Original ESP32](#original-esp32-the-browser-downloads). Nothing is installed until you tap a button:

- **Update firmware and interface to X** appears when the release has newer firmware. The controller downloads `SHA256SUMS.txt`, `<board>_v<version>.ota.bin` and `<board>_v<version>.gdu` from the same release. It writes the firmware to the idle update slot and checks it against the checksum file and WLED's own compatibility check. Then it installs the interface the same way as an upload. Only when both pass does it switch to the new firmware and restart. If any step fails, the running firmware stays active. The lights and Audio Reactive pause while files download. Settings are kept. If the controller runs short of memory for a secure connection, it restarts once and continues the download on its own; keep /gd open.
- **Install interface X** appears when the firmware already matches the release and only the interface differs.

### Original ESP32: the browser downloads

On an original ESP32 without PSRAM, WLED and GlowDeck leave about 55 KiB of usable memory. A secure connection to GitHub needs its two 16.7 KiB buffers and then more again to check the certificate, so downloads on the controller fail with out-of-memory errors even with Audio Reactive off. Instead, the phone or computer showing /gd does the download. It reads the latest release from the repository's `update-files` branch at raw.githubusercontent.com, because GitHub's release downloads cannot be read by a web page. It checks each file against the release's `SHA256SUMS.txt`, then installs them exactly like **Install from files**: firmware first, then after the restart the interface. Keep the page open until GlowDeck opens. The phone or computer needs internet access, so this does not work while it is connected to the GlowDeck access point.

When the update finishes, the page opens the GlowDeck controls by itself. Installs under **Install from files** do the same.

If an update from GitHub fails, the page shows the error and download links for this board's files from the same release. Download them to your phone or computer, then choose both under **Install from files**. If the firmware is larger than the controller's update slot, the page links the `.factory.bin` USB image instead. This happens on boards first installed with stock WLED, which uses smaller app slots on 4 MB. Flash that image over USB once, as described in [Install once](#2-install-once). After that, updates from GitHub work.

Requirements: internet access and, for firmware, OTA updates unlocked under **Settings → Security**. Downloads go only to github.com and GitHub's download hosts, over verified HTTPS. Prereleases are not offered. GlowDeck builds turn on WLED's NTP time sync by default. If NTP is off, an update turns it on and waits briefly for the clock. Right after a release is published its files take a few minutes to appear, so the check reports them as missing until then. Manual installs at **/update** and **/gd** keep working, for example on a network without internet.

**Storage on 4 MB boards.** The filesystem holds 256 KB. Updates keep 48 KB free, or the presets file size plus 16 KB if that is larger, because WLED needs that much room to add presets. A large `presets.json` can leave too little room for the interface:

- **Presets storage** on **/gd** appears when `presets.json` contains blank space. WLED leaves blank space behind when presets change and never shrinks the file. **Compact presets** removes that space and keeps every preset. The controller writes the compact copy next to the original and replaces the original only after reading the copy back. Download the backup first if you want one.
- If the interface fits only by using the space kept free for presets, **/gd** says so and asks before installing. Afterwards, WLED may refuse to save new presets until you compact presets or remove files.
- If it cannot fit even then, nothing is deleted and **/gd** says how much space is missing.

## Using GlowDeck

<img src="WLED-ui-example.png" width="290" alt="The Lights screen on a phone: strip preview, brightness and presets"> <img src="Dashboard-example.png" width="290" alt="GlowDeck Sports on a phone during a simulated power play">

Open the controller address. Four tabs hold everything, along the bottom on phones and down the side on larger screens:

- **Lights** — Power, brightness and your presets. The strip at the top previews your lights. Tap a zone on it to edit that zone, or **Edit look** to change them all. The line under the brightness slider names the loaded preset and says when you have changed it without saving. Tap the controller's name to switch controllers. **Manage** opens the full preset list for renaming, deleting and playlists.
- **Schedule** — **Turn off in** 30 minutes, 1 hour or 2 hours, and schedules that repeat.
- **Sports** — Game lights. See [Start game lights](#3-start-game-lights).
- **Settings** — Zones, controllers and sync, microphone and speaker, light or dark theme, updates, and advanced tools.

**Edit look** — Changes reach the lights at once. **Undo** steps back through them, and **Save** either adds a preset or replaces the loaded one. Tap a zone to edit it alone, and tap it again (or **Change all zones**) to go back to all of them. **Effect** has search, favorites, recent effects and every effect family, with the playing effect's own sliders docked below. **Create** opens Scene Builder, scene import, holiday looks and custom palettes. **Colors** has a button for each color the effect uses, quick colors, any hue, the effect's palette and color themes. **Enter an exact color** adds the hex field and the HSV, RGB, temperature and white sliders.

**Zones** (Settings → Zones) — Zones are WLED's segments. Split the strip evenly, then tap a zone to name it, change its length or direction, or flash it on the strip (green is its first LED, red its last). Changing a length moves the boundary it shares with the next zone. Nothing changes on the lights until you tap **Apply zones**. **Advanced zone editor** opens the full editor described [below](#classic-layout), with layers, blending, templates and saved layouts. A matrix always uses that editor.

### Classic layout

The previous tabs are still there: **Settings → Appearance → Use the classic layout**. The choice is saved in this browser. To return, open the menu and tap **New layout**. The rest of this section describes the classic layout. Presets, schedules, controllers, effects and the segment editor work the same way in both. WLED's own *simplified UI* option no longer changes the main screen.

Use **Colors**, **Effects**, **Segments**, **Presets** and **Sports** along the bottom on phones, or at the top on larger screens. The controller card keeps power, connection status and brightness in reach. It shrinks to one row as soon as you scroll down a tab, on phones and larger screens, and returns at the top. A tab with too little content to scroll keeps the full card. Tap the eye for live preview.

**Switching controllers** — Tap the device name to choose another WLED controller and use it in the same interface. All tabs, presets, effects and segments then show that controller's data, and the card shows its address with a **Home** button in the header to switch back. Home lists controllers that WLED found on the network (turn on the instance list in Home's Sync settings) and any you add by IP address or host name. Added controllers are saved in this browser; the choice of controller lasts until you close the tab. Favorites, recent effects and cached presets are stored separately for each controller. The Sports tab follows your choice: a controller that runs GlowDeck opens its own Sports page, with a bar naming it and warning if Home also sends its game to that light while both are running. A plain WLED light shows Home's Sports, with a note that it already follows Home's game or a button to add it to Home's game lights. If the controller can't be reached, the tab says so and offers Retry or a switch back to Home. Other controllers need WLED 0.14 or newer. Switching works when GlowDeck is opened at its plain `http://` address. The optional HTTPS companion cannot reach other controllers.

The sliders icon opens the menu: **Quick toggles** (timer, sync), **Manage** (schedules, controllers, device information, Add to Home Screen, settings), **Tools** and **Display**. Choose **Updates** to check GitHub and install firmware and interface updates or **Light theme** for a light background. On screens at least 1200 px wide, **Wide layout** shows all four lighting panels together with a Lights / Sports switch. The tabbed layout is the new default.

**Home Screen installation** — On iPhone, open the controller in Safari and choose **Share → Add to Home Screen → Add**. Enable **Open as Web App** if offered. For a full installable PWA with an offline retry screen, use the [optional HTTPS companion](pwa/README.md). Direct controller HTTP cannot register a service worker. Both options need a reachable controller to operate the lights.

**Schedules** — Open **Presets → Schedules**, or **Schedules** in the menu, to turn presets on at a time, at sunrise or sunset (up to two hours before or after) or every hour. Choose the days, and optionally a date range such as Dec 1 – Jan 6. **Turn the lights off** creates an "Off (schedule)" preset the first time; if the lights are on, they dip briefly while it is saved. GlowDeck edits the same list as WLED's Time & Macros settings, so schedules keep running on the controller with the browser closed. Each card shows when it runs next, and the switch turns it on or off. The top of the page shows the controller's time, today's sunrise and sunset, and one-tap fixes when automatic time is off or the time zone differs from your phone. Sunrise and sunset need the controller's location; WLED uses a new location after its next time sync or a restart. A settings PIN is asked for once if set. Controllers can hold 64 schedules (16 on ESP8266). Controllers running WLED older than 16.0 show their schedules read-only; change those in their Time & Macros settings. If schedules are changed elsewhere while the page is open, GlowDeck reloads them instead of overwriting.

Each preset in the list shows a strip of its segments' looks with its effect and segment count; on screens 900 px and wider the list has two columns. Your presets appear as a row of chips under the brightness slider, in the same order as the Presets list (up to 12, or your quick-load presets if you set any). Each chip shows the preset's look: its palette as a small gradient when the saved effect draws from a palette, otherwise its main color (the same rule sets the strip in the Presets list). WLED's Default palette counts as the segment colors for effects that use color slots. Tap one to load it; the active preset is highlighted and scrolled into view. When the chips don't fit, the cut-off edge fades; swipe the row, or on a computer use the arrows or the mouse wheel over it. With more than 12 presets, **All presets** at the end opens the Presets tab. The row is hidden until you save a preset.

Tapping an effect docks its speed and intensity controls at the bottom of the effect list. The list stays scrollable, so you can try other effects while the controls stay open. Done or Esc closes them.

On **Colors**, use the wheel, a quick color, a hex value, or HSV and RGB sliders. Effects that use multiple colors show a button for each slot. Select the slot, then change its color. The rows below the adjustments open drawers without leaving Colors: **Effect** shows the playing effect with its sliders and options (**Change effect** opens the effect list at it), **Palette** opens the palette picker (when the effect uses one), and **Segments** lists each segment with a tick box for which ones your edits change and a power button, plus **Select all** and **Edit segments**. **Save as preset** saves what is showing without leaving Colors. The name starts as the effect's name (numbered if a preset already has it) and the sheet previews the colors or palettes being saved. With a preset loaded, choose **Update** to overwrite it instead. **More options** sets brightness, segment layout and whether the preset applies when the controller starts. If you use quick-load labels, a tick box adds the new preset to the quick presets row.

Effects opens on a row per family: Favorites and Recent first, then Rainbow & palette, Fire & nature, Sparkle, Motion, Flash & signal, Calm, Sound reactive, Matrix (with a 2D layout) and More. Rows scroll sideways (swipe on phones, arrows with a mouse); **See all** or a chip at the top shows one family as a grid. Search covers every effect, whatever chip is chosen. Badges under each name show what the effect uses: a waveform for sound reactive, a palette icon when it draws from the palette, and one ring per color slot (plus 2D on a matrix). With Audio Reactive installed but off, the sound reactive effects say so and offer **Turn on**. Tap a tile to apply its effect and adjust available controls. The dots simulate supported effect IDs at sample settings with synthetic audio for reactive effects. They use your selected colors: Color 1 for the effect and Color 2 for the background where the effect uses it. With a palette selected, effects that use palettes draw from it. Rainbow-style effects keep their hues until a palette is chosen. Copy Segment depends on the source segment. The 1D particle (PS) effects have simulations too. Tiles without a simulation show the name only. The controller renders the actual effect when selected. Favorites and the ten latest choices are stored in this browser for this controller.

**Effects without leaving Segments.** Tap the effect name on a segment's card (or **Effect** in Edit, or **Effect** in Select for several segments) to open a picker over the page. It changes only those segments, not WLED's segment selection. The picker has search, Favorites, Recent and the effect families, with each effect previewed in that segment's colors and palette. Under the current effect are the sliders it uses, with the names the effect gives them, and its palette. Changes apply at once. A segment that isn't applied yet needs **Apply** first.

**Preview** at the top of Segments shows what the strip would look like: every segment's effect, simulated in its own colors and palette, stacked as layers with their blend modes and brightness. It includes layout changes you haven't applied yet. It's an approximation; the effect simulations are the same as on the Effects tiles, and effects without one show their primary color. **Save as preset** next to it saves the current look and segment layout as a preset. If you have unapplied changes, it offers to apply them first.

Below it, Segments shows the whole strip as colored sections. Drag a white boundary to resize the segments on both sides, or select a boundary and use the arrow keys (Shift moves 10). Tap a section or card to select that segment for Colors and Effects. To move a segment without resizing it, drag its middle: with a mouse any segment, on a touch screen the selected one. It snaps to the strip ends and other segments' edges. A focused section also moves with the arrow keys. Zoom in for long installations. The arrows show each segment's direction, and hatched gray marks unassigned LEDs. The warnings list gaps, segments past the last LED, the controller's segment limit and layers that are completely hidden.

**Layers.** Segments may overlap: WLED draws later segments on top of earlier ones. As soon as two overlap, the strip turns into one row per segment, top layer first, with a **Result** row below that shows what the strip displays. Striped parts of the Result row blend two layers. Each row's edges resize only that segment. The cards follow the same order and name each segment's layer. To change the order, drag a card by its ⠿ handle onto another card, or drag a row in the strip up or down (on a touch screen, tap it first). The handle also takes the up and down arrow keys. ↑ and ↓ on a card, and **Bring to front**, **Send to back**, **Up a layer** and **Down a layer** under •••, do the same in single steps. A drag counts as one Undo step. **Blend with layers below** picks how a layer mixes with what's under it (Normal, Add, Screen, Multiply, Lighten, Darken, Stencil and more) and applies at once. A new order waits for **Apply**, which moves each segment's effect, colors and options with it. A layer that is completely covered by Normal layers at full brightness above it gets a warning with **Bring to front**.

The ••• menu also has **Move to start**, **Center on strip** and **Move to end**, and **Make side by side** for an overlapping segment. That trims the segments around it, or splits one that spans it in two. In Edit, **First LED** moves the segment while **Last LED** and **LEDs** resize it.

**+ Add segment** and **Select** sit above the cards; **More** holds Split, Auto setup, Layouts and **Start over**. While one segment covers the whole strip, Auto setup and Layouts are offered directly. Start over offers one segment for the whole strip (with the main segment's look), one segment per LED output (like WLED's Reset segments), or keeping the layout and resetting every segment's look. The first two are layout changes you can Undo or Discard before **Apply**. Resetting looks asks first and applies at once.

Layout changes (adding, splitting, moving, resizing, layer order, names, grouping, spacing and offset) stay in the browser until you tap **Apply**. Use Undo, Redo or Discard to experiment safely. Direction, power, brightness, effect, color, freeze, segment group, blend mode and sound simulation apply immediately to segments that already exist. Undo and Redo send a direction change back to the controller too.

- **Auto setup** creates equal sections, a fixed number of LEDs per section, custom lengths such as `45, 60, 30, 45`, one segment per LED output, sections from a physical length and LED density, center-out pairs or repeated copies of the selected segments. Options name segments, alternate or mirror directions and leave gaps. LEDs outside the chosen range keep their segments. Replaced segments keep their IDs and effects. New segments copy the main segment's effect and colors.
- **Layouts** offers templates for Roofline, Chromance, Hockey sticks, Lightbox letters, Center hub and serpentine Matrix rows, and saves, exports and imports your own layouts. Saved layouts stay in this browser. Exported files can be imported on other controllers. Check the warnings when the LED count differs.
- **Identify** dims the strip and lights the segment for six seconds, green on the first LED and red on the last. **Find LEDs on the strip**, in Edit, lights a single LED so you can set a segment's start or end where it physically sits. Both draw two temporary segments on top of your layout and delete them afterwards. They need two free segment slots for dimming, one at minimum. If the page closes during identification, GlowDeck removes the temporary segments the next time it loads.
- **Select** enables bulk editing with shortcuts for all, odd, even, inverted, every third and group A–D. Color and Effect open those tabs for the selected segments. Direction and More apply alternating direction, power, copy and paste of settings, repeat and delete.

Edit has Direction choices for Forward, Reverse, Center out (reverse and mirror) and Outside in (mirror). Choosing one runs a light through the segment in that direction for three seconds, so the change is visible even with a solid color. For a segment that is not applied yet, this is a preview only until you tap **Apply**. Advanced settings cover grouping, spacing, offset, freeze, group, blend mode and sound simulation. 2D matrix setups keep the classic segment editor with its matrix options.


Edit the files under `web/glowdeck/` for the main screen, shared page helpers and settings stylesheet. The source is derived from the WLED revision linked at the top of this guide. The build copies these files into the pinned checkout before bundling. Keep them in sync when upgrading WLED. The fifth tab opens `web/sports.htm` through the existing /sports route. In the wide layout use the Lights / Sports switch in the header. Closing the tab stops dashboard polling while the firmware continues monitoring.

## 3. Start game lights

1. In WLED, open **Config → Time & Macros** and check that **Get time from NTP server** is enabled. It is on by default in GlowDeck builds. Give the device time to sync. It needs DNS, a working clock and outbound HTTPS to `api-web.nhle.com` (NHL) or `site.api.espn.com` (all other leagues).
2. Set the normal lighting you want to return to. A running WLED playlist is fine: GlowDeck pauses it for each game effect and starts it again from its first entry afterwards. Stop any older browser-based GlowDeck monitor, realtime input or nightlight. Unfreeze segments. Game effects use every segment unless you choose some under **Zones for game effects**; WLED's own segment selection doesn't matter.
3. Open **Sports** in GlowDeck on the same network, or bookmark **http://<controller-IP>/sports** for the standalone dashboard. Tap **Change** to pick a league and team. The initial selection is Utah in the NHL. Opening the page or changing teams previews the schedule without starting the lights. Pregame and upcoming times use your browser’s time zone.
4. Open **TV delay** and set it from 0 to 180 seconds. The default is 20 seconds in addition to feed and polling delays. Under **Effects and alerts**, the built-in brightness limit ranges from 1 to 255 and starts at 100. Preset ID 0 uses a built-in effect. IDs 1–250 use saved WLED scenes with their own brightness on the primary. Receivers always run the built-in recipe for that event. **Zones for game effects** is on **All zones** by default. Turn it off to tick the primary's zones that built-in effects, their opening flash and pressure pulses, and team colors should use; the others keep their normal lighting. Team colors then split the chosen LEDs in half. A preset chosen for an event uses its own segments. If none of the chosen segments exists any more, effects use every segment.

   **Reading the built-in effects.** The color tells you whose moment it is; the motion tells you what kind.

   | Moment | Colors | Motion |
   | --- | --- | --- |
   | Pregame, your score, take the lead, break, win | Your team | Breathe, chase or flash (a score opens with a flash) |
   | Opponent scores, loss | Opponent, dim | Slow breathe (a score opens with a flash) |
   | Start, new period or quarter, overtime | Your team, then the opponent | Wipe |
   | Your power play, red zone, runners in scoring position | Your team ↔ signal color | Steady pulse |
   | Penalty kill, opponent red zone, opponent threat | Opponent ↔ signal color | Steady pulse |
   | Basketball crunch time | Your team ↔ opponent | Steady pulse |

   The signal color is amber for hockey penalties, red for the football red zone and white for baseball. When a team's color is too close to the signal color or to near-black, its secondary color is used instead. On the primary, a pressure pulse alternates between the two halves of the strip, and every score starts with a 1.5-second flash in the scoring team's color; other WLED lights run the plain pulse or effect. Under **Try an effect → All effects**, choosing an event previews its colors and motion for the current matchup.
5. Leave **Team colors** on to show one club on the first half of the primary strip and the other on the second during live play. A 48-LED strip shows 24 of each. **Strip order** chooses which club comes first: the away team (scoreboard order, the default), the home team, your team, or the opponent. The last two keep your team on the same side of the TV every game. The first half starts at the end where the strip's data wire connects; **Settings → Zones → Flash this zone** lights that first LED. Changing the order while monitoring applies right away and lasts until restart; save after the game to keep it. The split follows TV delay and uses the lower of 60 or your brightness limit. Events take priority. Receivers keep their own lighting between events. Turn this option off to restore the primary's original scene between events. To split the other WLED lights the same way, turn on **Team colors on other lights** under Lights to include. Each receiver splits every segment in the same strip order, using WLED's Percent effect. It works with the primary's option on or off, and you can switch it while monitoring. The change is temporary until you save.
6. Check the other lights and their status under **Lights to include**. **Unsaved** means there are edits on this page. **Temporary** means the ESP32 is using settings that differ from its last save. Start and group Test apply the current edits temporarily. **Save changes**, in the bar that appears after an edit, keeps them across restarts. Unlock WLED settings first if a PIN is configured. **Revert** reloads the last saved settings or the defaults.
7. Tap a moment under **Try an effect** to preview a five-second effect and verify restoration. **The test ends after five seconds even for power plays.** A live power play follows game state.
8. Press **Start game lights**. Wait for the feed status, then close the page. **Stop & restore** cancels queued events and restores the captured lighting. Stop before editing settings. Monitoring starts disarmed after every reboot. It remains armed after a final until stopped or rebooted.

<details>
<summary>See the Sports page before monitoring starts</summary>

<img src="docs/images/sports-idle.png" width="290" alt="Upcoming game with monitoring stopped and Start game lights available">

*Simulated schedule. A matchup can appear while Game lights still says Stopped. Tap Start game lights to begin monitoring.*

</details>

## 4. Include other WLED lights

Only the primary needs GlowDeck. Each selected receiver runs its own animation using stock WLED's local JSON API. You can leave **Receive UDP realtime** off. No matching presets or sync groups are required.

1. Make sure the primary can reach each WLED controller on HTTP port 80. Use a trusted LAN. Set normal scenes and safe current limits. Stop playlists, live input and nightlights, and unfreeze all segments before testing.
2. On the primary, stop monitoring and open **/sports → Lights to include → Add or change lights**. Select up to four devices on the same IPv4 subnet or enter their IP addresses. Run **Detect** to check names, addresses, output lengths, matrices and maps. LED counts are optional and do not limit the effect.
3. Tap **Test 5s** beside a receiver under **Lights to include**. Only that receiver should turn dim cyan for five seconds and return to its previous scene. This check leaves the primary, other receivers and saved settings alone.
4. Press **Save changes**. Tap **Try an effect → Team goal** to preview the primary and all selected lights together. Check that each resumes its own scene after five seconds. Start monitoring only on the primary.

<img src="docs/images/sports-receivers.png" width="290" alt="Porch and Chromance listed under Lights to include with Test 5s buttons">

*In this example, Porch and Chromance are available to test. If they show as Unsaved, tap Save changes.*

**Mapped displays such as Chromance** use their own WLED map and segment bounds. The realtime **Respect LED Maps** switch has no effect on these commands. If part of the display stays dark, try the same effect directly in WLED and check segment coverage, segment brightness, the active map and output configuration. GlowDeck targets every configured active segment, including switched-off and unselected segments. It preserves the layout and restores individual segment power states.

**If a receiver moves**, open the list and run **Detect**. When the browser finds the saved MAC address at another advertised IP, confirm the suggested address, test the light and save. If verification fails, check that the device is online and accessible from your phone. The **IP only** label means GlowDeck has no saved hardware identity for that row. Check the address before use. For a replacement controller, remove the old row and add the new device. Reserve receiver IPs on your router because the ESP32 uses the selected addresses while the dashboard is closed.

If discovery is empty, enable **Enable instance list** on the primary and **Make this instance discoverable** on the receiver, then refresh the list. Wi-Fi client isolation can block UDP even when the dashboard is accessible. Discovery is optional. Ordinary WLED sync groups are independent of this feature.

**During an event** the primary reads each receiver's scene, checks its identity, and sends the effect, colors, brightness, speed, palette and intensity. WLED renders locally until the next change. The dashboard counts acknowledged commands. Expect small timing differences between devices. A receiver with a different WLED effect library may render a different animation. The primary asks WLED to suppress sync notifications for these commands.

**Restoration depends on the primary.** When the event ends or you tap **Stop & restore**, keep the primary connected until restoration finishes. A goal during a power play uses the original snapshot across both events. WLED JSON scenes have no automatic timeout. If the primary reboots during a celebration or a receiver stays unreachable through the retries, reselect the affected light's normal scene in WLED. Avoid editing segments or running other automations during a game.

GlowDeck supports up to 12 active segments per receiver and requires a valid WLED state and MAC in a `/json/si` response under 10 KiB. A failed check skips that receiver. To disable sharing, remove all receivers and save.

## What happens during a game

- The controller reads the team’s seven-day schedule at `/v1/club-schedule/{team}/week/now` (about 5 KB) and accepts the NHL’s dated redirect. It follows the selected pregame or live game at `/v1/gamecenter/{id}/landing`. It checks approximately every 10 seconds after a live reply, 30 seconds in pregame, and five minutes when idle or final. A scheduled game is checked every 15 minutes while it is more than three hours away, every 5 minutes inside three hours and every minute in the last hour. Network errors trigger backoff. No account, proxy or phone background process is required.
- Power plays and penalty kills latch while the feed reports the advantage. A brief missing or ambiguous reading does not immediately restore the lights. The engine checks the game clock against reported penalty time, distinguishes an omitted situation from explicit even strength and usually waits for two even-strength readings at least 10 seconds apart. A matching goal with even strength or an expired penalty clock with even strength can confirm the end sooner. Feed delays and corrections can still affect timing.
- A team goal takes over for 12 seconds. If the advantage continues, the lights resume the power play or kill. Intermission has its own scene. The new period's state decides what resumes. Monitoring started midgame does not replay earlier goals.
- If confirmation of an advantage is missing for roughly two minutes, the effect ends and the normal live scene can resume. If game updates stop entirely for roughly two minutes, the controller schedules a return to the original scene. Both follow the selected TV delay. Stop bypasses the delay. A power cut or reset loses the RAM snapshot.
- There are 12 event choices in order. Pregame, puck drop, team goal, opponent goal, power play, penalty kill, intermission, period start, overtime, shootout, win and loss. Use ordinary scene presets. Playlists, macros, realtime streams and frozen pixel data cannot be reliably restored. Other automations or manual changes can interfere.

### Phone alerts

The controller can send a push notification for game events through [ntfy](https://ntfy.sh), a free notification app for iPhone and Android with no account.

1. Open **Effects and alerts → Phone alerts** on the Sports page and tap **New topic**. This creates a long random topic name such as `https://ntfy.sh/glowdeck-…`.
2. Install ntfy on your phone, tap **+**, and subscribe to the topic name shown under the field.
3. Choose the events to alert on. The defaults are game start, team score, opponent score, win and loss. The names follow the selected sport, for example Touchdown.
4. Tap **Send test alert**, then **Save changes**.

Alerts are sent by the controller while it is monitoring, so the page can be closed. They follow the TV delay, like the lights, and show the score, for example `WSH 0 - 1 DAL`. Tapping one opens the Sports page on your home network. Monitoring started mid-game doesn't alert earlier events. Each alert is one HTTPS request, sent between score updates; if delivery fails, Game lights says so and monitoring continues. Anyone who knows a topic name can read and post to it, so keep it private, or enter a topic on your own ntfy server (`https://your-server/topic`). The topic URL is visible in `/json/info` on your local network.

### Game sounds

With an I2S amplifier and a speaker on the controller, GlowDeck plays a sound with each event. Sounds start with the lights, so they follow the TV delay. **Try an effect** plays them too.

- **Sports → Sound** sets the amplifier pins, the volume and a sound for each event.
- There are ten built-in sounds, such as a goal horn, whistle, buzzer, fanfare and "womp womp". You can also upload up to 16 named sounds of your own and use each one for as many events as you like, for example one goal horn for goals and the win.
- Sound settings save separately from the other Sports settings, even while monitoring. Saving them needs the WLED settings PIN when one is set.

On the ESP32-S3 and the original ESP32, the speaker uses the second I2S port, so Audio Reactive can keep an I2S microphone. The ESP32-C3 has one I2S port, so it can't run a speaker and an I2S microphone together. Wiring tables for the ESP32-S3 N16R8 and other boards, with an INMP441 microphone, are in the [speaker wiring guide](docs/SOUND.md).

### Other leagues

Leagues other than the NHL use ESPN's public scoreboard. The full daily scoreboard is 70–270 KB, so the controller reads it only once after you start monitoring, change team or press Refresh, to catch a game already in progress. After that it uses the team's page (6–20 KB) to find the next game and polls only that game (about 25 KB), on the same schedule as the NHL. College teams are looked up by conference first to keep replies small. ESPN publishes no official API terms or guarantees, so a change on its side can stop updates until a firmware update.

The 12 event slots keep their order, presets and recipes. Their names and triggers change with the sport:

| Slot | Basketball | Football | Baseball |
| --- | --- | --- | --- |
| Puck drop | Tip-off | Kickoff | First pitch |
| Team goal | Your team goes on an 8–0 run | Touchdown | Your team scores |
| Opponent goal | Opponent goes on an 8–0 run | Opponent scores | Opponent scores |
| Power play | Crunch time: final 2 minutes, within 5 points | Your red zone drive | Your runners in scoring position |
| Penalty kill | Not used | Opponent red zone drive | Opponent runners in scoring position |
| Intermission | Halftime and breaks | Halftime and breaks | Between innings |
| Period start | Quarter or half start | Quarter start | New inning |
| Overtime | Overtime | Overtime | Extra innings |
| Shootout | Your team takes the lead | Your field goal | Your team takes the lead |

Pregame, win and loss work as in hockey. Team colors come from ESPN. The page's team lists are refreshed with `python3 tools/espn_teams.py`.

## Troubleshooting and testing

| Symptom | Check |
| --- | --- |
| Can't reach game lights | The Sports page shows this banner when the controller stops answering or its firmware has no GlowDeck Sports. Check power and Wi-Fi, then tap **Try again**. It also keeps retrying on its own. |
| /sports returns 404 | Confirm the firmware includes GlowDeck. Look for `glowdeck` in /json/info. |
| Waiting for NTP | Check WLED time settings, DNS and network access to the NTP server. |
| Lights flash orange and NTP is unchecked after Save | Compare `uptime` in `/json/info` before and after Save. A drop indicates a reboot. On beta.1, try a trusted NTP server's numeric IPv4 address in the field below the checkbox to bypass the hostname lookup. Enable NTP, save and check again. Builds from this branch include the DNS fix. |
| Phone alert not delivered | Check the topic URL and that the phone is subscribed to the same topic, then **Send test alert**. The controller needs internet access to the ntfy server. |
| NHL or ESPN connection error | Check internet access and time, then the service status. Certificate validation uses the SDK's trusted roots. Feed changes may require a firmware update. |
| Low heap or intermittent TLS errors | Check `freeheap` in /json/info. Reduce segments and LED load, stop concurrent clients and retry. TLS consumes internal memory even when PSRAM is available. |
| GitHub update: Could not connect to … | The message names the host, the error and the controller's free memory. Sports pauses its downloads during an update, and each connection is tried three times. The figures are the memory TLS can use. Each connection needs two buffers of about 16.7 KiB. When memory is short (`SSL_SETUP_FAILED`, `mbedTLS -0x7F00`), the controller first restarts once and retries by itself. Original ESP32 boards without PSRAM download in the browser instead, from firmware that includes it onward. If it still fails: turn off Audio Reactive in Config → Usermods and restart, or reduce the LED load, then try again. Otherwise use the download links on /gd to install from files. |
| Test does nothing | The error line on the Sports page says why. Test works while monitoring, but not while a game effect is playing. A realtime stream or nightlight also blocks it. |
| Preset unavailable | Try 0, then re-save a plain scene. Check the preset exists on this controller. |
| Receiver unavailable or skipped | Check the IP shown in Game lights. Open `/json/si` on that receiver, confirm it is the right device, stop conflicting effects, then Detect, Test and Save. |
| Unexpected restore | Check feed age and recent events, confirm it was a live event, and disable competing monitors, sync inputs and timers. |

The dashboard is local HTTP. Use it on a trusted LAN and keep WLED off the public internet. A settings PIN protects saves according to WLED's lock state. Ordinary lighting controls and monitoring commands follow WLED's local control access.

For build instructions, tests, a hardware checklist and the local JSON interface see [BUILD.md](BUILD.md). The accompanying WLED distribution is licensed under the EUPL v1.2 or later. See [LICENSE](LICENSE) and the source tree for third-party notices.
