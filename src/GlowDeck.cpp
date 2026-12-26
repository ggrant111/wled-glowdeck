// GlowDeck Sports, a native WLED usermod for ESP32. See README.md for build targets.
#include "wled.h"
#include "Engine.h"
#include "Feed.h"
#include "Lights.h"
#include "Native.h"
#include "Alerts.h"
#include "Sound.h"
#ifndef GD_FILESYSTEM_UI
#include "Web.h"
#endif
#include <nvs.h>
#ifdef GD_ARCHITECTURAL_FX
#include "SceneStore.h"
#endif
// The build stamps the release version here (see tools/ui_package.py).
#if __has_include("gd_recovery.h")
#include "gd_recovery.h"
#endif
#ifndef GD_VERSION
#define GD_VERSION "dev"
#endif
#ifdef GD_FILESYSTEM_UI
// Shared with the GitHub updater (gd_remote.h). Two HTTPS connections at once don't fit in the
// RAM of boards without PSRAM, so Sports pauses its downloads while an update runs, and the
// updater waits for a Sports download that is already in progress.
namespace gdu { extern volatile bool fetching; }
volatile bool gdNetworkBusy=false;
static bool gdUpdateRunning(){ return gdu::fetching; }
#else
static bool gdUpdateRunning(){ return false; }
#endif

