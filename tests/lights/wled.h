#pragma once
// Host shim, included only by the test translation unit. JSON parsing and
// memory accounting use WLED's real bundled ArduinoJson header.
#include <ArduinoJson-v6.h>
#include <cassert>
#include <cstdlib>
#include <cstring>
#include <string>

constexpr int CALL_MODE_NO_NOTIFY = 5;
bool realtimeMode, nightlightActive, busy, saving, transitionActive, jsonTransitionOnce;
bool noHeap;
uint16_t transitionDelay = 750;
int16_t currentPlaylist = -1;
uint8_t currentPreset = 13, presetCycCurr = 2, bri = 33, briLast = 33;
uint32_t now = 10;
uint32_t millis() { return now; }
void* p_malloc(size_t n) { return noHeap ? nullptr : malloc(n); }
void p_free(void* p) { free(p); }
bool presetNeedsSaving() { return saving; }
void unloadPlaylist() { currentPlaylist = -1; }
int applied = -1;  // last preset queued with applyPreset()
bool applyPreset(uint8_t id, int) { applied = id; return true; }

struct Segment {
  bool freeze = false, selected = true, twoD = false;
  uint16_t start = 0, stop = 60;
  bool isActive() const { return stop > start; }
  bool isSelected() const { return selected; }
  bool is2D() const { return twoD; }
};

struct Strip {
  // Segment 0 is the only one unless a test configures more.
  Segment segs[4];
  Segment& segment = segs[0];
  uint8_t segCount = 1;
  uint16_t transition = 750;
  uint8_t getSegmentsNum() const { return segCount; }
  Segment& getSegment(unsigned i) { assert(i < segCount); return segs[i]; }
  void setMainSegmentId(unsigned i) { assert(i < segCount); }
  void setTransition(uint16_t ms) { transition = ms; }
  uint16_t getTransition() const { return transition; }
  uint8_t getFirstSelectedSegId() const { return 0; }
  uint8_t getBrightness() const { return bri; }
  uint16_t count = 60;
  uint32_t pixels[60] = {};
  unsigned triggers = 0, painted = 0;
  uint16_t getLengthTotal() const { return count; }
  void trigger() { ++triggers; }
  bool framePending=false;
  bool needsUpdate() const { return framePending; }
  void setPixelColor(unsigned i, uint32_t color) {
    assert(i < count && i < 60);
    pixels[i] = color;
    ++painted;
  }
  uint32_t getPixelColor(unsigned i) const {
    assert(i<getLengthTotal());
    return 0x00FF0000u | (i<<8);
  }
} strip;

DynamicJsonDocument doc(24000);
JsonDocument* pDoc = &doc;
struct JSONBufferGuard {
  JSONBufferGuard() { if (!busy) pDoc->clear(); }
  explicit operator bool() const { return !busy; }
};

void serializeState(JsonObject root, bool forPreset, bool withBri, bool withBounds, bool selectedOnly) {
  assert(forPreset && withBri && withBounds && !selectedOnly);
  root["on"] = bool(bri);
  root["bri"] = briLast;
  root["transition"] = transitionDelay / 100;
  auto seg = root.createNestedArray("seg").createNestedObject();
  seg["id"] = 0;
  seg["fx"] = 3;
  seg["col"] = serialized("[[0,1,2],[3,4,5],[6,7,8]]");
}

unsigned writes = 0;
std::string current;
void deserializeState(JsonObject obj, int mode, int) {
  assert(mode == CALL_MODE_NO_NOTIFY);
  ++writes;
  current.clear();
  serializeJson(obj, current);
  bri = obj["bri"] | briLast;
  if (obj["on"] | bool(bri)) {
    if (bri) briLast = bri;
  } else bri = 0;
  if (!obj["tt"].isNull()) strip.setTransition(obj["tt"].as<uint16_t>() * 100);
}

const char* getPresetsFileName() { return "presets.json"; }
bool readObjectFromFileUsingId(const char*, uint8_t id, JsonDocument* d) {
  switch (id) {
    case 1: return !deserializeJson(*d, R"({"on":true,"bri":180,"seg":[{"id":0,"fx":6}],"transition":8,"mainseg":0})");
    case 2: return !deserializeJson(*d, R"({"on":true,"GlowDeck":{"enabled":false}})");
    case 3: return !deserializeJson(*d, R"({"on":true,"playlist":{}})");
    case 4: return !deserializeJson(*d, R"({"on":true,"psave":1})");
    case 5: return !deserializeJson(*d, R"({"win":"FX=2"})");
    case 6: return !deserializeJson(*d, R"({"n":"Empty"})");
    default: return false;
  }
}
