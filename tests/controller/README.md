# Controller smoke test

Run from the GlowDeck directory with a C++17 compiler. Set `WLED` to the firmware checkout.

```sh
WLED=/path/to/WLED
g++ -std=c++17 -Wall -Wextra -Werror -Itests/controller \
  -I"$WLED/wled00/src/dependencies/json" tests/controller/test.cpp -o /tmp/gd-controller
/tmp/gd-controller
```

The test compiles the usermod source with WLED's ArduinoJson and the lighting test's fake strip. The host headers in this directory simulate a persistent settings blob, single-slot queues, a delayed network task, and HTTP replies read in small chunks. They belong only on the host test include path.

The test drives the WLED JSON callbacks and main loop. It checks persisted settings, the settings lock, manual effects, cancellation, restoration, late NHL replies, polling intervals, broadcast delay, and the number of writes to the simulated strip. It makes no network requests. It does not validate ESP32 timing, TLS, physical flash writes, or actual LEDs.
