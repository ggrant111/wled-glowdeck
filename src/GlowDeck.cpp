// GlowDeck Sports, a native WLED usermod for ESP32. See README.md for build targets.
#include "wled.h"
#include "Engine.h"
#include "Feed.h"
#include "Lights.h"
#include "Native.h"
#ifndef GD_FILESYSTEM_UI
#include "Web.h"
#endif
#include <nvs.h>

namespace gd {

struct Settings {
  char team[4]="UTA";
  uint8_t delay=20, limit=100, presets[None]={};
  Receivers receivers;
  // Append fields only, keep the 18 and 42 byte NVS layouts readable.
  Identity ids[Receivers::maximum];
  uint8_t colors=1, reserved=0;
  static bool validTeam(const char* team) {
    static const char teams[]="ANABOSBUFCARCBJCGYCHICOLDALEDMDETFLALAKMINMTLNJDNSHNYINYROTTPHIPITSEASJSSTLTBLTORUTAVANVGKWPGWSH";
    if(!team || strlen(team)!=3)return false;
    for(const char* t=teams;*t;t+=3)if(!memcmp(t,team,3))return true;
    return false;
  }
  bool valid() const {
    if(!limit || delay>180 || team[3])return false;
    for(auto p:presets)if(p>250)return false;
    for(auto& id:ids)if(!id.valid())return false;
    return colors<=1 && validTeam(team) && receivers.valid();
  }
  bool store(bool write) {
    nvs_handle_t h;
    if(nvs_open("glowdeck",write?NVS_READWRITE:NVS_READONLY,&h)!=ESP_OK)return false;
    size_t n=sizeof(Settings);
    Settings copy{};
    // The first beta stored only the team, TV delay, limit and 12 presets.
    static_assert(offsetof(Settings,receivers)==18,"Keep the original GlowDeck settings prefix");
    static_assert(offsetof(Settings,ids)==42,"Keep 2.0.1 receiver layout");
    static_assert(sizeof(Settings)==224,"Settings must have no padding");
    bool ok=write ? nvs_set_blob(h,"sports_v2",this,n)==ESP_OK && nvs_commit(h)==ESP_OK
                  : nvs_get_blob(h,"sports_v2",&copy,&n)==ESP_OK &&
                    (n==sizeof(Settings) || n==offsetof(Settings,receivers) || n==offsetof(Settings,ids)) && copy.valid();
    nvs_close(h);
    if(!write && ok)*this=copy;
    return ok;
  }
  bool read(JsonObject json) {
    const char* t=json["team"];
    JsonArray a=json["presets"].as<JsonArray>();
    if(!t || strlen(t)!=3 || !json["delay"].is<uint8_t>() ||
       !json["limit"].is<uint8_t>() || a.size()!=None)return false;
    memcpy(team,t,4);
    // A legacy API client sends the original settings without colors.
    colors=json["colors"]|false;
    delay=json["delay"];
    limit=json["limit"];
    for(unsigned i=0;i<None;++i) {
      if(!a[i].is<uint8_t>())return false;
      presets[i]=a[i];
    }
    return valid();
  }
};

enum Action : uint8_t { Invalid, Arm, Stop, Test, Save, Refresh, Locked, BadNodes, Identify, Revert };
struct Command {
  Action type=Invalid;
  Settings options;
  Effect effect=None;
};
struct Record {
  Effect event=None;
  const char* what=nullptr;
  uint32_t at=0;
};
struct Status {
  Settings cfg;
  Game game;
  bool armed=false, testing=false, seen=false, updating=false;
  int http=0;
  uint8_t receiversActive=0;
  bool recovering=false, temporary=false;
  char identifying[16]={};
  const char* nodeError="";
  Receiver failedNode;
  uint32_t updated=0;
  Effect active=None, held=None;
  uint8_t pending=0;
  const char* error="";
  const char* feed="Ready";
  Record log[6];
  void note(Effect k,const char* msg) {
    for(int i=5;i>0;--i)log[i]=log[i-1];
    log[0]={k,msg,millis()};
  }
  void serialize(JsonObject root) const {
    const uint32_t now=millis();
    static const char* const phases[]={"","FUT","PRE","LIVE","FINAL"};
    static const char* const strengths[]={"","even","power","kill"};
    JsonObject o=root.createNestedObject("glowdeck");
    o["version"]="2.5.0";
    o["colors"]=bool(cfg.colors);
    o["temporary"]=temporary;
    o["identifying"]=String(identifying);
    o["mask"]=WLEDNetwork.subnetMask().toString();
    o["gw"]=WLEDNetwork.gatewayIP().toString();
    // Copy character buffers. This snapshot goes out of scope before WLED sends JSON.
    o["team"]=String(cfg.team);
    o["delay"]=cfg.delay;
    o["limit"]=cfg.limit;
    cfg.receivers.write(o,cfg.ids);
    o["receiversActive"]=receiversActive;
    o["recovering"]=recovering;
    o["nodeError"]=nodeError;
    if(*nodeError) {
      const auto& a=failedNode.addr;
      o["nodeIP"]=IPAddress(a[0],a[1],a[2],a[3]).toString();
    }
    JsonArray ids=o.createNestedArray("presets");
    for(auto id:cfg.presets)ids.add(id);
    o["armed"]=armed; o["testing"]=testing;
    o["active"]=nameOf(active); o["held"]=nameOf(held); o["pending"]=pending;
    o["error"]=error; o["feed"]=feed;
    o["http"]=http; o["updating"]=updating;
    o["startUTC"]=String(game.startUTC);
    o["age"]=seen?int((now-updated)/1000):-1;
    o["state"]=phases[game.phase];
    o["away"]=String(game.away); o["home"]=String(game.home);
    o["as"]=int(game.awayScore); o["hs"]=int(game.homeScore);
    o["clock"]=String(game.clock);
    o["period"]=game.period; o["inter"]=game.inter; o["ot"]=game.ot; o["so"]=game.so;
    o["strength"]=strengths[game.strength];
    JsonArray entries=o.createNestedArray("log");
    for(auto& line:log) {
      if(!line.what)break;
      JsonArray one=entries.createNestedArray();
      one.add(nameOf(line.event)); one.add(line.what); one.add((now-line.at)/1000);
    }
  }
};

class Sports final : public Usermod {
  Engine engine;
  Feed network;
  Lights lights;
  NativeReceivers remote;
  Status view;
  Settings saved;
  Receivers probe;
  Identity probeId;
  uint8_t probeLevel=0;
  QueueHandle_t commands=nullptr, published=nullptr;
  uint32_t ticket=0, nextPoll=0, testEnd=0, lastPublish=0;
  uint32_t detailId=0;
  uint8_t failures=0;
  Effect attempted=None;
  bool once=false, restoring=false;
  bool waitingForLock=false;
  uint32_t retryAfter=0;

