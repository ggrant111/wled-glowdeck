#pragma once
#include "NhlParser.h"
#include <esp_http_client.h>
#include <esp_crt_bundle.h>
#include <sys/time.h>
#include <strings.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>

namespace gd {
// Only POD copies cross the task boundary. No WLED or JSON document access
// from the HTTP task. At most one connection, no request when disarmed except Refresh.
struct Reply {
  uint32_t ticket=0;
  Game game;
  const char* error=nullptr;
  int status=0;
};
class Feed {
  struct Request {
    QueueHandle_t replies;
    uint32_t ticket, gameId;
    char team[4];
  };
  Request job{};
  bool running=false;
  // /now is normally a 307 to the league's calendar date. Only accept that
  // date on the exact same API path. Never request an arbitrary Location.
  struct Redirect {
    const char* url;
    char day[11];
    bool seen;
  };
  static esp_err_t header(esp_http_client_event_t* e) {
    if(e->event_id!=HTTP_EVENT_ON_HEADER || !e->header_key ||
       strcasecmp(e->header_key,"Location"))return ESP_OK;
    auto& to=*static_cast<Redirect*>(e->user_data);
    const char* value=e->header_value;
    if(to.seen || !value){to.day[0]=0;return ESP_OK;}
    to.seen=true;
    const char* base=to.url;
    if(*value=='/')base+=sizeof("https://api-web.nhle.com")-1;
    const size_t n=strlen(base)-3;
    if(strcmp(base+n,"now") || strncmp(value,base,n) || strlen(value+n)!=10)return ESP_OK;
    const char* day=value+n;
    for(int i=0;i<10;++i) {
      if((i==4 || i==7) ? day[i]!='-' : (day[i]<'0'||day[i]>'9'))return ESP_OK;
    }
    memcpy(to.day,day,sizeof(to.day));
    return ESP_OK;
  }
  static const char* fetch(const Request& q,Reply& reply) {
    char url[96], day[11]="now";
    bool weekly=false;
    // At most one dated redirect and one fallback, with only one TLS client
    // alive at a time. Live game requests go directly to the landing endpoint.
    for(unsigned step=0;step<3;++step) {
      if(q.gameId)snprintf(url,sizeof(url),"https://api-web.nhle.com/v1/gamecenter/%lu/landing",(unsigned long)q.gameId);
      else if(weekly)snprintf(url,sizeof(url),"https://api-web.nhle.com/v1/club-schedule/%s/week/%s",q.team,day);
      else snprintf(url,sizeof(url),"https://api-web.nhle.com/v1/score/%s",day);
      Redirect to{url,{},false};
      esp_http_client_config_t cfg={};
      cfg.url=url;
      cfg.buffer_size=1024;
      cfg.buffer_size_tx=512;
      cfg.timeout_ms=7000;
      cfg.disable_auto_redirect=true;
      cfg.event_handler=header;
      cfg.user_data=&to;
      cfg.crt_bundle_attach=esp_crt_bundle_attach;
      cfg.user_agent="GlowDeck/2 WLED";
      reply.status=0;
      esp_http_client_handle_t h=esp_http_client_init(&cfg);
      if(!h)return "Not enough memory for HTTPS";
      const char* error=readBody(h,q,reply);
      esp_http_client_cleanup(h);
      const int code=reply.status;
      if(!q.gameId && (code==301 || code==302 || code==307 || code==308)) {
        if(!to.day[0] || strcmp(day,"now"))return "Unexpected NHL redirect";
        memcpy(day,to.day,sizeof(day));
        continue;
      }
      if(error || q.gameId || reply.game.id || weekly)return error;
      weekly=true; // Healthy daily scoreboard, but this team is off today.
    }
    return "Unexpected NHL redirect";
  }
  static const char* readBody(esp_http_client_handle_t h,const Request& q,Reply& reply) {
    const uint32_t began=millis();
    esp_http_client_set_header(h,"Accept","application/json");
    esp_http_client_set_header(h,"Accept-Encoding","identity");
    if(esp_http_client_open(h,0)!=ESP_OK)return "NHL TLS or network failure";
    const int64_t length=esp_http_client_fetch_headers(h);
    if(length<0)return "NHL headers unavailable";
    reply.status=esp_http_client_get_status_code(h);
    if(reply.status!=200)return "NHL HTTP error";
    constexpr uint32_t maxBody=512*1024;
    if(length>maxBody)return "NHL response too large";
    NhlParser parser(q.team,q.gameId!=0);
    char chunk[768];
    uint32_t used=0;
    for(;;) {
      if(millis()-began>18000)return "NHL request timeout";
      const int n=esp_http_client_read(h,chunk,sizeof(chunk));
      if(n<=0) {
        if(n==0 && esp_http_client_is_complete_data_received(h))break;
        return "Incomplete NHL response";
      }
      used+=unsigned(n);
      if(used>maxBody)return "NHL response too large";
      if(!parser.feed(chunk,n))return "Invalid NHL response";
    }
    if(length>0 && used!=length)return "Truncated NHL response";
    if(!parser.finish(reply.game) || (q.gameId && q.gameId!=reply.game.id))
      return "Unrecognized NHL game";
    return nullptr;
  }
  static void worker(void* ptr) {
    const Request q=*static_cast<Request*>(ptr);
    Reply reply;
    reply.ticket=q.ticket;
    reply.error=fetch(q,reply);
    xQueueOverwrite(q.replies,&reply);
    vTaskDelete(nullptr);
  }
public:
  bool busy() const { return running; }
  bool take(Reply& r) {
    if(!running || xQueueReceive(job.replies,&r,0)!=pdTRUE)return false;
    running=false;
    return true;
  }
  const char* start(uint32_t ticket,const char* team,uint32_t gameId) {
    if(!WLED_CONNECTED)return "Waiting for network";
    // WLED maintains its own UTC clock. Seed the IDF clock for X.509 checks.
    const uint32_t utc=toki.second();
    if(utc>1704067200UL && toki.getTimeSource()>=TOKI_TS_SEC) {
      if(llabs(int64_t(time(nullptr))-utc)>60) {
        timeval now={static_cast<time_t>(utc),0};
        settimeofday(&now,nullptr);
      }
    }
    if(time(nullptr)<1704067200)return "Waiting for NTP clock sync";
    if(ESP.getFreeHeap()<60000 || ESP.getMaxAllocHeap()<18000)
      return "Low heap for TLS. Reduce LED load";
    if(!job.replies)job.replies=xQueueCreate(1,sizeof(Reply));
    if(!job.replies)return "Could not allocate NHL queue";
    job.ticket=ticket;
    job.gameId=gameId;
    memcpy(job.team,team,4);
    running=xTaskCreate(worker,"gdNHL",12288,&job,1,nullptr)==pdPASS;
    return running?nullptr:"Not enough RAM for NHL task";
  }
};
}
