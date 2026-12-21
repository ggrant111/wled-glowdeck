#pragma once
#include "Receivers.h"
#include "Lights.h"
#include "Engine.h"
#include <esp_http_client.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <strings.h>

namespace gd {

// One HTTP exchange at a time. Only this task touches the socket. The WLED
// loop owns the buffer again once it consumes the completion from the queue.
class ReceiverHttp {
  static constexpr int capacity=10240;
  char url[48];
  QueueHandle_t done=nullptr;
  bool exchange() {
    esp_http_client_config_t cfg={};
    cfg.url=url;
    cfg.method=length ? HTTP_METHOD_POST : HTTP_METHOD_GET;
    cfg.disable_auto_redirect=true;
    cfg.timeout_ms=1200;
    cfg.buffer_size=512;
    cfg.buffer_size_tx=512;
    auto h=esp_http_client_init(&cfg);
    if(!h)return false;
    const bool ok=transfer(h);
    esp_http_client_cleanup(h);
    return ok;
  }
  bool transfer(esp_http_client_handle_t h) {
    if(length)esp_http_client_set_header(h,"Content-Type","application/json");
    if(esp_http_client_open(h,length)!=ESP_OK)return false;
    if(length && esp_http_client_write(h,body,length)!=length)return false;
    const auto size=esp_http_client_fetch_headers(h);
    if(size<0 || size>=capacity || esp_http_client_get_status_code(h)!=200)return false;
    const uint32_t start=millis();
    int used=0;
    while(used<capacity && millis()-start<2000) {
      int n=esp_http_client_read(h,body+used,capacity-used);
      if(n<0)return false;
      used+=n;
      if(!n || esp_http_client_is_complete_data_received(h))break;
    }
    if(!used || used>=capacity || !esp_http_client_is_complete_data_received(h) ||
       (size && used!=size))return false;
    body[used]=0;
    return true;
  }
  static void worker(void* ptr) {
    auto* self=static_cast<ReceiverHttp*>(ptr);
    const bool ok=self->exchange();
    xQueueOverwrite(self->done,&ok);
    vTaskDelete(nullptr);
  }
 public:
  char* body=nullptr;
  int length=0;
  bool start(const Receiver& node) {
    if(!node.local())return false;
    if(!done)done=xQueueCreate(1,sizeof(bool));
    if(!done)return false;
    if(!body)body=static_cast<char*>(p_malloc(capacity));
    if(!body)return false;
    const auto& a=node.addr;
    snprintf(url,sizeof(url),"http://%u.%u.%u.%u/json/%s",a[0],a[1],a[2],a[3],length?"state":"si");
    return xTaskCreate(worker,"gdWLED",6144,this,1,nullptr)==pdPASS;
  }
  bool take(bool& ok) { return xQueueReceive(done,&ok,0)==pdTRUE; }
  bool encode() {
    if(pDoc->overflowed())return false;
    length=serializeJson(*pDoc,body,capacity);
    return length>0 && length<capacity;
  }
  void release() {
    if(body)p_free(body);
    body=nullptr;
    length=0;
  }
};

// Store only the values that the event overwrites. Never replay an arbitrary
// response, preset command or device configuration to the receiver.
struct RemoteScene {
  struct SegmentState {
    uint8_t id;
    bool on;
    Lights::Event effect;
  };
  static constexpr unsigned maximum=12;
  SegmentState segments[maximum];
  char mac[13]={};
  uint8_t count=0, level=0, preset=0;
  bool on=false;

