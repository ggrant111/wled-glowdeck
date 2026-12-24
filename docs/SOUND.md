# Game sounds: speaker wiring and setup

GlowDeck can play a sound with each game event through a small I2S speaker amplifier. Examples are a goal horn, a whistle at puck drop, a buzzer at intermission, and a fanfare or "womp womp" at the final.

- Sounds play together with the lights, so they follow your TV delay.
- **Try an effect** plays the sound too.
- You can keep an I2S microphone for Audio Reactive on the same board.

Every GlowDeck firmware includes sound. The ESP32-S3 boards are the best fit. The S3 has two I2S ports, so the speaker and an Audio Reactive microphone run at the same time. The N16R8's 9 MB filesystem also holds plenty of your own clips.

| Board profile | Speaker | Speaker + I2S mic | Room for your own clips |
|---|---|---|---|
| `gd_s3_n16r8` (ESP32-S3 N16R8) | ✅ | ✅ | Lots (9 MB filesystem) |
| `gd_s3_n8r8`, `gd_s3_8m`, `gd_esp32_8m` | ✅ | ✅ | A few minutes |
| `gd_esp32_4m` (original ESP32) | ✅ | ✅ | A few seconds |
| `gd_s3_4m`, `gd_s3_supermini_4m` | ✅ | No Audio Reactive in this build | A few seconds |
| `gd_c3_4m` (ESP32-C3) | ✅ | No: the C3 has one I2S port | A few seconds |

The built-in sounds don't use the filesystem, so they work on every board.

## What you need

- **An I2S amplifier module.** These instructions use the **NS4168**. A MAX98357A works the same way: its `SD` pin takes the place of `CTRL`.
- **A speaker** of 4–8 Ω, rated 2–3 W.
- **A 5 V supply** for the amplifier. The board's 5V/VBUS pin works when the board is powered over USB or from a 5 V supply.
- **Optional:** an INMP441 (or another I2S MEMS) microphone for Audio Reactive.

## Wiring: ESP32-S3 N16R8

```
                ESP32-S3 N16R8                         NS4168 amplifier
             ┌──────────────────┐                     ┌────────────────┐
   5V ───────┤ 5V           GND ├──── GND ────────────┤ GND            │
             │                  │          5V ────────┤ VDD (VIN)      │      ┌─────────┐
             │           GPIO12 ├─────────────────────┤ BCLK      SPK+ ├──────┤         │
             │           GPIO11 ├─────────────────────┤ LRCLK          │      │ Speaker │
             │           GPIO13 ├─────────────────────┤ SDATA     SPK− ├──────┤  4–8 Ω  │
             │              3V3 ├─────────────────────┤ CTRL           │      └─────────┘
             │                  │                     └────────────────┘
             │                  │                       INMP441 mic (optional)
             │            GPIO4 ├─────────────────────┤ SCK            │
             │            GPIO5 ├─────────────────────┤ WS             │
             │            GPIO6 ├─────────────────────┤ SD             │
             │              3V3 ├─────────────────────┤ VDD            │
             │              GND ├─────────────────────┤ GND, L/R       │
             │           GPIO16 ├──── LED strip data (through a 330 Ω resistor)
             └──────────────────┘
```

### NS4168 amplifier

| NS4168 pin | Connect to | GlowDeck setting |
|---|---|---|
| VDD / VIN | 5V | |
| GND | GND | |
| BCLK | GPIO 12 | BCLK |
| LRCLK | GPIO 11 | LRCLK (WS) |
| SDATA | GPIO 13 | DIN (SDATA) |
| CTRL | 3V3. To switch the amplifier off between games, wire it to a spare GPIO instead. | Enable (optional): blank, or the spare GPIO |
| SPK+ / SPK− | Speaker | |

**Modules with five pins.** Many NS4168 boards have only `G`, `V`, `BCL`, `LRC` and `DIN`, with CTRL already wired on the board. Connect those five and leave **Enable** blank in GlowDeck. On the common cable: black G → GND, red V → 5V, blue BCL → GPIO 12, green LRC → GPIO 11, yellow DIN → GPIO 13. The speaker goes on either the screw terminal or the 2-pin plug.

**CTRL and the left/right channel.** On the NS4168, CTRL both switches the amplifier on and picks the left or right channel. GlowDeck sends the same sound on both channels, so tying CTRL to 3V3 always works.

### INMP441 microphone (Audio Reactive, optional)

| INMP441 pin | Connect to |
|---|---|
| VDD | 3V3 (not 5V) |
| GND | GND |
| L/R | GND |
| SCK | GPIO 4 |
| WS | GPIO 5 |
| SD | GPIO 6 |

To set up the microphone in WLED:

1. Go to **Config → Usermods → AudioReactive**.
2. Turn it on.
3. Choose **Generic I2S** as the microphone type.
4. Set **I2S SD** to 6, **I2S WS** to 5 and **I2S SCK** to 4. Leave MCLK empty.
5. Save and reboot.

The speaker takes the S3's second I2S port, so the microphone keeps the first. The microphone also hears the speaker, so game sounds make Audio Reactive effects jump for a moment.

### Pins to avoid on the N16R8

| GPIO | Used by |
|---|---|
| 26–32 | Flash |
| 33–37 | Octal PSRAM. On an R8 board these pins don't work for anything else. |
| 0, 3, 45, 46 | Boot strapping |
| 19, 20 | USB |
| 43, 44 | Serial console |
| 38 or 48 | The onboard RGB LED (38 on DevKitC v1.0, 48 on v1.1) |

GPIO 1–18 and 21 are free, apart from the pins you've already used.

