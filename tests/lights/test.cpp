#include "../../src/Lights.h"
#include <algorithm>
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

// The color says whose moment it is; pressure pulses with the sport's signal.
static uint32_t rgb(const gd::Lights::Event& e,int i) {
  return uint32_t(e.colors[i][0])<<16 | uint32_t(e.colors[i][1])<<8 | e.colors[i][2];
}
static void eventColors() {
  using gd::Lights;
  Lights::Event e{};
  const Lights::Pair kc={0xE31837,0xFFB81C}, dal={0x041E42,0x869397}, lv={0x111111,0xA5ACAF};
  // Red zone: our navy pulses (Fade) against red.
  assert(Lights::recipe(e,4,&dal,200,&kc,false,gd::Football));
  assert(e.fx==12 && rgb(e,0)==0x041E42 && rgb(e,1)==0xFF0000);
  // Opponent red zone: their color, not ours. A red club falls back to its gold.
  assert(Lights::recipe(e,5,&dal,200,&kc,false,gd::Football));
  assert(e.fx==12 && rgb(e,0)==0xFFB81C && rgb(e,1)==0xFF0000);
  // Hockey power play pulses with penalty amber; baseball threat with white.
  assert(Lights::recipe(e,4,&dal,200,&kc,false,gd::Hockey) && rgb(e,1)==0xFFB000);
  assert(Lights::recipe(e,5,&dal,200,&kc,false,gd::Baseball) && rgb(e,0)==0xE31837 && rgb(e,1)==0xFFFFFF);
  // Black is off on a strip: black and silver pulse in silver.
  assert(Lights::recipe(e,5,&dal,200,&lv,false,gd::Football) && rgb(e,0)==0xA5ACAF);
  // Basketball crunch time has no side: ours against theirs.
  assert(Lights::recipe(e,4,&dal,200,&kc,false,gd::Basketball) && rgb(e,0)==0x041E42 && rgb(e,1)==0xE31837);
  // Opponent score and loss show their color; start and period show both.
  assert(Lights::recipe(e,3,&dal,200,&kc,false,gd::Football) && rgb(e,0)==0xE31837 && !rgb(e,1));
  assert(Lights::recipe(e,11,&dal,200,&kc,false,gd::Football) && rgb(e,0)==0xE31837 && e.level==30);
  assert(Lights::recipe(e,1,&dal,200,&kc,false,gd::Football) && e.fx==3 && rgb(e,0)==0x041E42 && rgb(e,1)==0xE31837);
  // Before the opponent is known, silver stands in. Our own events need only us.
  assert(Lights::recipe(e,5,&dal,200,nullptr,false,gd::Football) && rgb(e,0)==0xC0C0C0);
  assert(Lights::recipe(e,2,&dal,200,nullptr,false,gd::Football) && rgb(e,1)==0x041E42);
  // The brightness limit still caps every event.
  assert(Lights::recipe(e,2,&dal,40,&kc,false,gd::Football) && e.level==40);
}

// Primary-only layer: pressure alternates halves, scores open with a flash.
static void accents() {
  using gd::Lights;
  Lights lights;
  const Lights::Pair dal={0x006847,0x111111}, wsh={0xC8102E,0x041E42};
  strip.count = 40;
  auto paint = [&](uint32_t at) { now = at; strip.painted = 0; lights.draw(); return strip.painted; };
  // Penalty kill: WSH red and amber swap between the halves over one cycle.
  assert(lights.show(5, &dal, 0, 100, &wsh, gd::Hockey));
  const uint32_t from = now;
  assert(paint(from) == 40 && strip.pixels[0] == 0xC8102E && strip.pixels[39] == 0xFFB000);
  assert(paint(from + Lights::pulseMs/2) == 40 && strip.pixels[0] == 0xFFB000 && strip.pixels[39] == 0xC8102E);
  assert(paint(from + Lights::pulseMs) == 40 && strip.pixels[0] == 0xC8102E);
  // Opponent goal: WSH red blinks, then the breathe effect shows through.
  assert(lights.show(3, &dal, 0, 100, &wsh, gd::Hockey));
  const uint32_t goal = now;
  assert(paint(goal + 10) == 40 && strip.pixels[5] == 0xC8102E);
  assert(paint(goal + 200) == 40 && strip.pixels[5] == 0);
  assert(!paint(goal + Lights::flashMs));
  // Our goal flashes our color. A saved scene gets no layer.
  assert(lights.show(2, &dal, 0, 100, &wsh, gd::Hockey) && paint(now) && strip.pixels[0] == 0x006847);
  assert(lights.show(4, &dal, 1, 100, &wsh, gd::Hockey) && !paint(now));
  assert(lights.show(6, &dal, 0, 100, &wsh, gd::Hockey) && !paint(now));
  assert(lights.restore() && !paint(now));
  strip.count = 60;
}