  void publish() {
    view.temporary=memcmp(&view.cfg,&saved,sizeof(saved))!=0;
    view.updating=once || network.busy();
    view.receiversActive=remote.active();
    view.recovering=!view.armed && !view.testing && remote.pending();
    view.nodeError=remote.error();
    view.failedNode=remote.failedNode();
    view.pending=engine.pending();
    view.held=engine.held();
    if(published)xQueueOverwrite(published,&view);
    lastPublish=millis();
  }
  void release() {
    waitingForLock=false;
    attempted=None;
    if(!lights.restore()) {
      view.error=lights.error();
      restoring=true;
      return;
    }
    if(view.active!=None && view.active!=Matchup)view.note(view.active,"Restored");
    view.active=None;
    restoring=false;
  }
  void show(Effect fx) {
    if(waitingForLock) {
      if(fx!=attempted && !due(millis(),retryAfter))return;
      waitingForLock=false;
      view.error="";
    }
    if(fx==attempted)return;
    if(fx==None){release();return;}
    if(restoring)return;
    attempted=fx;
    const bool ok=fx==Matchup ? lights.matchup(view.game.away,view.game.home,view.cfg.limit)
                               : lights.show(fx,view.cfg.team,view.cfg.presets[fx],view.cfg.limit);
    if(ok) {
      if(fx==Matchup && view.active!=None)view.note(view.active,"Restored");
      view.error="";
      view.active=fx;
      if(fx!=Matchup)view.note(fx,view.testing?"Test":"Started");
    } else {
      const char* why=lights.error();
      if(view.armed && lights.busy()) {
        attempted=view.active;
        view.error=why;
        waitingForLock=true;
        retryAfter=millis()+250;
        return;
      }
      view.note(fx,"Failed");
      release();
      if(!restoring)view.error=why;
      attempted=fx; // don't retry an invalid preset on every animation frame
    }
  }
  void clearGame() {
    view.game=Game(); view.seen=false; view.http=0;
    for(auto& line:view.log)line=Record();
    detailId=0; failures=0;
  }
  void command(Command& c,uint32_t now) {
    if(c.type==Stop) {
      ++ticket; // discard any late reply
      view.armed=view.testing=once=false;
      view.feed="Stopped"; view.error=""; view.http=0;
      engine.reset();
      release();
      return;
    }
    if(!view.armed && !view.testing && remote.pending()) {
      return; // Keep the original targets until the final restore completes.
    }
    if(c.type==Refresh) {
      if(view.testing || restoring)return;
      if(!view.armed && c.options.team[0] && strcmp(c.options.team,view.cfg.team)) {
        ++ticket; // A previous team's result may still be in flight.
        clearGame();
        memcpy(view.cfg.team,c.options.team,4);
      } else if(network.busy())return;
      if(!view.armed && now-view.updated>120000)detailId=0;
      once=true; nextPoll=now;
      view.feed="Updating NHL"; view.http=0;
      return;
    }
    if(view.armed || view.testing || restoring) { view.error="Stop and restore first"; return; }
    if(c.type==Locked){view.error="Unlock WLED settings before saving";return;}
    if(c.type==BadNodes){view.error="Check node IPs, local subnet and LED counts";return;}
    if(c.type==Invalid){view.error="Invalid sports command or settings";return;}
    if(c.type==Identify) {
      probe=c.options.receivers;
      probeId=c.options.ids[0];
      probeLevel=c.options.limit>48?48:c.options.limit;
      auto& a=probe.list[0].addr;
      snprintf(view.identifying,sizeof(view.identifying),"%u.%u.%u.%u",a[0],a[1],a[2],a[3]);
      view.error="";
      view.testing=true;
      testEnd=now+5000;
      return;
    }
    if(c.type==Revert)c.options=saved;
    if(c.type==Save && !c.options.store(true)) {
      view.error="Could not save to NVS"; return;
    }
    if(c.type==Save)saved=c.options;
    if(strcmp(c.options.team,view.cfg.team))clearGame();
    ++ticket;
    detailId=0; failures=0;
    once=false;
    view.cfg=c.options;
    view.error="";
    view.feed="Ready";
    view.http=0;
    attempted=None;
    engine.reset();
    if(c.type==Arm) {
      view.armed=true;
      nextPoll=now;
      view.feed="Connecting";
    } else if(c.type==Test) {
      view.testing=true;
      show(c.effect);
      testEnd=millis()+5000;
    } else {
      view.note(None,c.type==Revert?"Settings reloaded":"Settings saved");
      once=true; nextPoll=now;
    }
  }
  void failure(const char* msg,uint32_t now) {
    view.feed=msg;
    if(failures<5)++failures;
    if(failures>=3)detailId=0;
    nextPoll=now+(10000UL << (failures-1));
  }
  void poll(uint32_t now) {
    Reply r;
    if(network.take(r) && r.ticket==ticket) {
      view.http=r.status;
      if(r.error) failure(r.error,now);
      else {
        failures=0;
        view.seen=true;
        view.updated=now;
        view.game=r.game;
        const Phase phase=r.game.phase;
        detailId=(phase==Live || phase==Pregame)?r.game.id:0;
        if(view.armed) {
          engine.observe(r.game,now,view.cfg.delay,view.cfg.colors);
          if(phase==Live && !r.game.inter && !r.game.so && engine.strength()!=Even)
            view.game.strength=engine.strength();
        }
        view.feed=r.game.id?"NHL connected":"No game in the next 7 days";
        nextPoll=now+(phase==Live?10000UL:phase==Pregame?30000UL:phase==Future?60000UL:300000UL);
      }
      publish();
    }
    if(!view.testing && (view.armed || once) && !network.busy() && !remote.busy() && due(now,nextPoll)) {
      once=false;
      const char* why=network.start(ticket,view.cfg.team,detailId);
      if(why){view.http=0;failure(why,now);}
      else if(!view.seen || !view.armed)view.feed="Updating NHL";
      publish();
    }
  }

public:
  void setup() override {
    commands=xQueueCreate(1,sizeof(Command));
    published=xQueueCreate(1,sizeof(Status));
    saved.store(false);
    view.cfg=saved;
    if(!commands)view.error="Could not allocate command queue";
    publish();
#ifndef GD_FILESYSTEM_UI
    server.on("/sports",HTTP_GET,[](AsyncWebServerRequest* req){
      auto* res=req->beginResponse_P(200,"text/html; charset=utf-8",glowdeckPage,sizeof(glowdeckPage));
      res->addHeader("Content-Encoding","gzip");
      res->addHeader("Cache-Control","no-cache");
      req->send(res);
    });
#endif
  }
  void loop() override {
    if(!commands || !published)return;
    const uint32_t now=millis();
    Command c;
    if(xQueueReceive(commands,&c,0)==pdTRUE) {
      command(c,now);
      publish();
    }
    lights.loop();
    if(restoring && !lights.captured()) {
      restoring=false;
      view.error="";
      if(view.active!=Matchup)view.note(view.active,"Restored");
      view.active=None;
    }
    poll(now);
    if(view.testing && due(now,testEnd)) {
      view.testing=false;
      release();
    }
    if(view.armed) {
      engine.tick(now,view.cfg.delay);
      show(engine.visible());
    }
    const bool identify=probeLevel!=0;
    const bool playing=(view.armed || view.testing) && view.active<None && !restoring;
    const Effect event=identify ? (view.testing?Before:None) : playing?view.active:None;
    remote.loop(identify?probe:view.cfg.receivers, identify?&probeId:view.cfg.ids,
                event,view.cfg.team,identify?probeLevel:view.cfg.limit,identify,now,network.busy());
    if(identify && !view.testing && !remote.pending()) {
      probeLevel=0;
      view.identifying[0]=0;
      publish();
    }
    if(view.receiversActive!=remote.active() || view.nodeError!=remote.error() ||
       view.recovering!=(!view.armed && !view.testing && remote.pending()))publish();
    if(now-lastPublish>=200)publish();
  }
  void readFromJsonState(JsonObject& root) override {
    JsonObject obj=root["glowdeck"].as<JsonObject>();
    if(obj.isNull() || !commands)return;
    const char* op=obj["cmd"]|"";
    Command c;
    if(!strcmp(op,"stop")) {
      c.type=Stop;
      xQueueOverwrite(commands,&c);
      return;
    }
    if(!strcmp(op,"refresh")) {
      c.options.team[0]=0;
      if(!obj.containsKey("team"))c.type=Refresh;
      else if(Settings::validTeam(obj["team"].as<const char*>())) {
        memcpy(c.options.team,obj["team"].as<const char*>(),4);
        c.type=Refresh;
      }
    }
    else if(!strcmp(op,"revert"))c.type=Revert;
    else if(!strcmp(op,"identify")) {
      if(!obj["limit"].is<uint8_t>() || !(c.options.limit=obj["limit"].as<uint8_t>()) ||
         !c.options.receivers.read(obj,c.options.ids) || obj["nodes"].size()!=1)c.type=BadNodes;
      else c.type=Identify;
    }
    else if(c.options.read(obj)) {
      if(!c.options.receivers.read(obj,c.options.ids))c.type=BadNodes;
      else if(!strcmp(op,"start"))c.type=Arm;
      else if(!strcmp(op,"save"))c.type=correctPIN?Save:Locked;
      else if(!strcmp(op,"test")) {
        const char* k=obj["event"]|"";
        for(uint8_t i=0;i<None;i++)if(!strcmp(k,nameOf(Effect(i)))) {
          c.effect=Effect(i); c.type=Test;break;
        }
      }
    }
    xQueueSend(commands,&c,0); // a pending Stop always wins
  }
  void handleOverlayDraw() override { lights.drawMatchup(); }
  void addToJsonInfo(JsonObject& root) override {
    Status copy;
    if(published && xQueuePeek(published,&copy,0)==pdTRUE)copy.serialize(root);
  }
};
}
static gd::Sports glowdeck;
REGISTER_USERMOD(glowdeck);
