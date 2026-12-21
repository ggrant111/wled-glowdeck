#pragma once
#include "NhlParser.h"
#include "EspnParser.h"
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
  uint32_t group=0; // ESPN conference, learned from the team endpoint
};
class Feed {
  struct Request {
    QueueHandle_t replies;
    uint32_t ticket, gameId, group;
    uint8_t league;
    bool scan; // ESPN: read the full daily scoreboard, not just the team endpoint
    char team[8]; // NHL abbreviation or ESPN team id
  };
  struct Messages { const char *tls,*headers,*http,*large,*timeout,*incomplete,*invalid,*truncated; };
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
    if(q.league)return fetchEspn(q,reply);
    char url[96], day[11]="now";
    // Discovery reads the team's 7-day schedule starting today (about 5 KB),
    // not the league's daily scoreboard with every goal (60-150 KB). A live
    // or pregame game is then followed on its landing endpoint (about 15 KB).
    // At most one dated redirect, with only one TLS client alive at a time.
    for(unsigned step=0;step<2;++step) {
      if(q.gameId)snprintf(url,sizeof(url),"https://api-web.nhle.com/v1/gamecenter/%lu/landing",(unsigned long)q.gameId);
      else snprintf(url,sizeof(url),"https://api-web.nhle.com/v1/club-schedule/%s/week/%s",q.team,day);
      Redirect to{url,{},false};
      reply.status=0;
      esp_http_client_handle_t h=client(url,&to);
      if(!h)return "Not enough memory for HTTPS";
      const char* error=readNhl(h,q,reply);
      esp_http_client_cleanup(h);
      const int code=reply.status;
      if(!q.gameId && (code==301 || code==302 || code==307 || code==308)) {
        if(!to.day[0] || strcmp(day,"now"))return "Unexpected NHL redirect";
        memcpy(day,to.day,sizeof(day));
        continue;
      }
      return error;
    }
    return "Unexpected NHL redirect";
  }
  static esp_http_client_handle_t client(const char* url,void* redirect) {
    esp_http_client_config_t cfg={};
    cfg.url=url;
    cfg.buffer_size=1024;
    cfg.buffer_size_tx=512;
    cfg.timeout_ms=7000;
    cfg.disable_auto_redirect=true;
    if(redirect){cfg.event_handler=header;cfg.user_data=redirect;}
    cfg.crt_bundle_attach=esp_crt_bundle_attach;
    cfg.user_agent="GlowDeck/2 WLED";
    return esp_http_client_init(&cfg);
  }
  template<class Parser>
  static const char* readBody(esp_http_client_handle_t h,Parser& parser,Reply& reply,const Messages& m) {
    const uint32_t began=millis();
    esp_http_client_set_header(h,"Accept","application/json");
    esp_http_client_set_header(h,"Accept-Encoding","identity");
    if(esp_http_client_open(h,0)!=ESP_OK)return m.tls;
    const int64_t length=esp_http_client_fetch_headers(h);
    if(length<0)return m.headers;
    reply.status=esp_http_client_get_status_code(h);
    if(reply.status!=200)return m.http;
    constexpr uint32_t maxBody=512*1024;
    if(length>maxBody)return m.large;
    char chunk[768];
    uint32_t used=0;
    for(;;) {
      if(millis()-began>18000)return m.timeout;
      const int n=esp_http_client_read(h,chunk,sizeof(chunk));
      if(n<=0) {
        if(n==0 && esp_http_client_is_complete_data_received(h))break;
        return m.incomplete;
      }
      used+=unsigned(n);
      if(used>maxBody)return m.large;
      if(!parser.feed(chunk,n))return m.invalid;
    }
    if(length>0 && used!=length)return m.truncated;
    return nullptr;
  }
  static const char* readNhl(esp_http_client_handle_t h,const Request& q,Reply& reply) {
    static const Messages m={"NHL TLS or network failure","NHL headers unavailable","NHL HTTP error",
      "NHL response too large","NHL request timeout","Incomplete NHL response","Invalid NHL response",
      "Truncated NHL response"};
    NhlParser parser(q.team,q.gameId!=0);
    if(const char* error=readBody(h,parser,reply,m))return error;
    if(!parser.finish(reply.game) || (q.gameId && q.gameId!=reply.game.id))
      return "Unrecognized NHL game";
    return nullptr;
  }
  // One ESPN request. Board and team responses may hold no game for the team.
  static const char* espn(const Request& q,Reply& reply,EspnParser::Mode mode,uint32_t group,Game& out) {
    static const Messages m={"ESPN TLS or network failure","ESPN headers unavailable","ESPN HTTP error",
      "ESPN response too large","ESPN request timeout","Incomplete ESPN response","Invalid ESPN response",
      "Truncated ESPN response"};
    const League& league=leagues[q.league];
    char url[160];
    const char* base="https://site.api.espn.com/apis/site/v2/sports/";
    if(mode==EspnParser::Single)snprintf(url,sizeof(url),"%s%s/scoreboard/%lu",base,league.path,(unsigned long)q.gameId);
    else if(mode==EspnParser::TeamInfo)snprintf(url,sizeof(url),"%s%s/teams/%s",base,league.path,q.team);
    else if(group)snprintf(url,sizeof(url),"%s%s/scoreboard?groups=%lu",base,league.path,(unsigned long)group);
    else snprintf(url,sizeof(url),"%s%s/scoreboard",base,league.path);
    reply.status=0;
    esp_http_client_handle_t h=client(url,nullptr);
    if(!h)return "Not enough memory for HTTPS";
    EspnParser parser(q.team,mode,league.kind,league.regulation,uint32_t(time(nullptr)));
    const char* error=readBody(h,parser,reply,m);
    esp_http_client_cleanup(h);
    if(error)return error;
    out=Game();
    if(!parser.finish(out) || (mode==EspnParser::Single && out.id!=q.gameId))return "Unrecognized ESPN game";
    if(mode==EspnParser::TeamInfo)reply.group=parser.group();
    return nullptr;
  }
  // A known game is followed by id: one event, about 25 KB. The daily
  // scoreboard is 70-270 KB uncompressed, so it is read only on a scan (after
  // arming or a reset), when a game may already be in progress: the team
  // endpoint's nextEvent skips a game once it starts. Otherwise the team
  // endpoint (6-20 KB) names the next game.
  static const char* fetchEspn(const Request& q,Reply& reply) {
    if(q.gameId)return espn(q,reply,EspnParser::Single,0,reply.game);
    const bool college=leagues[q.league].college;
    Game next;
    bool team=false;
    reply.group=q.group;
    if(!q.scan || (college && !q.group)) {
      if(const char* e=espn(q,reply,EspnParser::TeamInfo,0,next))return e;
      team=true;
      if(!reply.group)reply.group=q.group;
      if(!q.scan){reply.game=next;return nullptr;}
      if(!reply.group)return "Unknown ESPN conference";
    }
    if(const char* e=espn(q,reply,EspnParser::Board,college?reply.group:0,reply.game))return e;
    if(reply.game.id)return nullptr;
    if(!team) {
      const uint32_t group=reply.group;
      if(const char* e=espn(q,reply,EspnParser::TeamInfo,0,next))return e;
      if(!reply.group)reply.group=group;
    }
    reply.game=next;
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
  const char* start(uint32_t ticket,const char* team,uint32_t gameId,uint8_t league=0,uint32_t group=0,bool scan=true) {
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
    if(!job.replies)return "Could not allocate feed queue";
    job.ticket=ticket;
    job.gameId=gameId;
    job.league=league<leagueCount?league:0;
    job.group=group;
    job.scan=scan;
    strncpy(job.team,team,sizeof(job.team)-1);
    job.team[sizeof(job.team)-1]=0;
    running=xTaskCreate(worker,"gdFeed",12288,&job,1,nullptr)==pdPASS;
    return running?nullptr:"Not enough RAM for feed task";
  }
};
}
