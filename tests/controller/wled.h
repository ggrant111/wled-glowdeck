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
uint16_t udpPort=21324;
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
struct Datagram {
  IPAddress ip;
  uint16_t port;
  std::vector<uint8_t> data;
};
std::vector<Datagram> datagrams;
bool udpFailure=false;
class WiFiUDP {
  Datagram packet{};
 public:
  int beginPacket(IPAddress ip,uint16_t port) {
    if(udpFailure)return 0;
    packet={ip,port,{}};
    return 1;
  }
  size_t write(uint8_t b) {
    assert(packet.port && packet.data.size()<1472);
    packet.data.push_back(b);
    return 1;
  }
  int endPacket() {
    assert(packet.port);
    datagrams.push_back(packet);
    packet={};
    return 1;
  }
  void stop() { packet={}; }
};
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