## Power for the amplifier

**Check that your board's 5V pin is live.** Many N16R8 boards (the YD-ESP32-S3 style with two USB-C ports) label the pin **5Vin**. On those boards the pin is an input only, so USB power doesn't come out of it until you bridge the two small pads marked **IN-OUT** with solder. Before bridging, you can run the amplifier from **3V3**: it works, but it's quieter and shares the regulator with the ESP32, so keep the volume low. After bridging, never feed 5 V into 5Vin from another supply while USB is plugged in.

**Loud sounds can restart a USB-powered board.** At high volume, the amplifier's current peaks pull the 5 V supply down and the ESP32's brownout detector restarts it. In testing with an N16R8 and an NS4168 on a laptop USB port:

- every built-in sound was stable up to 70%;
- from 80% the whistle, siren, chime and bells restarted the board.

That's why GlowDeck has a **Maximum volume** setting under **Sound → Speaker wiring**. New setups start at 70%, and the volume slider never goes past the maximum. If the board restarts from low power, the Sound card says **Power dipped** until you save the sound settings again.

To play louder safely:

1. Power the board from a 5 V charger rated 2 A or more, not a laptop port.
2. Add a 470–1000 µF capacitor (10 V or higher) across the amplifier's V and G, with the stripe on G.
3. Keep the power wires short.
4. Or power the amplifier from your LED strip's 5 V supply and connect its ground to the board's GND.

Then raise **Maximum volume** step by step, testing the whistle and siren at each step.

## Other boards

These suggestions are also shown in the Sports page under **Sound → Speaker wiring**.

| Chip | BCLK | LRCLK | DIN | I2S mic (SCK / WS / SD) |
|---|---|---|---|---|
| ESP32-S3 | 12 | 11 | 13 | 4 / 5 / 6 |
| Original ESP32 | 26 | 25 | 22 | 14 / 15 / 32 |
| ESP32-C3 | 4 | 5 | 6 | not possible (one I2S port) |

- **Original ESP32:** keep your LED outputs on WLED's default RMT driver. WLED's parallel I2S LED driver uses the second I2S port, which the speaker needs.
- **ESP32-C3:** the speaker uses the only I2S port. A microphone can't run at the same time; Audio Reactive's network receive mode still works.

## Set it up in GlowDeck

1. Open **Sports** and expand **Sound**.
2. Under **Speaker wiring**, tap **Use suggested pins**, or enter the GPIOs you used.
3. Tap **Save sound**. The status changes to **Ready**.
   - If WLED settings are protected by a PIN, unlock them first.
   - If a pin is already used by something else, such as your LED strip, the card names its owner.
4. Pick a sound for each event and tap ▶ to hear it. Then set the volume and tap **Save sound** again.
5. To check everything together, use **Try an effect**. It plays the event's effect and its sound.

Built-in sounds: Goal horn, Air horn, Whistle, Buzzer, Chime, Fanfare, Womp womp, Crowd cheer, Siren and Bells. All of them are synthesized on the controller.

### Your own sounds

Uploaded sounds form a library of up to 16 named sounds. Any event can use any of them, so one goal horn can play for both **Team goal** and **Victory**.

1. Tap **Add a sound…** under **Your sounds**, or choose **Add a sound…** in an event's menu.
2. Pick an MP3, WAV, M4A or OGG file.
3. Give the sound a name (up to 24 characters) and tap **Upload**.
4. Choose it by name in any event's menu, then tap **Save sound**.

When you add a sound from an event's menu, that event uses it straight away.

Your browser converts each sound before uploading it:

- It mixes the sound to mono and trims silence from both ends.
- It cuts the sound to at most 12 seconds and evens out the loudness.
- It picks the best sample rate that fits the controller's free space.
- It stores the name inside the file. The controller saves the sound as `/gdc-<n>.wav` (n from 0 to 15).

Each sound in the **Your sounds** list shows its length and the events that use it. ▶ plays it, and **Remove** deletes it. Removing a sound sets the events that used it to Off; tap **Save sound** to keep that. If a saved event points to a sound that's gone, its menu shows **Missing sound**. Clips uploaded with v2.2.1-audio (one per event) move into the library on the first start after updating, and their events keep playing them. Use only audio you have the rights to.

On 4 MB boards the filesystem also holds the GlowDeck interface, so only a few seconds of clip fit. Keep clips short, or use the built-in sounds.

## Troubleshooting

- **Silent, but the status says Ready:**
  - Check that 5V and GND reach the amplifier. A **5Vin** pin may need the IN-OUT pads bridged (see [Power for the amplifier](#power-for-the-amplifier)).
  - Check that CTRL is tied to 3V3, or to the Enable GPIO you entered.
  - Check that BCLK and LRCLK aren't swapped.
- **Hum or crackle:**
  - Keep the I2S wires short.
  - Share one ground between the board, the amplifier and the LED power supply.
  - Add a 100–470 µF capacitor across the amplifier's VDD and GND.
- **"No free I2S port":** another feature holds the board's I2S ports. On an original ESP32, check for a parallel I2S LED output. On a C3, check that Audio Reactive isn't using an I2S microphone.
- **The board restarts or freezes during a sound:** that's a brownout. Lower **Maximum volume**, or improve the power as described in [Power for the amplifier](#power-for-the-amplifier).
- **Too loud or too quiet:** use the volume slider. At 5 V into 4 Ω the NS4168 is loud, so 30–60 % suits most rooms.
- **Turn sounds off without unwiring:** switch off **Game sounds** and save. **Stop sound** cuts off a sound that is playing.
