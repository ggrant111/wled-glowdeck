#pragma once

#include "wled.h"
#include "Leagues.h"

namespace gd {

// Main-loop only. All accesses to WLED's shared JsonDocument use its lock.
// We never use temporary preset 255, which other WLED features can overwrite
// and which can fall back to flash when RAM is tight.
class Lights {
 public:
  Lights() = default;
  Lights(const Lights&) = delete;
  Lights& operator=(const Lights&) = delete;

  bool captured() const { return backup_ != nullptr; }
  bool busy() const { return busy_; }
  const char* error() const { return error_; }

  // Team colors: NHL from the table below, other leagues from ESPN.
  struct Pair { uint32_t primary, secondary; };
  static bool validTeam(const char* team) { return lookup(team) != nullptr; }
  static bool colors(const char* team, Pair& out) {
    const Colors* c = lookup(team);
    if (c) out = {c->primary, c->secondary};
    return c != nullptr;
  }

  bool show(uint8_t eventIndex, const char* team, uint8_t preset, uint8_t limit) {
    Pair t;
    return show(eventIndex, colors(team, t) ? &t : nullptr, preset, limit);
  }
  // them: the opponent's colors when known. kind picks the sport's signal color.
  bool show(uint8_t eventIndex, const Pair* team, uint8_t preset, uint8_t limit,
            const Pair* them = nullptr, Kind kind = Hockey) {
    return scene(eventIndex, team, preset, limit, them, false, kind);
  }

  bool matchup(const char* away, const char* home, uint8_t limit) {
    Pair a, h;
    const bool ok = colors(away, a), okHome = home && colors(home, h);
    return matchup(ok ? &a : nullptr, okHome ? &h : nullptr, limit);
  }
  bool matchup(const Pair* away, const Pair* home, uint8_t limit) {
    return scene(0, away, 0, limit, home, true);
  }

  // Segments the built-in effects use: one bit per WLED segment ID, 0 for every active segment.
  // Presets chosen for an event keep their own segments.
  void target(uint32_t mask) { mask_ = mask; }

  // Called from WLED's overlay hook after segment grouping/mirroring. Reuse
  // the frame WLED already owns and never modify the user's segment layout.
  // The first half gets the first pair passed to matchup(), which follows the strip order.
  void drawMatchup() const {
    if (!awayColor_ || pending_ || realtimeMode || !bri) return;
    each([&](unsigned i, unsigned k, unsigned n) { strip.setPixelColor(i, k < n/2 ? awayColor_ : homeColor_); });
  }

  // Built-in events add a layer on the primary only (receivers run the plain
  // native effect): pressure pulses in alternating halves, and a score opens
  // with a short flash in the scoring team's color.
  void draw() const {
    if (awayColor_) { drawMatchup(); return; }
    if (accent_ == Plain || pending_ || realtimeMode || !bri) return;
    const uint32_t t = millis() - accentFrom_;
    if (accent_ == Flash) {
      if (t >= flashMs) return; // then the event's own effect shows through
      const uint32_t c = t % 250 < 150 ? accentA_ : 0;
      each([&](unsigned i, unsigned, unsigned) { strip.setPixelColor(i, c); });
      return;
    }
    // Same rate as the native Fade at speed 150 that receivers run.
    const uint32_t phase = t % pulseMs;
    const uint8_t mix = uint8_t((phase < pulseMs/2 ? phase : pulseMs - phase) * 510 / pulseMs);
    const uint32_t a = blend(accentA_, accentB_, mix), b = blend(accentB_, accentA_, mix);
    each([&](unsigned i, unsigned k, unsigned n) { strip.setPixelColor(i, k < n/2 ? a : b); });
  }
  static constexpr uint32_t flashMs = 1500, pulseMs = 2340;
  static uint32_t blend(uint32_t a, uint32_t b, uint8_t mix) {
    uint32_t out = 0;
    for (int shift = 0; shift <= 16; shift += 8) {
      const uint32_t x = a >> shift & 255, y = b >> shift & 255;
      out |= ((x * (255 - mix) + y * mix) / 255) << shift;
    }
    return out;
  }

  bool restore() {
    if (!captured()) return true;
    pending_ = true;
    tried_ = millis();
    JSONBufferGuard guard;
    if (!guard) return fail("Controller busy; retrying restore");
    // Someone started a playlist during the effect: it replaces the scene we saved.
    if (currentPlaylist >= 0) {
      release();
      playlist_ = -1;
      error_ = "";
      return true;
    }
    if (!ready() || !applyBackup()) return false;
    release();
    resumePlaylist();
    strip.trigger();
    error_ = "";
    return true;
  }

