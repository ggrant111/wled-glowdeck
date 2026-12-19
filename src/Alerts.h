#pragma once
#include <esp_http_client.h>
#include <esp_crt_bundle.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <string.h>
#include <stdio.h>

namespace gd {

// Phone alerts through ntfy (https://ntfy.sh or a self-hosted server).
// The loop composes each message; a short-lived task makes one HTTPS POST of
// ntfy's JSON publish format. The caller keeps it from overlapping the score
// feed or receiver requests, so only one TLS session is alive at a time.
class Alerts {
 public:
  static constexpr unsigned urlSize=96;
  // https://host[:port]/topic, topic letters, digits, _ and -.
  static bool valid(const char* url) {
    if(!url)return false;
    if(!*url)return true; // alerts off
    const size_t n=strlen(url);
    if(n>=urlSize || strncmp(url,"https://",8))return false;
    const char* host=url+8;
    const char* slash=strchr(host,'/');
    if(!slash || slash==host)return false;
    for(const char* c=host;c<slash;++c)
      if(!((*c>='a'&&*c<='z')||(*c>='0'&&*c<='9')||*c=='.'||*c=='-'||*c==':'))return false;
    const char* topic=slash+1;
    if(!*topic || strlen(topic)>64)return false;
    for(const char* c=topic;*c;++c)
      if(!((*c>='a'&&*c<='z')||(*c>='A'&&*c<='Z')||(*c>='0'&&*c<='9')||*c=='_'||*c=='-'))return false;
    return true;
  }
  // Title and text are plain ASCII from GlowDeck's own tables and team codes.
  bool queue(const char* url,const char* title,const char* text,const char* tags,uint8_t priority,
             const char* click,uint32_t now) {
    if(!url || !*url || !valid(url))return false;
    Message m{};
    const char* slash=strchr(url+8,'/');
    snprintf(m.server,sizeof(m.server),"%.*s/",int(slash-url),url);
    const int n=snprintf(m.body,sizeof(m.body),
      "{\"topic\":\"%s\",\"title\":\"%s\",\"message\":\"%s\",\"tags\":[\"%s\"],\"priority\":%u%s%s%s}",
      slash+1,title,text,tags,priority,click?",\"click\":\"":"",click?click:"",click?"\"":"");
    if(n<=0 || n>=int(sizeof(m.body)))return false;
    m.at=now;
    if(count==depth){head=(head+1)%depth;--count;} // keep the newest
    ring[(head+count)%depth]=m;
    ++count;
    return true;
  }
  bool busy() const { return running; }
  bool pending() const { return running || count; }
  const char* error() const { return failure; }
  uint32_t sentAt() const { return delivered; }
  // othersBusy: the feed or a receiver exchange holds the network.
  void loop(bool othersBusy,uint32_t now,unsigned freeHeap) {
    if(running) {
      bool ok=false;
      if(xQueueReceive(done,&ok,0)!=pdTRUE)return;
      running=false;
      failure=ok?"":"Alert not delivered. Check the ntfy URL and internet access";
      if(ok)delivered=now?now:1;
      return;
    }
    while(count && now-ring[head].at>90000){head=(head+1)%depth;--count;} // too old to matter
    if(!count || othersBusy)return;
    if(freeHeap<40000){failure="Alert waiting for memory";return;}
    if(!done)done=xQueueCreate(1,sizeof(bool));
    if(!done)return;
    job=ring[head];
    head=(head+1)%depth;
    --count;
    running=xTaskCreate(worker,"gdAlert",6144,this,1,nullptr)==pdPASS;
    if(!running)failure="Alert not sent. Not enough memory";
  }
 private:
  static constexpr unsigned depth=3;
  struct Message {
    char server[urlSize];
    char body[320];
    uint32_t at;
  };
  Message ring[depth];
  Message job;
  uint8_t head=0, count=0;
  bool running=false;
  QueueHandle_t done=nullptr;
  const char* failure="";
  uint32_t delivered=0;

  bool send() {
    esp_http_client_config_t cfg={};
    cfg.url=job.server;
    cfg.method=HTTP_METHOD_POST;
    cfg.timeout_ms=7000;
    cfg.buffer_size=512;
    cfg.buffer_size_tx=512;
    cfg.disable_auto_redirect=true;
    cfg.crt_bundle_attach=esp_crt_bundle_attach;
    cfg.user_agent="GlowDeck/2 WLED";
    esp_http_client_handle_t h=esp_http_client_init(&cfg);
    if(!h)return false;
    esp_http_client_set_header(h,"Content-Type","application/json");
    const int n=int(strlen(job.body));
    const bool ok=esp_http_client_open(h,n)==ESP_OK && esp_http_client_write(h,job.body,n)==n &&
                  esp_http_client_fetch_headers(h)>=0 && esp_http_client_get_status_code(h)==200;
    esp_http_client_cleanup(h);
    return ok;
  }
  static void worker(void* ptr) {
    auto* self=static_cast<Alerts*>(ptr);
    const bool ok=self->send();
    xQueueOverwrite(self->done,&ok);
    vTaskDelete(nullptr);
  }
};

} // namespace gd
