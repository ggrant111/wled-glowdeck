# GlowDeck for WLED

Control your LED strips from your phone and light up the room when your team scores. Your ESP32 follows the game, so you can close the browser once monitoring starts.

[**Download the latest release**](https://github.com/ggrant111/wled-glowdeck/releases/latest) · [Update GlowDeck](#update-from-github) · [Set up game lights](#3-start-game-lights) · [Troubleshooting](GUIDE.md#troubleshooting-and-testing)

<img src="docs/images/sports-desktop.png" width="640" alt="Sports dashboard monitoring Utah versus Calgary with game events and two connected WLED lights">

*Sports on desktop with a simulated game. Setup examples below use a C3 controller. Your board and version may differ.*

**New here?** Start with a supported ESP32, a computer and a USB data cable. GlowDeck is preview firmware based on [WLED](https://github.com/wled/WLED/tree/c9fca5cb4be5200188babacb08d675ba0ff18340). Try it on a spare controller first.

## Layered effects (experimental)

Four native 1D effects under **Edit look → Effect → Layered** compose multiple animation
patterns in one segment. Adjust main motion, overlay motion, color cycling,
brightness pulse, pattern width and layer visibility independently.
See [layered FX engine and controls](docs/layered-fx.md).

**Scene Builder** lets you create and preview your own animations using up to four
independently colored layers. Save up to eight scenes on each controller and
play them natively, even with the browser closed. **Timeline** adds up to eight
keyframes across the layers, a 1–120 second duration, loop/ping-pong/play-once
playback, smooth color/opacity/rate transitions and a scrubbable preview.
Existing scenes continue to work. See [the Scene Builder guide](docs/scene-builder.md).

**Holiday presets** provides 18 built-in animated designs for nine holidays:
nine ready-to-apply native effects and nine customizable timeline templates.
Browse the animation previews under **Edit look → Create** without using your saved slots.
Timeline templates can be saved to a scene slot when you choose; no existing
presets or scenes are automatically replaced.

## Architectural effects (experimental)

Nine native 1D effects for rooflines and permanent outdoor lights: Accent, Color Bands,
Comet Trails, Gable Burst, Aurora Drift, Eave Wash, Peak Sweep, Prism Chase and Starfall. **Sonic Boom** launches a rocket that bursts and sends waves out along the strip.
Find them under **Effects → Architectural**. The four new roofline effects use
independent layers and can also be customized as Scene Builder templates.
They support existing WLED segments, palettes, presets and direction controls; no Govee
hardware or cloud account is needed. See [the FX design and testing notes](docs/architectural-fx.md).

On all 4 MB builds and original ESP32 8 MB, 14 overlapping stock effects use
compatible fallbacks at their original IDs and are not offered as new choices;
saved presets still load, but those animations look different. See the
[legacy-effect mappings](docs/layered-fx.md#compact-legacy-effect-library).

## 1. Match the controller

Check the chip marking and flash size against the board maker’s specifications. **SuperMini** can mean either C3 or S3. If you’re unsure, [check the chip over USB](GUIDE.md#1-match-the-controller) before flashing.

| Your board | Flash | Filename starts with |
| --- | --- | --- |
| ESP32-C3, including C3 SuperMini | 4 MB | `gd_c3_4m` |
| ESP32-S3 SuperMini **S3FH4R2** | 4 MB | `gd_s3_supermini_4m` |
| Original ESP32, such as WROOM-32 | 4 MB | `gd_esp32_4m` |
| Original ESP32 | 8 MB | `gd_esp32_8m` |
| ESP32-S3, PSRAM disabled | 4 MB | `gd_s3_4m` |
| ESP32-S3, PSRAM disabled | 8 MB | `gd_s3_8m` |
| ESP32-S3 N8R8 | 8 MB | `gd_s3_n8r8` |
| ESP32-S3 N16R8 | 16 MB | `gd_s3_n16r8` |

Open [Releases](https://github.com/ggrant111/wled-glowdeck/releases/latest) and expand **Assets → Show all assets**. Match the beginning of the filename to your board and the ending to your task. The version goes in the middle, as in `gd_c3_4m_v2.11.0.factory.bin`.

| File ending | When to use it |
| --- | --- |
| `.factory.bin` | First USB install or a change to the board’s storage layout |
| `.gdu` | Install the GlowDeck controls and Sports page |
| `.ota.bin` | Update compatible firmware over Wi-Fi |

## 2. Install once

**Already running WLED?** Back up presets and configuration under **Config → Security & Updates → Backup & Restore**. Save custom files and note your LED pins, count and current limit. USB flashing can erase your settings. [Check compatibility](GUIDE.md#1-match-the-controller) first, especially on 4 MB or manufacturer-specific controllers.

### Install the firmware over USB

1. Download the **.factory.bin** and **.gdu** for your board from the same release.
2. Disconnect external power and connect the controller to your computer with a USB data cable.
3. In your board’s USB flash tool, select the **.factory.bin** as a full image and set the starting address to **0x0**. Flash it and restart the board. [See USB commands and recovery steps](GUIDE.md#new-board-or-changed-partition-layout).

### Connect to Wi-Fi

1. Join **GlowDeck-AP** on your phone or computer. The default password is `glowdeck`. If the setup page doesn’t open, visit `http://4.3.2.1`.
2. Choose **WiFi settings**, save your home network and reconnect your phone or computer to it.
3. Find the controller’s IP address in your router’s connected devices list. If the board kept its previous Wi-Fi settings, you can go straight to that address.

<img src="docs/images/wifi.png" width="300" alt="GlowDeck setup screen with the WiFi settings button">

### Install the interface after flashing

Open the controller’s address with **/gd** at the end. For example, if its IP is `192.168.1.50`, open `http://192.168.1.50/gd`.

Under **Install from files**, choose your **.gdu**. Check that the board matches, tap **Install**, then open GlowDeck.

<img src="docs/images/interface.png" width="300" alt="A C3 interface package passes the board and space checks. Install is enabled.">

In **LED Preferences**, verify your strip type, data pin, LED count and current limit. On **Lights**, tap **Edit look** and try a color under **Colors**. Once the strip responds, pick an effect and tap **Save**.

## 3. Start game lights

Follow one team in the NHL, NBA, MLB, NFL, college football (FBS) or men’s college basketball (Division I).

1. Set the lighting you want between events. Open **Sports**, tap **Change** and choose your league and team.
2. Tap a moment under **Try an effect**. You should see a five-second effect, then your original lighting.
3. Tap **Save changes**, then **Start game lights**. Wait for **Monitoring** before closing the page.

Keep the controller powered and online. Tap **Stop & restore** to return to your usual lights. After a restart, tap **Start game lights** again.

**Lights ahead of the TV?** Increase **TV delay** on the Sports page. If they’re late, reduce it. The default is 20 seconds.

**Watching with fans of both teams?** Under **Celebrate** on the Sports page, choose **My team**, **Home**, **Away** or **Both**. With **Both**, each team’s scores and wins light up in its own colors. You can change it during a game.

**Want a goal horn?** Wire an I2S amplifier (NS4168 or MAX98357A) and a small speaker, then set it up under **Sports → Sound**. GlowDeck plays a sound with each event, in sync with the lights. You can use the built-in horn, whistle, buzzer and fanfare, or upload your own clips. See the [speaker wiring guide](docs/SOUND.md).

## Update from GitHub

Open **Updates** or visit **/gd**. Choose the update offered under **Update from GitHub** and leave the page open until GlowDeck returns.

<img src="docs/images/updates.png" width="300" alt="Update from GitHub offers a combined firmware and interface update">

If an older controller can’t find the release, download the matching **.ota.bin** and **.gdu**. Select both under **Install from files** and keep the page open through the restart. **Never upload a factory image as a Wi-Fi update.**

## Need help?

- **Missing controls?** Open **/gd** directly and reinstall the matching **.gdu**.
- **Board won’t connect over USB?** Try a data cable. Hold **BOOT**, tap **RESET**, then release **BOOT**.
- **Want more?** [Add other WLED lights](GUIDE.md#4-include-other-wled-lights) · [Set up phone alerts](GUIDE.md#phone-alerts) · [Add a speaker](docs/SOUND.md) · [Explore controls and schedules](GUIDE.md#using-glowdeck)

[Full guide](GUIDE.md) · [Build and test](BUILD.md) · [License](LICENSE)