  void loop() {
    if (pending_ && uint32_t(millis() - tried_) >= 1000) restore();
  }

 private:
  char* backup_ = nullptr;
  const char* error_ = "";
  uint32_t tried_ = 0;
  uint8_t savedPreset_ = 0, savedCycle_ = 0, savedBri_ = 0;
  bool pending_ = false, custom_ = false, busy_ = false;
  int16_t playlist_ = -1;  // WLED playlist paused for this effect, started again on restore

  // Playlists can't be snapshotted, so an effect pauses the running one and starts it again
  // (from its first entry) afterwards. applyPreset() only queues the load for WLED's loop.
  void resumePlaylist() {
    if (playlist_ > 0) applyPreset(uint8_t(playlist_), CALL_MODE_NO_NOTIFY);
    playlist_ = -1;
  }

  uint32_t awayColor_ = 0, homeColor_ = 0, mask_ = 0;

  // The chosen segments that exist now, as a mask. 0 means every segment: none chosen, or none
  // of the chosen ones is still configured.
  uint32_t chosen() const {
    if (!mask_) return 0;
    uint32_t pick = 0;
    for (unsigned s = 0; s < strip.getSegmentsNum() && s < 32; ++s)
      if (mask_ >> s & 1 && strip.getSegment(s).isActive()) pick |= 1u << s;
    return pick;
  }
  // Calls f(pixel, k, n) for the k-th of the n pixels the overlay paints: the whole strip, or the
  // chosen 1D segments in segment order. A 2D segment's bounds aren't one pixel range, so a 2D
  // choice paints the whole strip.
  template <class F> void each(F f) const {
    const unsigned total = strip.getLengthTotal();
    const uint32_t pick = chosen();
    unsigned n = 0;
    for (unsigned s = 0; pick && s < strip.getSegmentsNum() && s < 32; ++s) {
      if (!(pick >> s & 1)) continue;
      const Segment& seg = strip.getSegment(s);
      if (seg.is2D()) { n = 0; break; }
      const unsigned stop = seg.stop < total ? seg.stop : total;
      if (stop > seg.start) n += stop - seg.start;
    }
    if (!n) {
      for (unsigned i = 0; i < total; ++i) f(i, i, total);
      return;
    }
    unsigned k = 0;
    for (unsigned s = 0; s < strip.getSegmentsNum() && s < 32; ++s) {
      if (!(pick >> s & 1)) continue;
      const Segment& seg = strip.getSegment(s);
      const unsigned stop = seg.stop < total ? seg.stop : total;
      for (unsigned i = seg.start; i < stop; ++i) f(i, k++, n);
    }
  }
  enum Accent : uint8_t { Plain, Halves, Flash };
  Accent accent_ = Plain;
  uint32_t accentA_ = 0, accentB_ = 0, accentFrom_ = 0;

  bool scene(uint8_t eventIndex, const Pair* team, uint8_t preset, uint8_t limit, const Pair* home, bool split,
             Kind kind = Hockey) {
    busy_ = false;
    if (eventIndex >= 12 || preset > 250 || !limit) return fail("Invalid light settings");
    JSONBufferGuard guard;
    if (!guard) { busy_=true; return fail("Controller busy"); }
    if (!ready()) return false;
    const bool first = !captured();
    if (!first && currentPlaylist >= 0) return fail("A playlist is playing");
    if (first && currentPlaylist >= 0) {
      playlist_ = currentPlaylist;
      unloadPlaylist();
    }
    if (first && !capture()) { resumePlaylist(); return false; }
    // A saved scene may change the selected segments and their bounds. Start
    // the next effect from the captured geometry in the same WLED loop pass.
    // A partial preset should also start from the original scene, not the
    // solid base used for the overlay.
    if ((custom_ || (awayColor_ && preset)) && !applyBackup()) return false;
    pDoc->clear();
    accent_ = Plain;
    if (!(preset ? loadPreset(preset) : makeEffect(eventIndex, team, limit, home, split, kind))) {
      if (first) { release(); resumePlaylist(); }
      return false;
    }
    if (!split) awayColor_ = 0;
    applyDocument(preset);
    strip.trigger();
    custom_ = preset != 0;
    pending_ = false;
    error_ = "";
    return true;
  }

  bool fail(const char* message) {
    error_ = message;
    return false;
  }

  void release() {
    p_free(backup_);
    backup_ = nullptr;
    awayColor_ = 0;
    accent_ = Plain;
    custom_ = pending_ = false;
  }

