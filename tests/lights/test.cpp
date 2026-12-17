#include "../../src/Lights.h"
#include <iostream>

int main() {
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