  bool capture(JsonObject state,const char* hardware) {
    JsonArray list=state["seg"].as<JsonArray>();
    if(!list.size() || list.size()>maximum || !state["on"].is<bool>() ||
       !state["bri"].is<uint8_t>())return false;
    unsigned n=0;
    for(JsonObject item:list) {
      if(!item["id"].is<uint8_t>() || !item["on"].is<bool>() ||
         !item["fx"].is<uint8_t>() || !item["sx"].is<uint8_t>() ||
         !item["ix"].is<uint8_t>() || !item["pal"].is<uint8_t>() ||
         item["col"].size()!=3)return false;
      auto& s=segments[n];
      s.id=item["id"];
      if(n && s.id<=segments[n-1].id)return false;
      s.on=item["on"];
      auto& e=s.effect;
      e.fx=item["fx"];
      e.speed=item["sx"];
      e.intensity=item["ix"];
      e.palette=item["pal"];
      for(unsigned i=0;i<3;i++) {
        JsonArray row=item["col"][i].as<JsonArray>();
        if(row.size()!=3 && row.size()!=4)return false;
        e.colors[i][3]=0;
        for(unsigned j=0;j<row.size();j++) {
          if(!row[j].is<uint8_t>())return false;
          e.colors[i][j]=row[j];
        }
      }
      n++;
    }
    count=n;
    on=state["on"];
    level=state["bri"];
    preset=state["ps"].as<uint8_t>();
    strcpy(mac,hardware);
    return true;
  }

  bool prepare(ReceiverHttp& http,const char* configured,const Lights::Event* event) {
    auto state=(*pDoc)["state"].as<JsonObject>();
    auto info=(*pDoc)["info"].as<JsonObject>();
    const char* actual=info["mac"]|"";
    const char* expected=count ? mac : configured;
    if(strlen(actual)!=12 || !strcmp(actual,"000000000000") || strspn(actual,"0123456789abcdefABCDEF")!=12 ||
       (*expected && strcasecmp(actual,expected)) || state.isNull() ||
       info["live"].as<bool>() || state["nl"]["on"].as<bool>() || (state["pl"]|-1)>=0)
      return false;
    for(JsonObject item:state["seg"].as<JsonArray>())if(item["frz"].as<bool>())return false;
    if(!count && (!event || !capture(state,actual)))return false;
    // Never apply saved settings to a different list of segment IDs.
    if(state["seg"].size()!=count)return false;
    for(unsigned i=0;i<count;i++)
      if((state["seg"][i]["id"]|-1)!=segments[i].id)return false;
    JsonObject root=pDoc->to<JsonObject>();
    root["on"]=event || on;
    root["bri"]=event ? event->level : level;
    root["tt"]=0;
    root.createNestedObject("udpn")["nn"]=true;
    if(!event && preset && preset<=250)root["pd"]=preset;
    auto list=root.createNestedArray("seg");
    for(unsigned i=0;i<count;i++) {
      const auto& s=segments[i];
      const auto& e=event ? *event : s.effect;
      auto seg=list.createNestedObject();
      seg["id"]=s.id;
      seg["on"]=event || s.on;
      seg["fx"]=e.fx;
      seg["sx"]=e.speed;
      seg["ix"]=e.intensity;
      seg["pal"]=e.palette;
      auto colors=seg.createNestedArray("col");
      for(auto& rgbw:e.colors) {
        auto row=colors.createNestedArray();
        for(uint8_t v:rgbw)row.add(v);
      }
    }
    return http.encode();
  }
};

// Coalesce to the current event. A goal interrupting a power play reuses
// the same snapshots. Only returning to ordinary play or Stop releases them.
class NativeReceivers {
  static constexpr uint8_t eventAttempts=3, restoreAttempts=6;
  struct Slot {
    RemoteScene original{};
    Effect applied=None;
    bool touched=false, stale=false; // stale: resend() came while this write was in flight
    uint8_t failures=0;
    uint32_t retry=0;
  } slots[Receivers::maximum];
  ReceiverHttp http;
  enum PhaseIO : uint8_t {Idle, Reading, Writing} phase=Idle;
  unsigned next=0, index=0;
  Effect desired=None, sent=None;
  bool ready=false, result=false;
  const char* warning="";
  Receiver destination, problem;