  bool ready() {
    if (realtimeMode) return fail("Showing live data from another source");
    if (nightlightActive) return fail("The turn-off timer is running");
    if (presetNeedsSaving()) return fail("A preset is being saved");
    return true;
  }

  bool capture() {
    // Per-pixel data on frozen segments isn't represented in a WLED preset.
    for (unsigned i = 0; i < strip.getSegmentsNum(); ++i) {
      const Segment& seg = strip.getSegment(i);
      if (seg.isActive() && seg.freeze) return fail("Resume the paused animation first");
    }
    JsonObject root = pDoc->to<JsonObject>();
    serializeState(root, true, true, true, false);
    root.remove("transition");  // preserve exact millisecond setting
    root["tt"] = 0;
    if (bri) root["bri"] = bri;
    if (pDoc->overflowed()) return fail("Too many segments to snapshot");
    const size_t size = measureJson(*pDoc);
    backup_ = static_cast<char*>(p_malloc(size + 1));
    if (!backup_) return fail("Not enough RAM for lighting snapshot");
    // Test the restore path before modifying a single light. In particular,
    // WLED writes raw serialized colors which need extra slots when parsed.
    if (serializeJson(*pDoc, backup_, size + 1) != size || !parseBackup()) {
      release();
      return fail("Cannot round-trip lighting snapshot");
    }
    savedPreset_ = currentPreset;
    savedCycle_ = presetCycCurr;
    savedBri_ = briLast;
    return true;
  }

  bool parseBackup() {
    // A mutable input would enable ArduinoJson zero-copy mode and corrupt
    // the snapshot on the first use, breaking the next goal or Stop.
    return !deserializeJson(*pDoc, static_cast<const char*>(backup_));
  }

  void applyDocument(uint8_t preset) {
    JsonObject root = pDoc->as<JsonObject>();
    deserializeState(root, CALL_MODE_NO_NOTIFY, preset);
    // Main segment can become available only after the saved bounds load.
    if (root.containsKey("mainseg")) strip.setMainSegmentId(root["mainseg"].as<unsigned>());
    currentPreset = preset;
    // A zero-length one-shot transition has no completion callback to reset it.
    if (!transitionActive || !strip.getTransition()) {
      jsonTransitionOnce = false;
      strip.setTransition(transitionDelay);
    }
  }

  bool applyBackup() {
    if (!parseBackup()) return fail("Could not restore the lights");
    applyDocument(savedPreset_);
    presetCycCurr = savedCycle_;
    briLast = savedBri_;
    return true;
  }

  bool loadPreset(uint8_t id) {
    // applyPreset() would queue a second asynchronous load which could fire
    // after Stop. Use the same native reader/decoder synchronously, restricted
    // to scene presets. Never dispatch a macro, playlist or usermod command.
    if (!readObjectFromFileUsingId(getPresetsFileName(), id, pDoc) || pDoc->overflowed())
      return fail("Preset unavailable or too large");
    JsonObject root = pDoc->as<JsonObject>();
    for (JsonPair kv : root) {
      const char* k = kv.key().c_str();
      if (strcmp(k,"seg") && strcmp(k,"on") && strcmp(k,"bri") &&
          strcmp(k,"mainseg") && strcmp(k,"tt") && strcmp(k,"transition") &&
          strcmp(k,"bs") && strcmp(k,"n") && strcmp(k,"ql"))
        return fail("Choose a preset without a playlist or commands");
    }
    if (root["seg"].isNull() && root["bri"].isNull() && root["on"].isNull())
      return fail("That preset is empty");
    if (root["on"].isNull()) root["on"] = true;
    if (!root["transition"].isNull()) {
      if (root["tt"].isNull()) root["tt"] = root["transition"].as<uint16_t>();
      root.remove("transition");
    }
    return !pDoc->overflowed() || fail("Preset too large");
  }

