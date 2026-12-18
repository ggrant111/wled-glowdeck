#include "../../src/Lights.h"
#include <iostream>

static void matchup() {
  gd::Lights lights;
  const uint8_t originalBrightness = bri;
  const auto originalPreset = currentPreset;
  const auto originalTriggers = strip.triggers;
  const auto originalWrites = writes;
  auto check = [&](uint32_t away, uint32_t home) {
    strip.painted = 0;
    lights.drawMatchup();
    assert(strip.painted == strip.count);
    for (unsigned i = 0; i < strip.count; ++i)
      assert(strip.pixels[i] == (i < strip.count/2 ? away : home));
  };
  auto noOverlay = [&]() {
    strip.painted = 0;
    lights.drawMatchup();
    assert(!strip.painted);
  };

  noOverlay();
  assert(!lights.matchup("BOS", nullptr, 60));
  assert(!lights.matchup("BOS", "BOS", 60));
  assert(!lights.matchup("XYZ", "NJD", 60));
  assert(!lights.matchup("BOS", "NJD", 0));
  busy = true;
  assert(!lights.matchup("BOS", "NJD", 60) && lights.busy());
  busy = false;
  assert(!lights.captured() && writes == originalWrites);

  strip.count = 48;
  assert(lights.matchup("BOS", "NJD", 100));
  assert(lights.captured() && bri == 60 && currentPreset == 0);
  assert(strip.triggers > originalTriggers);
  assert(current.find("\"tt\":0") != std::string::npos);
  assert(current.find("\"fx\":0") != std::string::npos);
  assert(current.find("\"start\"") == std::string::npos);
  assert(current.find("\"mi\"") == std::string::npos);
  check(0xFFB81C, 0xCE1126);
  realtimeMode = true;
  noOverlay();
  realtimeMode = false;
  bri = 0;
  noOverlay();
  bri = 60;
  check(0xFFB81C, 0xCE1126);

  // A scoring effect temporarily replaces the split, even for a user preset.
  assert(lights.show(2, "BOS", 0, 100));
  noOverlay();
  assert(current.find("\"fx\":28") != std::string::npos);
  assert(lights.matchup("BOS", "NJD", 42) && bri == 42);
  check(0xFFB81C, 0xCE1126);
  assert(lights.show(2, "BOS", 1, 100) && currentPreset == 1);
  noOverlay();
  assert(lights.matchup("BOS", "NJD", 42) && bri == 42);
  check(0xFFB81C, 0xCE1126);

  // A tied primary uses a secondary color. Home gets the extra odd LED.
  strip.count = 49;
  assert(lights.matchup("TOR", "VAN", 60));
  check(0xFFFFFF, 0x00205B);
  assert(lights.matchup("BOS", "NSH", 60));
  check(0xFFB81C, 0x041E42);
  assert(lights.restore() && !lights.captured());
  noOverlay();
  assert(bri == originalBrightness && currentPreset == originalPreset);
  assert(current.find("[0,1,2]") != std::string::npos);
  assert(strip.getTransition() == transitionDelay);

  // Starting with the lights off must restore power, even on a busy Stop.
  strip.count = 1;
  bri = 0;
  assert(lights.matchup("CHI", "OTT", 30) && bri == 30);
  check(0xCF0A2C, 0xC52032);
  busy = true;
  assert(!lights.restore());
  noOverlay();
  busy = false;
  now += 1000;
  lights.loop();
  noOverlay();
  assert(!lights.captured() && !bri && briLast == originalBrightness);
  strip.count = 60;
  bri = originalBrightness;
}

int main() {
  matchup();
  gd::Lights lights;

  // Each hold can switch to a user preset and back without losing the original.
  for (int i = 0; i < 12; ++i) {
    assert(lights.show(i, "UTA", 0, 50));
    assert(lights.captured() && bri <= 50);
    assert(lights.show(2, "UTA", 1, 50));
    assert(bri == 180 && currentPreset == 1);
    assert(current.find("\"tt\":8") != std::string::npos);
    assert(current.find("transition") == std::string::npos);
    assert(lights.show(4, "UTA", 0, 50));
    assert(bri == 50);
    assert(current.find("113,181,232") != std::string::npos);
    assert(current.find("\"fx\":12") != std::string::npos);
    assert(lights.restore() && !lights.captured());
    assert(bri == 33 && currentPreset == 13 && presetCycCurr == 2);
    assert(strip.getTransition() == 750);
    assert(current.find("[0,1,2]") != std::string::npos);
  }

  // No commands or stale state left behind when effects can't be applied.
  const unsigned before = writes;
  for (int id = 2; id <= 7; ++id) {
    assert(!lights.show(4, "UTA", id, 50));
    assert(!lights.captured() && lights.error()[0]);
  }
  currentPlaylist = 1;
  assert(!lights.show(4, "UTA", 1, 50));
  currentPlaylist = -1;
  for (bool* flag : {&busy, &saving, &nightlightActive, &realtimeMode, &strip.segment.freeze, &noHeap}) {
    *flag = true;
    assert(!lights.show(4, "UTA", 1, 50));
    assert(!lights.captured());
    *flag = false;
  }
  assert(!lights.show(4, "XYZ", 0, 50));
  assert(!lights.show(12, "UTA", 0, 50));
  assert(!lights.captured() && writes == before);

  // Start powered off. If Stop hits contention, try again after 1s, even
  // when the millisecond counter wraps. Then stop issuing commands entirely.
  bri = 0;
  strip.segment.selected = false;
  assert(lights.show(4, "UTA", 0, 20));
  assert(bri == 20 && current.find("\"id\":0") != std::string::npos);
  now = UINT32_MAX - 10;
  busy = true;
  assert(!lights.restore() && lights.captured());
  busy = false;
  now += 500;
  lights.loop();
  assert(lights.captured());
  now += 500;
  lights.loop();
  assert(!lights.captured() && !bri && briLast == 33);
  now += 5000;
  lights.loop();
  assert(lights.restore() && writes == before + 2);
  std::cout << "GlowDeck lighting tests passed\n";
}