  void advance() {
    next=(index+1)%Receivers::maximum;
    phase=Idle;
    ready=false;
    http.release();
  }
  void failed(uint32_t now) {
    auto& s=slots[index];
    s.stale=false;
    if(!s.touched)s.original.count=0;
    if(!*warning)problem=destination;
    if(++s.failures>=(desired==None?restoreAttempts:eventAttempts)) {
      problem=destination;
      if(desired==None) {
        warning="Restore failed. Check receiver scenes";
        s.touched=false;
        s.original.count=0;
        s.applied=None;
      } else warning="Receiver skipped. Check IP, MAC and WLED state";
    }
    s.retry=now+(1000UL<<(s.failures-1));
    advance();
  }
 public:
  bool busy() const { return phase!=Idle; }
  // Send the current event again, for example after the strip order changes. Captured scenes are kept.
  void resend() {
    for(auto& s:slots)s.applied=None;
    if(busy())slots[index].stale=true;
  }
  bool pending() const {
    if(busy())return true;
    for(const auto& s:slots)if(s.touched)return true;
    return false;
  }
  uint8_t active() const {
    uint8_t n=0;
    for(const auto& s:slots)if(s.applied!=None)n++;
    return n;
  }
  const Receiver& failedNode() const { return problem; }
  const char* error() const {
    if(*warning)return warning;
    for(const auto& s:slots)if(s.failures)return "Receiver unavailable. Retrying";
    return "";
  }

  void loop(const Receivers& targets,const Identity* ids,Effect want,const Lights::Pair* team,
            uint8_t limit,bool identify,uint32_t now,bool feedBusy,
            const Lights::Pair* away=nullptr,const Lights::Pair* home=nullptr,
            const Lights::Pair* them=nullptr,Kind kind=Hockey) {
    if(want!=desired) {
      desired=want;
      if(want!=None)warning="";
      for(auto& s:slots)s.failures=0;
    }
    if(busy()) {
      // A web response may hold WLED's JSON lock. Keep the completion and
      // the response buffer until the loop can safely parse them.
      if(!ready)ready=http.take(result);
      if(!ready)return;
      auto& s=slots[index];
      if(phase==Reading && desired!=sent) {
        advance(); // Stop or a newer event superseded this read.
      } else {
        if(!result){failed(now);return;}
        JSONBufferGuard guard;
        if(!guard)return;
        if(deserializeJson(*pDoc,http.body)){failed(now);return;}
        if(phase==Reading) {
          Lights::Event event{};
          if(identify) {
            event.level=limit;
            event.colors[0][1]=event.colors[0][2]=255;
          } else if(sent==Matchup) {
            // WLED's Percent effect at 50% splits each segment: away color, then home.
            if(!Lights::recipe(event,0,away,limit,home,true)){failed(now);return;}
            event.fx=98; event.speed=255; event.intensity=50;
          } else if(sent!=None && !Lights::recipe(event,sent,team,limit,them,false,kind)) {
            failed(now);return;
          }
          if(!s.original.prepare(http,ids[index].mac,sent==None?nullptr:&event) ||
             !http.start(destination)) { failed(now);return; }
          // A lost POST acknowledgement can still mean the lights changed.
          s.touched=true;
          s.applied=None;
          phase=Writing;
          ready=false;
          return;
        }
        if(!(*pDoc)["success"].is<bool>() || !(*pDoc)["success"].as<bool>()){failed(now);return;}
        s.applied=s.stale?None:sent;
        s.stale=false;
        s.failures=0;
        if(sent==None) {
          s.touched=false;
          s.original.count=0;
        }
        advance();
      }
    }
    if(feedBusy || (desired==None && !pending()))return;
    for(unsigned n=0;n<Receivers::maximum;n++) {
      index=(next+n)%Receivers::maximum;
      auto& s=slots[index];
      if(!targets.list[index].leds || (desired==None ? !s.touched : s.applied==desired))continue;
      if(s.failures && (!due(now,s.retry) || (desired!=None && s.failures>=eventAttempts)))continue;
      sent=desired;
      destination=targets.list[index];
      if(ESP.getFreeHeap()<32000 || !http.start(destination)){failed(now);return;}
      phase=Reading;
      break;
    }
  }
};

} // namespace gd