namespace gd {

// Whose goals and wins the lights celebrate.
enum Cheer : uint8_t { MyTeam, HomeTeam, AwayTeam, BothTeams };
struct Settings {
  char team[4]="UTA";
  uint8_t delay=20, limit=100, presets[None]={};
  Receivers receivers;
  // Append fields only, keep the 18 and 42 byte NVS layouts readable.
  Identity ids[Receivers::maximum];
  // Bit 0: team colors on the primary. Bit 1: also on receivers (2.6).
  uint8_t colors=1, league=0; // league was a reserved zero byte before 2.6
  uint32_t espnTeam=0;     // ESPN team id for leagues other than the NHL
  uint32_t tint[2]={};     // ESPN team colors from the dashboard, 0 if unknown
  // 2.9: ntfy topic URL for phone alerts (empty = off) and one bit per Effect.
  char ntfy[Alerts::urlSize]={};
  uint16_t alerts=defaultAlerts;
  // 2.10.16: which team's colors fill the first half of the strip, taken from the old spare bytes.
  // 0 away (default), 1 home, 2 the followed team, 3 the opponent.
  uint8_t order=0;
  uint8_t cheer=MyTeam; // after 3.6: a Cheer value in what was a spare zero byte
  // After 2.10.22: WLED segments the built-in effects use, one bit per segment ID. 0: every segment.
  uint32_t segs=0;
  static constexpr uint16_t defaultAlerts=1<<Start|1<<Goal|1<<Against|1<<Win|1<<Loss;
  bool valid() const {
    if(!limit || delay>180 || team[3] || league>=leagueCount)return false;
    if(league && (!espnTeam || espnTeam>9999999))return false;
    if(ntfy[sizeof(ntfy)-1] || !Alerts::valid(ntfy) || alerts>=1<<None)return false;
    if(tint[0]>0xFFFFFF || tint[1]>0xFFFFFF)return false;
    for(auto p:presets)if(p>250)return false;
    for(auto& id:ids)if(!id.valid())return false;
    return colors<=3 && order<=3 && cheer<=BothTeams && Lights::validTeam(team) && receivers.valid();
  }
  bool store(bool write) {
    nvs_handle_t h;
    if(nvs_open("glowdeck",write?NVS_READWRITE:NVS_READONLY,&h)!=ESP_OK)return false;
    size_t n=sizeof(Settings);
    Settings copy{};
    // The first beta stored only the team, TV delay, limit and 12 presets.
    static_assert(offsetof(Settings,receivers)==18,"Keep the original GlowDeck settings prefix");
    static_assert(offsetof(Settings,ids)==42,"Keep 2.0.1 receiver layout");
    static_assert(offsetof(Settings,espnTeam)==224,"Keep the 2.5 settings layout");
    static_assert(offsetof(Settings,ntfy)==236,"Keep the 2.6 settings layout");
    static_assert(offsetof(Settings,segs)==336,"Keep the 2.10.16 settings layout");
    static_assert(sizeof(Settings)==340,"Settings must have no padding");
    bool ok=write ? nvs_set_blob(h,"sports_v2",this,n)==ESP_OK && nvs_commit(h)==ESP_OK
                  : nvs_get_blob(h,"sports_v2",&copy,&n)==ESP_OK &&
                    (n==sizeof(Settings) || n==offsetof(Settings,segs) || n==offsetof(Settings,ntfy) || n==offsetof(Settings,espnTeam) || n==offsetof(Settings,receivers) ||
                     n==offsetof(Settings,ids)) && copy.valid();
    nvs_close(h);
    if(!write && ok)*this=copy;
    return ok;
  }
  bool sameTeam(const Settings& o) const {
    return league==o.league && (league ? espnTeam==o.espnTeam : !strcmp(team,o.team));
  }
  bool read(JsonObject json) {
    const char* t=json["team"];
    JsonArray a=json["presets"].as<JsonArray>();
    if(!t || strlen(t)!=3 || !json["delay"].is<uint8_t>() ||
       !json["limit"].is<uint8_t>() || a.size()!=None)return false;
    memcpy(team,t,4);
    // A legacy API client sends the original settings without colors or league.
    colors=uint8_t(json["colors"]|false) | uint8_t(json["share"]|false)<<1;
    const int l=leagueIndex(json["league"]|"nhl");
    if(l<0)return false;
    league=uint8_t(l);
    espnTeam=league?json["teamId"].as<uint32_t>():0;
    JsonArray c=json["tint"].as<JsonArray>();
    tint[0]=tint[1]=0;
    if(league && c.size()==2) { tint[0]=c[0].as<uint32_t>(); tint[1]=c[1].as<uint32_t>(); }
    // Clients from before 2.9 send no alert settings; alerts then stay off.
    const char* url=json["ntfy"]|"";
    if(strlen(url)>=sizeof(ntfy) || !Alerts::valid(url))return false;
    strcpy(ntfy,url);
    alerts=json["alerts"].is<uint16_t>()?json["alerts"].as<uint16_t>():defaultAlerts;
    // Clients from before 2.10.16 send no order: away colors come first, as before.
    order=json["order"].is<uint8_t>()?json["order"].as<uint8_t>():0;
    cheer=json["cheer"].is<uint8_t>()?json["cheer"].as<uint8_t>():uint8_t(MyTeam);
    // Older clients send no segments: every segment, as WLED selection no longer applies.
    segs=json["segs"].is<uint32_t>()?json["segs"].as<uint32_t>():0;
    delay=json["delay"];
    limit=json["limit"];
    for(unsigned i=0;i<None;++i) {
      if(!a[i].is<uint8_t>())return false;
      presets[i]=a[i];
    }
    return valid();
  }
};

enum Action : uint8_t { Invalid, Arm, Stop, Test, Save, Refresh, Locked, BadNodes, Identify, Revert, Share, AlertTest, Order, Side };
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
  bool theirs=false; // the active effect celebrates the other club (both teams chosen)
  char identifying[16]={};
  // Built-in look per event for the dashboard preview: effect, then three
  // colors. fx 255 marks an event without a look (team colors unknown).
  uint8_t lookFx[None]={};
  uint32_t look[None][3]={};
  const char* alertError="";
  uint32_t alertAt=0;
  const char* nodeError="";
  Receiver failedNode;
  uint32_t updated=0;
  Effect active=None, held=None;
  uint8_t pending=0;
  const char* error="";
  const char* feed="Ready";
  Record log[6];
  SoundStatus sound;
  void note(Effect k,const char* msg) {
    for(int i=5;i>0;--i)log[i]=log[i-1];
    log[0]={k,msg,millis()};
  }
  void serialize(JsonObject root) const {
    const uint32_t now=millis();
    static const char* const phases[]={"","FUT","PRE","LIVE","FINAL"};
    static const char* const strengths[]={"","even","power","kill"};
    JsonObject o=root.createNestedObject("glowdeck");
    o["version"]=GD_VERSION;
    o["colors"]=bool(cfg.colors&1);
    o["share"]=bool(cfg.colors&2);
    o["order"]=cfg.order;
    o["cheer"]=cfg.cheer;
    o["theirs"]=theirs;
    o["segs"]=cfg.segs;
    o["isHome"]=game.isHome;
    o["temporary"]=temporary;
    copyField(o,"identifying",identifying);
    o["mask"]=WLEDNetwork.subnetMask().toString();
    o["gw"]=WLEDNetwork.gatewayIP().toString();
    copyField(o,"team",cfg.team);
    o["league"]=leagues[cfg.league].code;
    o["teamId"]=cfg.espnTeam;
    // The topic URL is shown on the local network so the dashboard can edit it.
    copyField(o,"ntfy",cfg.ntfy);
    o["alerts"]=cfg.alerts;
    o["alertError"]=alertError;
    o["alertAge"]=alertAt?int((now-alertAt)/1000):-1;
    o["ac"]=game.color[0]; o["hc"]=game.color[1];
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
    copyField(o,"startUTC",game.startUTC);
    o["age"]=seen?int((now-updated)/1000):-1;
    o["state"]=phases[game.phase];
    copyField(o,"away",game.away); copyField(o,"home",game.home);
    o["as"]=int(game.awayScore); o["hs"]=int(game.homeScore);
    copyField(o,"clock",game.clock);
    o["period"]=game.period; o["inter"]=game.inter; o["ot"]=game.ot; o["so"]=game.so;
    o["strength"]=strengths[game.strength];
    if(lookFx[0]!=255) {
      JsonArray looks=o.createNestedArray("looks");
      for(int i=0;i<None;++i) {
        JsonArray one=looks.createNestedArray();
        one.add(lookFx[i]);
        for(auto c:look[i])one.add(c);
      }
    }
    sound.serialize(o);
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
  uint32_t detailId=0, group=0;
  uint8_t failures=0;
  bool scanned=false; // ESPN daily scoreboard read since arming or a reset
  Effect attempted=None, alerted=None;
  Alerts alerts;
  Sound sounds;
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
    view.alertError=alerts.error();
    view.alertAt=alerts.sentAt();
    sounds.status(view.sound);
    preview();
    if(published)xQueueOverwrite(published,&view);
    lastPublish=millis();
  }
  // The same recipes the strip runs, for the current matchup.
  void preview() {
    for(int i=0;i<None;++i) {
      Lights::Pair mine, them;
      Lights::Event e{};
      Effect fx=Effect(i);
      bool t=false;
      share(fx,t);
      const Lights::Pair* ours=star(mine,t);
      if(!ours || !Lights::recipe(e,fx,ours,255,rival(them,t),false,leagues[view.cfg.league].kind)) {
        view.lookFx[0]=255; return;
      }
      view.lookFx[i]=e.fx;
      for(int k=0;k<3;++k)
        view.look[i][k]=uint32_t(e.colors[k][0])<<16 | uint32_t(e.colors[k][1])<<8 | e.colors[k][2];
    }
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
  void show(Effect fx,bool them=false) {
    them=them && fx<None;
    if(them!=view.theirs) {
      // The same event for the other club is a new event.
      view.theirs=them;
      if(fx<None){attempted=alerted=None;remote.resend();}
    }
    if(waitingForLock) {
      if(fx!=attempted && !due(millis(),retryAfter))return;
      waitingForLock=false;
      view.error="";
    }
    if(fx==attempted)return;
    if(fx!=alerted) {
      alerted=fx;
      if(fx<None && view.armed && !view.testing)alert(fx);
      // Sound plays with the lights, so it follows the TV delay. Tests play it too.
      if(fx<None && (view.armed || view.testing))sounds.event(fx);
    }
    if(fx==None){release();return;}
    if(restoring)return;
    attempted=fx;
    lights.target(view.cfg.segs);
    Lights::Pair away, home, mine, other;
    const int a=first();
    const bool ok=fx==Matchup ? lights.matchup(side(a,away),side(1-a,home),view.cfg.limit)
                               : lights.show(fx,star(mine,view.theirs),view.cfg.presets[fx],view.cfg.limit,
                                             rival(other,view.theirs),leagues[view.cfg.league].kind);
    if(ok) {
      if(fx==Matchup && view.active!=None)view.note(view.active,"Restored");
      view.error="";
      view.active=fx;
      if(fx!=Matchup)view.note(fx,view.testing?"Test":"Started");
    } else {
      const char* why=lights.error();
      if(view.armed && lights.busy()) {
        attempted=view.active==fx?None:view.active; // the same effect may wait with new colors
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
  // Titles follow the sport, in Effect order. Tags are ntfy emoji short codes.
  void alert(Effect fx) {
    const Settings& c=view.cfg;
    const Game& g=view.game;
    if(!c.ntfy[0] || !(c.alerts>>fx&1) || !g.away[0] || !g.home[0])return;
    static const char* const titles[4][None]={
      {"Pregame","Puck drop","Goal!","Opponent goal","Power play","Penalty kill","Intermission","Period start","Overtime","Shootout","Win!","Loss"},
      {"Pregame","Tip-off","Scoring run!","Opponent run","Crunch time","","Break","Period start","Overtime","Took the lead","Win!","Loss"},
      {"Pregame","Kickoff","Touchdown!","Opponent scores","Red zone","Opponent red zone","Break","Quarter start","Overtime","Field goal","Win!","Loss"},
      {"Pregame","First pitch","Run scored!","Opponent run","Runners in scoring position","Opponent threat","Between innings","New inning","Extra innings","Took the lead","Win!","Loss"}};
    static const char* const tags[None]={"hourglass","checkered_flag","tada","disappointed","zap","shield",
                                         "coffee","bell","stopwatch","dart","trophy","x"};
    const char* title=titles[leagues[c.league].kind][fx];
    if(!*title)return;
    char text[48], click[40], named[48];
    // With both teams celebrated, say whose event it is.
    if(c.cheer==BothTeams && (fx==Goal || fx==Win || (fx==Shootout && leagues[c.league].kind!=Hockey) ||
                              (fx==Advantage && leagues[c.league].kind!=Basketball))) {
      snprintf(named,sizeof(named),"%s: %s",cheerHome()!=view.theirs?g.home:g.away,title);
      title=named;
    }
    if(g.phase==Live || g.phase==Final)
      snprintf(text,sizeof(text),"%s %d - %d %s",g.away,int(g.awayScore),int(g.homeScore),g.home);
    else snprintf(text,sizeof(text),"%s at %s",g.away,g.home);
    snprintf(click,sizeof(click),"http://%s/sports",WLEDNetwork.localIP().toString().c_str());
    alerts.queue(c.ntfy,title,text,tags[fx],fx==Goal||fx==Win?4:3,click,millis());
  }
  // NHL colors come from the built-in table. ESPN colors come from the
  // dashboard's team list, then from the feed.
  const Lights::Pair* own(Lights::Pair& p) const {
    const Settings& c=view.cfg;
    if(!c.league)return Lights::colors(c.team,p)?&p:nullptr;
    if(c.tint[0]){p={c.tint[0],c.tint[1]?c.tint[1]:0xFFFFFF};return &p;}
    const Game& g=view.game;
    if(g.id && g.color[g.isHome]){p={g.color[g.isHome],g.alt[g.isHome]?g.alt[g.isHome]:0xFFFFFF};return &p;}
    return nullptr;
  }
  // The side (0 away, 1 home) whose colors fill the first half of each strip.
  int first() const {
    switch(view.cfg.order) {
      case 1: return 1;
      case 2: return view.game.isHome;
      case 3: return !view.game.isHome;
      default: return 0;
    }
  }
  const Lights::Pair* side(int i,Lights::Pair& p) const {
    const Game& g=view.game;
    if(!view.cfg.league)return Lights::colors(i?g.home:g.away,p)?&p:nullptr;
    if(bool(i)==g.isHome && own(p))return &p;
    if(!g.color[i])return nullptr;
    p={g.color[i],g.alt[i]?g.alt[i]:0xFFFFFF};
    return &p;
  }
  bool known() const { return view.game.away[0] && view.game.home[0]; }
  // The celebrated side of the current game. With both teams, the followed team counts as ours.
  bool cheerHome() const {
    const uint8_t c=view.cfg.cheer;
    return c==HomeTeam || (c!=AwayTeam && view.game.isHome);
  }
  // With both teams chosen, an opponent event is the other club's own event.
  void share(Effect& fx,bool& them) const {
    if(view.cfg.cheer!=BothTeams || them)return;
    const Effect to=fx==Against?Goal:fx==Loss?Win:fx==Shorthanded?Advantage:fx;
    them=to!=fx;
    fx=to;
  }
  // Colors of the club an event celebrates, and of the club it plays against (null before a
  // game is known).
  const Lights::Pair* star(Lights::Pair& p,bool them) const {
    if(!known() || (cheerHome()!=them)==view.game.isHome)return own(p);
    if(side(cheerHome()!=them,p))return &p;
    p={0xFFFFFF,0xFFFFFF}; // ESPN has no colors for this club
    return &p;
  }
  const Lights::Pair* rival(Lights::Pair& p,bool them) const {
    return known()?side(cheerHome()==them,p):nullptr;
  }
  // The engine reads a game from the celebrated side. Crunch time belongs to neither.
  Game seen(Game g) const {
    if(cheerHome()!=g.isHome) {
      g.isHome=!g.isHome;
      g.strength=mirror(g.strength);
    }
    return g;
  }
  Strength mirror(Strength s) const {
    if(leagues[view.cfg.league].kind==Basketball)return s;
    return s==Power?Kill:s==Kill?Power:s;
  }
  void clearGame() {
    view.game=Game(); view.seen=false; view.http=0; group=0;
    for(auto& line:view.log)line=Record();
    detailId=0; failures=0; scanned=false;
  }
  void test(Effect fx) {
    bool them=false;
    share(fx,them);
    show(fx,them);
  }
  void command(Command& c,uint32_t now) {
    if(c.type==Stop) {
      ++ticket; // discard any late reply
      view.armed=view.testing=once=false;
      view.feed="Stopped"; view.error=""; view.http=0;
      engine.reset();
      alerted=None;
      sounds.stop();
      release();
      return;
    }
    if(c.type==AlertTest) {
      if(!alerts.queue(c.options.ntfy,"GlowDeck test","Phone alerts are working","white_check_mark",3,nullptr,now))
        view.error="Enter an ntfy topic URL first";
      return;
    }
    if(c.type==Order) {
      // Like Share, this applies at once, even while monitoring. Save keeps it.
      if(view.cfg.order==c.options.order)return;
      view.cfg.order=c.options.order;
      if(view.active==Matchup)attempted=None; // redraw the primary
      remote.resend();
      return;
    }
    if(c.type==Side) {
      // Applies at once too. An event in progress belongs to the previous choice, so it ends.
      if(view.cfg.cheer==c.options.cheer)return;
      view.cfg.cheer=c.options.cheer;
      if(view.armed){engine.retarget(view.cfg.colors);alerted=None;nextPoll=now;}
      return;
    }
    if(c.type==Share) {
      // Changes take effect at once, even while monitoring. Save keeps them.
      view.cfg.colors=(view.cfg.colors&1)|(c.options.colors&2);
      return;
    }
    if(!view.armed && !view.testing && remote.pending()) {
      return; // Keep the original targets until the final restore completes.
    }
    if(c.type==Refresh) {
      if(view.testing || restoring)return;
      if(!view.armed && c.options.team[0] && !c.options.sameTeam(view.cfg)) {
        ++ticket; // A previous team's result may still be in flight.
        clearGame();
        memcpy(view.cfg.team,c.options.team,4);
        view.cfg.league=c.options.league;
        view.cfg.espnTeam=c.options.espnTeam;
        memcpy(view.cfg.tint,c.options.tint,sizeof(view.cfg.tint));
      } else if(network.busy())return;
      if(!view.armed && now-view.updated>120000)detailId=0;
      if(!detailId)scanned=false; // a manual refresh checks the whole day
      once=true; nextPoll=now;
      view.feed=updating(); view.http=0;
      return;
    }
    if(c.type==Test && view.armed && !view.testing && !restoring) {
      // Monitoring keeps running: the saved settings stay, the test plays for 5 s and the
      // game picks up again afterwards. A real event in progress is not interrupted.
      if(view.active<None){view.error="A game effect is playing. Test after it ends.";return;}
      view.error="";
      view.testing=true;
      test(c.effect);
      testEnd=now+5000;
      return;
    }
    if(view.armed || view.testing || restoring) { view.error="Stop and restore first"; return; }
    if(c.type==Locked){view.error="Unlock settings before saving";return;}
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
    if(!c.options.sameTeam(view.cfg))clearGame();
    ++ticket;
    detailId=0; failures=0; scanned=false;
    once=false;
    view.cfg=c.options;
    view.error="";
    view.feed="Ready";
    view.http=0;
    attempted=None;
    engine.reset();
    alerted=None;
    if(c.type==Arm) {
      view.armed=true;
      nextPoll=now;
      view.feed="Connecting";
    } else if(c.type==Test) {
      view.testing=true;
      test(c.effect);
      testEnd=millis()+5000;
    } else {
      view.note(None,c.type==Revert?"Settings reloaded":"Settings saved");
      once=true; nextPoll=now;
    }
  }
  // A game hours away doesn't need a poll every minute. Pregame begins 45
  // minutes before the start, so the last hour keeps the one-minute cadence.
  static uint32_t untilStart(const Game& g) {
    const uint32_t at=g.startUTC[0]?unixTime(g.startUTC):0, t=uint32_t(time(nullptr));
    if(!at || t<1704067200UL)return 60000UL;
    const int32_t left=int32_t(at-t);
    return left>3*3600?900000UL:left>3600?300000UL:60000UL;
  }
  const char* updating() const { return view.cfg.league?"Updating ESPN":"Updating NHL"; }
  void failure(const char* msg,uint32_t now) {
    view.feed=msg;
    if(failures<5)++failures;
    if(failures>=3){detailId=0;scanned=false;}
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
        // ESPN follows any known upcoming game by id (one small event).
        // NHL discovery already reads only the day's or week's schedule.
        if(!detailId)scanned=true;
        detailId=(phase==Live || phase==Pregame || (view.cfg.league && phase==Future))?r.game.id:0;
        if(view.armed) {
          engine.observe(seen(r.game),now,view.cfg.delay,view.cfg.colors,leagues[view.cfg.league].kind,view.cfg.cheer==BothTeams);
          if(phase==Live && !r.game.inter && !r.game.so && engine.strength()!=Even)
            view.game.strength=cheerHome()==r.game.isHome?engine.strength():mirror(engine.strength());
        }
        if(r.group)group=r.group;
        view.feed=!r.game.id?(view.cfg.league?"No upcoming game":"No game in the next 7 days"):
          view.cfg.league?"ESPN connected":"NHL connected";
        nextPoll=now+(phase==Live?10000UL:phase==Pregame?30000UL:phase==Future?untilStart(r.game):300000UL);
      }
      publish();
    }
    if(!view.testing && (view.armed || once) && !network.busy() && !remote.busy() && !alerts.busy() &&
       !gdUpdateRunning() && due(now,nextPoll)) {
      once=false;
      char id[12];
      snprintf(id,sizeof(id),"%lu",(unsigned long)view.cfg.espnTeam); // valid() caps it at 7 digits
      const char* why=network.start(ticket,view.cfg.league?id:view.cfg.team,detailId,view.cfg.league,group,!scanned);
      if(why){view.http=0;failure(why,now);}
      else if(!view.seen || !view.armed)view.feed=updating();
      publish();
    }
  }

public:
  // Replace WLED's untouched defaults with GlowDeck names. Names the user chose are kept.
  // Runs before WLED starts the access point and mDNS, so a fresh or reset controller
  // broadcasts GlowDeck-AP and answers at glowdeck-XXXXXX.local.
  static void brandDefaults() {
    if(!strcmp(apSSID,"WLED-AP"))strlcpy(apSSID,"GlowDeck-AP",sizeof(apSSID));
    if(!strcmp(apPass,"wled1234"))strlcpy(apPass,"glowdeck",sizeof(apPass));
    if(!strcmp(serverDescription,"WLED"))strlcpy(serverDescription,"GlowDeck",sizeof(serverDescription));
    if(!strcmp(cmDNS,"x")&&escapedMac.length()>=12)
      snprintf(cmDNS,sizeof(cmDNS),"glowdeck-%s",escapedMac.c_str()+6);
  }
  void setup() override {
    brandDefaults();
#ifdef GD_ARCHITECTURAL_FX
    scenes::setup();
#endif
    commands=xQueueCreate(1,sizeof(Command));
    sounds.setup();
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
#ifdef GD_ARCHITECTURAL_FX
    scenes::loop();
#endif
    if(!commands || !published)return;
    const uint32_t now=millis();
    Command c;
    if(xQueueReceive(commands,&c,0)==pdTRUE) {
      command(c,now);
      publish();
    }
    lights.loop();
    if(sounds.loop())publish();
    if(restoring && !lights.captured()) {
      restoring=false;
      view.error="";
      if(view.active!=Matchup)view.note(view.active,"Restored");
      view.active=None;
    }
    alerts.loop(network.busy() || remote.busy() || gdUpdateRunning(),now,ESP.getFreeHeap());
    poll(now);
    if(view.testing && due(now,testEnd)) {
      view.testing=false;
      release();
    }
    Effect shown=None;
    if(view.armed) {
      engine.tick(now,view.cfg.delay);
      shown=engine.visible();
      // A real game event ends a test early.
      if(view.testing && shown<None)view.testing=false;
      if(!view.testing)show(shown==Matchup && !(view.cfg.colors&1) ? None : shown,engine.theirs());
    }
    const bool identify=probeLevel!=0;
    const bool playing=(view.armed || view.testing) && view.active<None && !restoring;
    const bool split=view.armed && shown==Matchup && (view.cfg.colors&2) && !restoring;
    const Effect event=identify ? (view.testing?Before:None) : playing?view.active:split?Matchup:None;
    Lights::Pair mine, away, home, them;
    remote.loop(identify?probe:view.cfg.receivers, identify?&probeId:view.cfg.ids,
                event,star(mine,view.theirs),identify?probeLevel:view.cfg.limit,identify,now,network.busy() || alerts.busy(),
                event==Matchup?side(first(),away):nullptr,event==Matchup?side(1-first(),home):nullptr,
                identify?nullptr:rival(them,view.theirs),leagues[view.cfg.league].kind);
    if(identify && !view.testing && !remote.pending()) {
      probeLevel=0;
      view.identifying[0]=0;
      publish();
    }
    if(view.receiversActive!=remote.active() || view.nodeError!=remote.error() ||
       view.recovering!=(!view.armed && !view.testing && remote.pending()))publish();
    if(now-lastPublish>=200)publish();
#ifdef GD_FILESYSTEM_UI
    gdNetworkBusy=network.busy() || alerts.busy() || remote.busy();
#endif
  }
  void readFromJsonState(JsonObject& root) override {
#ifdef GD_ARCHITECTURAL_FX
    scenes::readCommand(root);
#endif
    JsonObject obj=root["glowdeck"].as<JsonObject>();
    if(obj.isNull() || !commands)return;
    const char* op=obj["cmd"]|"";
    Command c;
    if(!strcmp(op,"stop")) {
      c.type=Stop;
      xQueueOverwrite(commands,&c);
      return;
    }
    if(!strcmp(op,"alert")) {
      const char* url=obj["ntfy"]|"";
      if(!*url || strlen(url)>=sizeof(c.options.ntfy) || !Alerts::valid(url))return;
      strcpy(c.options.ntfy,url);
      c.type=AlertTest;
      xQueueOverwrite(commands,&c);
      return;
    }
    // Sound settings save on their own, also while monitoring. Pins are hardware settings,
    // so saving needs the WLED settings PIN like the rest of the Sports settings.
    if(!strcmp(op,"sound")) {
      SoundConfig s;
      JsonObject in=obj["sound"].as<JsonObject>();
      const bool ok=!in.isNull() && s.read(in);
      sounds.configure(s,!correctPIN?"Unlock settings before saving":ok?nullptr:"Invalid sound settings");
      return;
    }
    if(!strcmp(op,"play")) {
      const char* k=obj["event"]|"";
      for(uint8_t i=0;i<None;i++)if(!strcmp(k,nameOf(Effect(i)))) {
        sounds.preview(Effect(i),obj["pick"].is<uint8_t>()?obj["pick"].as<uint8_t>():Sound::saved,
                       obj["vol"].is<uint8_t>()?obj["vol"].as<uint8_t>():Sound::saved);
        break;
      }
      return;
    }
    if(!strcmp(op,"hush")){sounds.hush();return;}
    if(!strcmp(op,"clips")){sounds.refresh();return;}
    if(!strcmp(op,"order")) {
      if(!obj["order"].is<uint8_t>() || obj["order"].as<uint8_t>()>3)return;
      c.type=Order;
      c.options.order=obj["order"].as<uint8_t>();
      xQueueOverwrite(commands,&c);
      return;
    }
    if(!strcmp(op,"cheer")) {
      if(!obj["cheer"].is<uint8_t>() || obj["cheer"].as<uint8_t>()>BothTeams)return;
      c.type=Side;
      c.options.cheer=obj["cheer"].as<uint8_t>();
      xQueueOverwrite(commands,&c);
      return;
    }
    if(!strcmp(op,"share")) {
      if(!obj["share"].is<bool>())return;
      c.type=Share;
      c.options.colors=obj["share"].as<bool>()?2:0;
      xQueueOverwrite(commands,&c);
      return;
    }
    if(!strcmp(op,"refresh")) {
      c.options.team[0]=0;
      const int league=leagueIndex(obj["league"]|"nhl");
      const uint32_t id=obj["teamId"]|0;
      if(!obj.containsKey("team"))c.type=Refresh;
      else if(Lights::validTeam(obj["team"].as<const char*>()) && league>=0 &&
              (!league || (id && id<=9999999))) {
        memcpy(c.options.team,obj["team"].as<const char*>(),4);
        c.options.league=uint8_t(league);
        c.options.espnTeam=league?id:0;
        JsonArray tint=obj["tint"].as<JsonArray>();
        if(league && tint.size()==2){c.options.tint[0]=tint[0]|0u;c.options.tint[1]=tint[1]|0u;}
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
  void handleOverlayDraw() override { lights.draw(); }
  void addToJsonInfo(JsonObject& root) override {
    Status copy;
    if(published && xQueuePeek(published,&copy,0)==pdTRUE)copy.serialize(root);
  }
};
}
static gd::Sports glowdeck;
REGISTER_USERMOD(glowdeck);