  struct Colors { char abbr[4]; uint32_t primary, secondary; };
  static const Colors* lookup(const char* team) {
    static const Colors teams[] = {
      {"ANA",0xFC4C02,0x111111},
      {"BOS",0xFFB81C,0x000000},
      {"BUF",0x003087,0xFFB81C},
      {"CAR",0xCC0000,0x111111},
      {"CBJ",0x002654,0xCE1126},
      {"CGY",0xC8102E,0xF1BE48},
      {"CHI",0xCF0A2C,0x111111},
      {"COL",0x6F263D,0x236192},
      {"DAL",0x006847,0x111111},
      {"DET",0xCE1126,0xFFFFFF},
      {"EDM",0xFF4C00,0x041E42},
      {"FLA",0xC8102E,0x041E42},
      {"LAK",0x111111,0xA2AAAD},
      {"MIN",0x154734,0xA6192E},
      {"MTL",0xAF1E2D,0x192168},
      {"NJD",0xCE1126,0x111111},
      {"NSH",0xFFB81C,0x041E42},
      {"NYI",0x00539B,0xF47D30},
      {"NYR",0x0038A8,0xCE1126},
      {"OTT",0xC52032,0x111111},
      {"PHI",0xF74902,0x111111},
      {"PIT",0xFCB514,0x111111},
      {"SEA",0x99D9D9,0x001628},
      {"SJS",0x006D75,0xEA7200},
      {"STL",0x002F87,0xFCB514},
      {"TBL",0x002868,0xFFFFFF},
      {"TOR",0x00205B,0xFFFFFF},
      {"UTA",0x71B5E8,0x111111},
      {"VAN",0x00205B,0x00843D},
      {"VGK",0xB4975A,0x333F42},
      {"WPG",0x041E42,0x004C97},
      {"WSH",0xC8102E,0x041E42},
    };
    if (team) for (const auto& c : teams)
      if (strcmp(team, c.abbr) == 0) return &c;
    return nullptr;
  }

 public:
  // The remote gets a native recipe, never a local preset number or pixel data.
  struct Event {
    uint8_t level, fx, speed, intensity, palette;
    uint8_t colors[3][4];
  };
  // Colors that would read as one on a strip: weighted RGB distance.
  static bool alike(uint32_t a, uint32_t b) {
    const int dr = int(a >> 16 & 255) - int(b >> 16 & 255);
    const int dg = int(a >> 8 & 255) - int(b >> 8 & 255);
    const int db = int(a & 255) - int(b & 255);
    return 2*dr*dr + 4*dg*dg + 3*db*db < 9*80*80;
  }
  static bool dark(uint32_t c) { return (c >> 16 & 255) + (c >> 8 & 255) + (c & 255) < 96; }
  // A team's color that stays distinct from the color it is shown against:
  // its primary, else its secondary, else white. Near-black is off on an LED
  // strip, so a visible secondary beats a black primary.
  static uint32_t against(const Pair& p, uint32_t other) {
    if (!dark(p.primary) && !alike(p.primary, other)) return p.primary;
    if (!dark(p.secondary) && !alike(p.secondary, other)) return p.secondary;
    if (!alike(p.primary, other)) return p.primary;
    return alike(0xFFFFFF, other) ? 0x808080 : 0xFFFFFF;
  }
  // Signal color for pressure: penalty amber, red zone red, runners white.
  static uint32_t signal(Kind kind) {
    return kind == Football ? 0xFF0000 : kind == Baseball ? 0xFFFFFF : 0xFFB000;
  }

