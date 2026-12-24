// The scene a preset holds: written with the preset, played from it, and never in need of a slot.
// Uses the firmware's own SceneStore.h and WLED's ArduinoJson, with small stand-ins for the ESP32.
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include <string>
#include "ArduinoJson-v6.h"
#define portMUX_TYPE int
#define portMUX_INITIALIZER_UNLOCKED 0
#define portENTER_CRITICAL(m) (void)(m)
#define portEXIT_CRITICAL(m) (void)(m)
#define pdTRUE 1
#define HTTP_GET 1
typedef void* QueueHandle_t;
static unsigned char queued[1024];static size_t queuedSize=0,itemSize=0;
static QueueHandle_t xQueueCreate(int,size_t n){itemSize=n;return queued;}
static int xQueueSend(QueueHandle_t,const void* p,int){if(queuedSize)return 0;memcpy(queued,p,itemSize);queuedSize=itemSize;return 1;}
static int xQueueReceive(QueueHandle_t,void* p,int){if(!queuedSize)return 0;memcpy(p,queued,itemSize);queuedSize=0;return 1;}
static int fileWrites=0;
struct File {explicit operator bool()const{return false;}size_t size(){return 0;}size_t read(uint8_t*,size_t){return 0;}size_t write(const uint8_t*,size_t){return 0;}void close(){}};
struct FS {File open(const char*,const char* m){if(*m=='w')++fileWrites;return File();}} WLED_FS;
static std::string page;
struct AsyncResponseStream {void addHeader(const char*,const char*){}void print(const char* s){page+=s;}template<class...A>void printf(const char* f,A...a){char b[1400];snprintf(b,sizeof b,f,a...);page+=b;}};
struct AsyncWebServerRequest {AsyncResponseStream s;AsyncResponseStream* beginResponseStream(const char*){return &s;}void send(AsyncResponseStream*){}};
struct Server {void (*get)(AsyncWebServerRequest*)=nullptr;void on(const char*,int,void(*f)(AsyncWebServerRequest*)){get=f;}} server;
static bool correctPIN=false;                                  // locked: recalling a preset must not need it
#include "../../src/SceneStore.h"
using namespace gd::scenes;
static Custom scene(const char* name,uint32_t color,bool timeline){
  Custom c={};strncpy(c.name,name,sizeof(c.name)-1);c.base=0x07030509;
  c.scene=preset(gd::layered::Ribbon,{80,80,50,22,13,false,false,false});
  c.scene.background=255;for(unsigned i=0;i<c.scene.count;i++){c.scene.layers[i].source=Source::Gradient;c.from[i]=color+i;c.to[i]=0x10ffb400u+i;}
  if(timeline){c.timeline.duration=100;c.timeline.count=1;c.timeline.keys[0]={0xff007700,0x114499ff,20,5120,0,2,1,125,66,20};}
  return c;
}
static bool same(const Custom& a,const Custom& b){char x[TimelinePayloadBytes*2+1],y[TimelinePayloadBytes*2+1];hexOf(a,x);hexOf(b,y);return !strcmp(x,y);}
static std::string save(const char* state){DynamicJsonDocument d(16384);assert(!deserializeJson(d,state));addToPreset(d.as<JsonObject>());assert(!d.overflowed());std::string s;serializeJson(d,s);return s;}
static void recall(const std::string& s){DynamicJsonDocument d(16384);assert(!deserializeJson(d,s));JsonObject o=d.as<JsonObject>();readCommand(o);}
int main(){
  setup();
  const Custom a=scene("Jingle Bells",0x00c91c35,true),b=scene("Stars",0x000000ff,false),empty={};
  char raw[TimelinePayloadBytes*2+1];hexOf(a,raw);Custom check={};
  assert(valid(a)&&valid(b)&&parseHex(raw,check)&&same(a,check));
  // Live scene, all eight slots taken: the preset carries it, on every segment that plays it.
  for(int i=0;i<SlotCount;i++)bank[i].custom=scene("Slot",0x00100000u+i*256,false);
  bank[LiveSlot].custom=a;
  const std::string live=save("{\"on\":true,\"bri\":128,\"seg\":[{\"id\":0,\"start\":0,\"stop\":50,\"fx\":232,\"c3\":8},{\"id\":1,\"fx\":0,\"c3\":3},{\"id\":2,\"fx\":232,\"c3\":8},{\"stop\":0}]}");
  assert(live.find(raw)!=std::string::npos&&live.find("\"c3\":3")!=std::string::npos&&live.find('\n')==std::string::npos);
  bank[LiveSlot].custom=b;const uint32_t before=bank[LiveSlot].revision;
  recall(live);assert(same(bank[LiveSlot].custom,a)&&bank[LiveSlot].revision==before+1);
  recall(live);assert(bank[LiveSlot].revision==before+1);          // the same preset again: no jump back to the start
  assert(!queuedSize&&!fileWrites&&!correctPIN);                    // RAM only, at once, PIN or not
  // After a reboot nothing is live, and the preset still plays.
  bank[LiveSlot].custom=empty;recall(live);assert(same(bank[LiveSlot].custom,a));
  // A scene from a slot becomes part of the preset too, so the slot can be reused.
  const std::string slot=save("{\"seg\":[{\"fx\":232,\"c3\":5},{\"fx\":232,\"c3\":5}]}");
  const Custom five=bank[5].custom;bank[5].custom=empty;recall(slot);
  assert(same(bank[LiveSlot].custom,five)&&slot.find("\"c3\":5")==std::string::npos&&slot.find("\"c3\":8")!=std::string::npos);
  // Two saved scenes at once keep their slots. Live next to a saved one: the live one travels.
  assert(save("{\"seg\":[{\"fx\":232,\"c3\":1},{\"fx\":232,\"c3\":2}]}")=="{\"seg\":[{\"fx\":232,\"c3\":1},{\"fx\":232,\"c3\":2}]}");
  bank[LiveSlot].custom=b;const std::string mixed=save("{\"seg\":[{\"fx\":232,\"c3\":1},{\"fx\":232,\"c3\":8},{\"fx\":232,\"c3\":2}]}");
  hexOf(b,raw);assert(mixed.find(raw)!=std::string::npos&&mixed.find("\"c3\":1")!=std::string::npos&&mixed.find("\"c3\":2")!=std::string::npos);
  // Ordinary presets, empty scenes and switched-off segments are left as they were.
  for(const char* s:{"{\"seg\":[{\"fx\":9,\"c3\":8}]}","{\"on\":true}","{\"seg\":[{\"fx\":232,\"stop\":0,\"c3\":8}]}"})assert(save(s)==s);
  bank[LiveSlot].custom=empty;assert(save("{\"seg\":[{\"fx\":232,\"c3\":8}]}")=="{\"seg\":[{\"fx\":232,\"c3\":8}]}");
  // Damaged data changes nothing.
  bank[LiveSlot].custom=b;std::string bad=live;bad[bad.find("\"data\":\"")+12]='z';
  recall(bad);recall("{\"gdScene\":{\"data\":\"00\"}}");recall("{\"gdScene\":{}}");recall("{\"gdScene\":5}");recall("{\"gdScene\":{\"data\":\""+std::string(PayloadBytes*2,'0')+"\"}}");
  assert(same(bank[LiveSlot].custom,b));
  // The editor's own commands still work, and still need the PIN for a slot.
  hexOf(a,raw);recall(std::string("{\"gdScene\":{\"id\":7,\"slot\":2,\"expected\":0,\"data\":\"")+raw+"\"}}");assert(lastId==7&&lastResult==Locked&&!queuedSize);
  char now[TimelinePayloadBytes*2+1];hexOf(bank[LiveSlot].custom,now);uint8_t bytes[TimelinePayloadBytes];const unsigned n=encodeRecord(bank[LiveSlot].custom,bytes);
  recall(std::string("{\"gdScene\":{\"id\":8,\"slot\":8,\"expected\":")+std::to_string(crc(bytes,n))+",\"data\":\""+raw+"\"}}");assert(queuedSize);loop();assert(lastResult==Saved&&same(bank[LiveSlot].custom,a));
  AsyncWebServerRequest r;server.get(&r);DynamicJsonDocument d(32768);assert(!deserializeJson(d,page));assert(d["presetScenes"]==true&&d["liveSlot"]==8&&d["slots"].size()==8&&d["live"]==raw);
  puts("presets hold their own scenes: saved, recalled, after a reboot, with all slots full");
}
