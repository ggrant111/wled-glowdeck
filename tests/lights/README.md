# Lighting adapter tests

Run these commands from GlowDeck's root. Set `WLED` to the WLED firmware checkout used for your build. A C++17 desktop compiler is sufficient.

```sh
WLED=/path/to/WLED
g++ -std=c++17 -Wall -Wextra -Werror -Itests/lights \
  -I"$WLED/wled00/src/dependencies/json" tests/lights/test.cpp -o /tmp/gd-lights
/tmp/gd-lights
```

The host shim uses WLED's bundled ArduinoJson parser and mocks WLED globals, filesystem reads and hardware. It checks effects, preset validation, snapshots, busy handling and restoration. The matchup tests capture overlay writes to verify the away and home halves, color collisions, brightness limits, realtime input, event overrides and restoration from an initially powered-off strip. Physical LED output, memory limits and WLED's segment rendering still require hardware checks.
