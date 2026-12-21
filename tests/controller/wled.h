#pragma once
// Use the same simulated WLED hardware and real ArduinoJson as the lighting tests.
#include "../lights/wled.h"
#include <ctime>
#include <vector>
#include <functional>

#define PROGMEM
#define REGISTER_USERMOD(instance)
using String = std::string;
constexpr int ESP_OK = 0, TOKI_TS_SEC = 1, HTTP_GET = 1;
bool correctPIN = true, WLED_CONNECTED = true;
// WLED's untouched defaults, which GlowDeck renames at startup.
char apSSID[33] = "WLED-AP", serverDescription[33] = "WLED", cmDNS[33] = "x", apPass[65] = "wled1234";
String escapedMac = "a0b1c2d3e4f5";

struct IPAddress {
  uint8_t octets[4]{};
  IPAddress()=default;
  String toString() const {
    return std::to_string(octets[0])+"."+std::to_string(octets[1])+"."+std::to_string(octets[2])+"."+std::to_string(octets[3]);
  }
  IPAddress(uint8_t a,uint8_t b,uint8_t c,uint8_t d):octets{a,b,c,d} {}
  uint8_t operator[](size_t i) const { assert(i<4); return octets[i]; }
  uint8_t& operator[](size_t i) { assert(i<4); return octets[i]; }
};
struct {
  IPAddress localIP() const { return {192,168,1,50}; }
  IPAddress subnetMask() const { return {255,255,255,0}; }
  IPAddress gatewayIP() const { return {192,168,1,1}; }
} WLEDNetwork;
struct {
  unsigned getFreeHeap() const { return 200000; }
  unsigned getMaxAllocHeap() const { return 90000; }
} ESP;
struct {
  unsigned second() const { return 0; } // Never reset the host clock.
  int getTimeSource() const { return 0; }
} toki;

struct Usermod {
  virtual ~Usermod() = default;
  virtual void handleOverlayDraw() {}
  virtual void setup() = 0;
  virtual void loop() = 0;
  virtual void readFromJsonState(JsonObject&) = 0;
  virtual void addToJsonInfo(JsonObject&) = 0;
};
struct AsyncWebServerRequest {
  bool gzip = false, sent = false;
  AsyncWebServerRequest* beginResponse_P(int status, const char*, const uint8_t* data, size_t n) {
    assert(status==200 && n>2 && data[0]==31 && data[1]==139);
    return this;
  }
  void addHeader(const char* key, const char* value) {
    if (!strcmp(key, "Content-Encoding")) gzip = !strcmp(value, "gzip");
  }
  void send(AsyncWebServerRequest* response) { assert(response==this); sent=true; }
};
struct {
  void (*handler)(AsyncWebServerRequest*) = nullptr;
  void on(const char* path, int method, void (*cb)(AsyncWebServerRequest*)) {
    assert(!strcmp(path, "/sports") && method==HTTP_GET);
    handler=cb;
  }
} server;

// The I2S speaker: records what would play. Uploaded sounds are the files in `clipFiles`.
#define GD_HOST_SPEAKER
#include <map>
#include <string>
namespace gd { struct SoundConfig; struct SoundJob; }
std::map<std::string,std::vector<uint8_t>> clipFiles;
namespace gd {
struct Speaker {
  static inline std::vector<std::string> played; // "sound <id> <volume>" or "clip <path> <volume>"
  static inline int opens=0, stops=0;
  static inline const char* refuse=""; // the next open fails with this message
  bool on=false;
  template<class C> const char* open(const C& c) {
    on=false; ++opens;
    if(!c.wired())return "";
    if(*refuse){const char* why=refuse;refuse="";return why;}
    on=true;
    return "";
  }
  void close() { on=false; }
  bool ready() const { return on; }
  template<class J> void play(const J& j) {
    played.push_back(j.path[0] ? "clip "+std::string(j.path)+" "+std::to_string(j.volume)
                               : "sound "+std::to_string(j.sound)+" "+std::to_string(j.volume));
  }
  void stop() { ++stops; }
  bool playing() const { return false; }
  const char* error() const { return ""; }
  int8_t port() const { return on?1:-1; }
  static bool exists(const char* path) { return clipFiles.count(path)>0; }
  static bool rename(const char* from, const char* to) {
    auto f=clipFiles.find(from);
    if(f==clipFiles.end() || clipFiles.count(to))return false;
    clipFiles[to]=f->second;
    clipFiles.erase(f);
    return true;
  }
  static size_t head(const char* path, uint8_t* out, size_t n) {
    auto f=clipFiles.find(path);
    if(f==clipFiles.end())return 0;
    n=std::min(n,f->second.size());
    memcpy(out,f->second.data(),n);
    return n;
  }
  static inline bool lowPower=false; // the last restart was a brownout
  static bool brownout() { return lowPower; }
};
}