// Built-in effects use every active segment by ID, whatever WLED has selected, or only the
// chosen ones. The overlay layers follow the same segments.
static void segments() {
  using gd::Lights;
  Lights lights;
  const Lights::Pair dal={0x006847,0x111111}, wsh={0xC8102E,0x041E42};
  strip.count = 60;
  strip.segCount = 3;
  for (unsigned i = 0; i < 3; ++i) {
    strip.segs[i].start = uint16_t(i * 20);
    strip.segs[i].stop = uint16_t(i * 20 + 20);
    strip.segs[i].selected = !i;
  }
  auto ids = [] {
    DynamicJsonDocument d(4096);
    assert(!deserializeJson(d, current));
    std::string out;
    for (JsonObject seg : d["seg"].as<JsonArray>()) {
      assert(seg["fx"].as<int>() >= 0 && seg["col"].size() == 3 && seg["on"] == true);
      out += std::to_string(seg["id"].as<int>()) + ",";
    }
    return out;
  };
  auto paint = [&](uint32_t at) {
    now = at;
    std::fill(strip.pixels, strip.pixels + 60, 7u);
    strip.painted = 0;
    lights.draw();
    return strip.painted;
  };
  // Every segment, though WLED has only segment 0 selected.
  assert(lights.show(2, &dal, 0, 100, &wsh, gd::Hockey));
  assert(ids() == "0,1,2,");
  assert(paint(now) == 60 && strip.pixels[59] == 0x006847);
  // Segment 1 only: the effect and the goal flash stay on LEDs 20-39.
  lights.target(1u << 1);
  assert(lights.show(2, &dal, 0, 100, &wsh, gd::Hockey));
  assert(ids() == "1,");
  assert(paint(now) == 20 && strip.pixels[19] == 7 && strip.pixels[20] == 0x006847 &&
         strip.pixels[39] == 0x006847 && strip.pixels[40] == 7);
  // Segments 0 and 2: the pressure halves split the chosen LEDs, 0-19 and 40-59.
  lights.target(0b101);
  assert(lights.show(5, &dal, 0, 100, &wsh, gd::Hockey));
  assert(ids() == "0,2,");
  assert(paint(now) == 40 && strip.pixels[0] == 0xC8102E && strip.pixels[19] == 0xC8102E &&
         strip.pixels[20] == 7 && strip.pixels[40] == 0xFFB000 && strip.pixels[59] == 0xFFB000);
  // Team colors between events follow the same split.
  strip.painted = 0;
  assert(lights.matchup(&dal, &wsh, 100));
  assert(ids() == "0,2,");
  std::fill(strip.pixels, strip.pixels + 60, 7u);
  lights.drawMatchup();
  assert(strip.painted == 40 && strip.pixels[0] == 0x006847 && strip.pixels[30] == 7 && strip.pixels[59] == 0xC8102E);
  // A chosen segment that no longer exists: every segment again.
  lights.target(1u << 3);
  assert(lights.show(2, &dal, 0, 100, &wsh, gd::Hockey));
  assert(ids() == "0,1,2," && paint(now) == 60);
  // A 2D segment's bounds aren't one pixel range: its flash covers the whole strip.
  strip.segs[1].twoD = true;
  lights.target(1u << 1);
  assert(lights.show(2, &dal, 0, 100, &wsh, gd::Hockey));
  assert(ids() == "1," && paint(now) == 60);
  strip.segs[1].twoD = false;
  // An inactive segment is skipped.
  lights.target(0);
  strip.segs[2].stop = strip.segs[2].start;
  assert(lights.show(2, &dal, 0, 100, &wsh, gd::Hockey));
  assert(ids() == "0,1,");
  assert(lights.restore());
  strip.segCount = 1;
  strip.segs[0] = Segment{};
  strip.count = 60;
}

int main() {
  eventColors();
  accents();
  segments();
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
  for (bool* flag : {&busy, &saving, &nightlightActive, &realtimeMode, &strip.segment.freeze, &noHeap}) {
    *flag = true;
    assert(!lights.show(4, "UTA", 1, 50));
    assert(!lights.captured());
    *flag = false;
  }
  assert(!lights.show(4, "XYZ", 0, 50));
  assert(!lights.show(12, "UTA", 0, 50));
  assert(!lights.captured() && writes == before);

  // A running playlist is paused for the effect and started again on restore.
  currentPlaylist = 7;
  assert(lights.show(4, "UTA", 0, 50) && lights.captured() && currentPlaylist == -1);
  assert(applied == -1);
  assert(lights.restore() && !lights.captured() && applied == 7);
  // An effect that can't be applied starts the playlist again straight away.
  applied = -1;
  currentPlaylist = 7;
  assert(!lights.show(4, "XYZ", 0, 50) && !lights.captured() && applied == 7);
  // A playlist started during the effect takes over: nothing is restored over it.
  applied = -1;
  currentPlaylist = -1;
  assert(lights.show(4, "UTA", 0, 50));
  currentPlaylist = 3;
  const unsigned during = writes;
  assert(lights.restore() && !lights.captured() && applied == -1 && writes == during);
  currentPlaylist = -1;
  bri = briLast = 33;
  const unsigned settled = writes;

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
  assert(lights.restore() && writes == settled + 2);
  std::cout << "GlowDeck lighting tests passed\n";
}