  // The color says whose moment it is; the motion says what kind.
  //  - Ours (pregame, goal, lead, win, break): our colors.
  //  - Theirs (opponent score, loss): their colors, dim.
  //  - Both (start, period, overtime, crunch time): our color against theirs.
  //  - Pressure (power play, red zone, runners in scoring position): the team
  //    with the chance pulses between its color and the sport's signal color.
  // team: our colors. other: the opponent, or the home side when matchup is set.
  static bool recipe(Event& out, uint8_t eventIndex, const Pair* t, uint8_t limit, const Pair* h,
                     bool matchup=false, Kind kind=Hockey) {
    if (!t || eventIndex >= 12) return false;
    if (matchup) {
      if (!h || (h->primary == t->primary && h->secondary == t->secondary)) return false;
      uint32_t firstColor = t->primary, secondColor = h->primary;
      // Equal primaries would make both halves look like one team. Favor
      // the away secondary unless it's black, then use the home secondary.
      if (firstColor == secondColor) {
        if (t->secondary && t->secondary != 0x111111) firstColor = t->secondary;
        else secondColor = h->secondary;
      }
      // A static, zero-transition base avoids running the previous effect
      // underneath the scoreboard or allocating transition buffers.
      out.level = limit < 60 ? limit : 60;
      out.fx = out.speed = out.intensity = 0;
      set(out, firstColor, secondColor, 0);
      return true;
    }
    // Before the opponent is known (a test, or no game yet), stand in silver.
    static const Pair unknown = {0xC0C0C0, 0x404040};
    const Pair& them = h ? *h : unknown;
    const uint32_t ours = t->primary, white = 0xFFFFFF, black = 0;
    // Our color against theirs, kept distinct when both clubs share a color.
    const uint32_t theirs = against(them, ours);
    const uint32_t flag = signal(kind);
    struct Recipe { uint8_t fx, speed, intensity, level; };
    static const Recipe recipes[] = {
      { 2, 48,110, 75},  // pregame: our colors breathe
      { 3,155,155,125},  // start: wipe ours, then theirs
      {28,190,170,160},  // goal: white chase over our colors
      { 2, 90, 95, 50},  // opponent score: their color breathes, dim
      {12,150,  0,120},  // power play / red zone: ours pulses with the signal
      {12,150,  0,120},  // penalty kill / their red zone: theirs pulses
      { 2, 28,100, 55},  // intermission: our colors, slow
      { 3,165,140,110},  // period: wipe ours, then theirs
      {55,150,160,135},  // overtime: ours, white, theirs
      {10,115,135,110},  // shootout / field goal / take the lead
      {28,145,180,170},  // win: our colors
      { 2, 28, 80, 30}   // loss: their color, slow and dim
    };
    const Recipe& r = recipes[eventIndex];
    out.level = limit < r.level ? limit : r.level;
    out.fx = r.fx;
    out.speed = r.speed;
    out.intensity = r.intensity;
    switch (eventIndex) {
      case 3: case 11: set(out, them.primary, black, black); break;
      case 1: case 7: set(out, ours, theirs, black); break;
      case 8: set(out, ours, white, theirs); break;
      case 2: set(out, white, ours, t->secondary); break;
      case 4:
        // Basketball crunch time has no side: our color against theirs.
        if (kind == Basketball) set(out, ours, theirs, black);
        else set(out, against(*t, flag), flag, black);
        break;
      case 5: set(out, against(them, flag), flag, black); break;
      case 9:
        // A hockey shootout is both teams' moment. Elsewhere it is ours.
        set(out, white, ours, kind == Hockey ? theirs : t->secondary); break;
      default: set(out, ours, t->secondary, white); break;
    }
    return true;
  }
 private:
  static void set(Event& out, uint32_t a, uint32_t b, uint32_t c) {
    const uint32_t rgb[3] = {a, b, c};
    for (unsigned i=0; i<3; ++i) {
      out.colors[i][0] = uint8_t(rgb[i] >> 16);
      out.colors[i][1] = uint8_t(rgb[i] >> 8);
      out.colors[i][2] = uint8_t(rgb[i]);
      out.colors[i][3] = 0;
    }
  }
 private:
  bool makeEffect(uint8_t eventIndex, const Pair* team, uint8_t limit, const Pair* other, bool home, Kind kind) {
    Event r{};
    if (!recipe(r,eventIndex,team,limit,other,home,kind))
      return fail(home ? "Invalid team matchup" : "Unknown team colors");
    JsonObject root = pDoc->to<JsonObject>();
    root["on"] = true;
    root["bri"] = r.level;
    root["tt"] = home ? 0 : 4;
    // Every active segment, or the chosen ones, by ID: WLED's own segment selection doesn't matter.
    JsonArray segs = root.createNestedArray("seg");
    const uint32_t pick = chosen();
    for (unsigned s = 0; s < strip.getSegmentsNum(); ++s) {
      if (!strip.getSegment(s).isActive() || (pick && (s >= 32 || !(pick >> s & 1)))) continue;
      JsonObject seg = segs.createNestedObject();
      seg["id"] = s;
      seg["on"] = true;
      seg["frz"] = false;
      seg["fx"] = r.fx;
      seg["sx"] = r.speed;
      seg["ix"] = r.intensity;
      seg["pal"] = 0;
      JsonArray colors = seg.createNestedArray("col");
      for (auto& color : r.colors) {
        JsonArray row = colors.createNestedArray();
        for (unsigned i=0; i<3; ++i) row.add(color[i]);
      }
    }
    if (pDoc->overflowed()) return fail("Not enough memory for this look");
    if (!segs.size()) return fail("No active zones");
    auto rgb=[](const uint8_t* c) { return uint32_t(c[0])<<16 | uint32_t(c[1])<<8 | c[2]; };
    if (home) {
      awayColor_ = rgb(r.colors[0]);
      homeColor_ = rgb(r.colors[1]);
    } else if (eventIndex == 4 || eventIndex == 5) {
      accent_ = Halves;
      accentA_ = rgb(r.colors[0]);
      accentB_ = rgb(r.colors[1]);
    } else if (eventIndex == 2 || eventIndex == 3 || eventIndex == 9) {
      // Goal, field goal and lead: ours is the second color. Theirs leads.
      accent_ = Flash;
      accentA_ = rgb(r.colors[eventIndex == 3 ? 0 : 1]);
    }
    if (accent_ != Plain) accentFrom_ = millis();
    return true;
  }
};

} // namespace gd
