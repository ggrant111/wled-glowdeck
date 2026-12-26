// This is a single translation unit. Include the actual usermod, not a duplicate
// implementation, and drive its JSON callbacks and WLED loop from the host.
#include "../../src/GlowDeck.cpp"
#include <iostream>
#include <ctime>

using std::string;
static const string api="https://api-web.nhle.com/v1/";
static const string scores=api+"club-schedule/DAL/week/now";
static const string landing=api+"gamecenter/2026020001/landing";

static void tick(gd::Sports& app,uint32_t ms=0) {
  now+=ms;
  app.loop();
}
static void send(gd::Sports& app,const char* cmd,const char* team="DAL",int limit=70,
                 const char* event="power",int delay=0,const char* nodes=nullptr,bool colors=false) {
  DynamicJsonDocument request(2048);
  DynamicJsonDocument group(1024);
  JsonObject root=request.to<JsonObject>();
  JsonObject obj=root.createNestedObject("glowdeck");
  obj["cmd"]=cmd;
  if(!strcmp(cmd,"refresh")) {
    if(team)obj["team"]=team;
  } else if(strcmp(cmd,"stop")) {
    obj["team"]=team;
    obj["limit"]=limit;
    if(colors)obj["colors"]=true;
    obj["delay"]=delay;
    obj["event"]=event;
    auto ids=obj.createNestedArray("presets");
    for(int i=0;i<gd::None;++i)ids.add(i==gd::Win ? 1 : 0);
    if(nodes) {
      assert(!deserializeJson(group,nodes));
      obj["nodes"]=group.as<JsonVariant>();
    }
  }
  assert(!request.overflowed());
  app.readFromJsonState(root);
}
static void shareColors(gd::Sports& app,bool on) {
  DynamicJsonDocument request(256);
  JsonObject root=request.to<JsonObject>();
  auto obj=root.createNestedObject("glowdeck");
  obj["cmd"]="share";
  obj["share"]=on;
  app.readFromJsonState(root);
  tick(app);
}
static void setOrder(gd::Sports& app,int order) {
  DynamicJsonDocument request(256);
  JsonObject root=request.to<JsonObject>();
  auto obj=root.createNestedObject("glowdeck");
  obj["cmd"]="order";
  obj["order"]=order;
  app.readFromJsonState(root);
  tick(app);
}
static void setCheer(gd::Sports& app,int cheer) {
  DynamicJsonDocument request(256);
  JsonObject root=request.to<JsonObject>();
  auto obj=root.createNestedObject("glowdeck");
  obj["cmd"]="cheer";
  obj["cheer"]=cheer;
  app.readFromJsonState(root);
  tick(app);
}
static JsonObject status(gd::Sports& app) {
  static DynamicJsonDocument info(8192);
  auto root=info.to<JsonObject>();
  app.addToJsonInfo(root);
  assert(!info.overflowed() && root.containsKey("glowdeck"));
  return root["glowdeck"].as<JsonObject>();
}
static void replies(gd::Sports& app,std::initializer_list<MockResponse> batch) {
  assert(workerTask && responses.empty());
  responses=batch;
  workerTask();
  workerTask=nullptr;
  assert(responses.empty() && !client.url);
  tick(app);
}
static void reply(gd::Sports& app,const string& url,const string& body,int code=200) {
  replies(app,{{url,body,code}});
}
static string game(const string& strength,int n=0) {
  return R"({"id":2026020001,"gameState":"LIVE","awayTeam":{"abbrev":"WSH","score":0},)"
         R"("homeTeam":{"abbrev":"DAL","score":)"+std::to_string(n)+
         R"(},"clock":{"timeRemaining":"08:00"},"periodDescriptor":{"number":2},)"
         R"("situation":{"situationCode":")"+strength+R"("}})";
}
static string schedule(const string& strength) {
  return R"({"games":[)"+game(strength)+"]}";
}
static void settings() {
  gd::Sports app;
  app.setup();
  AsyncWebServerRequest req;
  assert(server.handler);
  server.handler(&req);
  assert(req.gzip && req.sent);
  assert(status(app)["team"]=="UTA");
  correctPIN=false;
  send(app,"save");
  tick(app);
  assert(commits==0 && status(app)["team"]=="UTA");
  correctPIN=true;
  send(app,"save","XYZ");
  tick(app);
  send(app,"save","DAL",0);
  tick(app);
  assert(!commits && status(app)["team"]=="UTA");
  send(app,"save","DAL",70,"power",12);
  tick(app);
  assert(commits==1 && status(app)["team"]=="DAL");
  assert(workerTask && status(app)["updating"]==true);
  reply(app,scores,schedule("1451")); // A saved team's live game is preview-only.
  assert(status(app)["state"]=="LIVE" && status(app)["armed"]==false);
  // The dashboard preview carries the strip's recipe for this matchup:
  // penalty kill is WSH red pulsing (Fade) with amber; power play is DAL green.
  auto looks=status(app)["looks"];
  assert(looks.size()==12 && looks[5][0]==12 && looks[5][1]==0xC8102E && looks[5][2]==0xFFB000);
  assert(looks[4][1]==0x006847 && looks[3][1]==0xC8102E);
  assert(!workerTask && !writes);
}
static void previews() {
  gd::Sports app;
  app.setup();
  const string week=api+"club-schedule/UTA/week/", now=week+"now", day=week+"2026-12-17";
  const string empty=R"({"games":[]})";
  const string upcoming=R"({"games":[{"id":2026020558,"gameState":"FUT",)"
    R"("awayTeam":{"abbrev":"CAR"},"homeTeam":{"abbrev":"UTA"},"startTimeUTC":"2026-12-18T02:00:00Z"}]})";
  send(app,"refresh",nullptr); // Backward-compatible request without a team.
  tick(app);
  send(app,"refresh","UTA");
  tick(app);
  reply(app,scores,schedule("1451")); // The DAL response cannot overwrite UTA.
  assert(workerTask && status(app)["team"]=="UTA" && status(app)["state"]=="");
  // Discovery reads only the team's week, never the league scoreboard.
  replies(app,{{now,"",307,{day}},{day,upcoming,200,{},true}});
  auto info=status(app);
  assert(info["http"]==200 && info["updating"]==false && info["state"]=="FUT");
  assert(info["away"]=="CAR" && info["home"]=="UTA" && info["startUTC"]=="2026-12-18T02:00:00Z");
  assert(info["armed"]==false && !writes);
  send(app,"refresh","UTA");
  tick(app);
  replies(app,{{now,"",307,{"/v1/club-schedule/UTA/week/2026-12-17"}},{day,upcoming}});
  assert(status(app)["home"]=="UTA" && status(app)["feed"]=="NHL connected");
  send(app,"refresh","UTA");
  tick(app);
  replies(app,{{now,"",307,{day}},{day,empty}});
  info=status(app);
  assert(info["feed"]=="No game in the next 7 days" && info["state"]=="" && info["startUTC"]=="");

  for(const auto& location:std::vector<std::vector<string>>{
      {}, {day,day}, {"https://other.example/v1/club-schedule/UTA/week/2026-12-17"},
      {"http://api-web.nhle.com/v1/club-schedule/UTA/week/2026-12-17"}, {day+"?x=1"},
      {api+"score/2026-12-17"}, {api+"club-schedule/DAL/week/2026-12-17"},
      {"/v1/club-schedule/UTA/week/2026-xx-17"}, {"//other.example/v1/club-schedule/UTA/week/2026-12-17"}}) {
    send(app,"refresh","UTA");
    tick(app);
    replies(app,{{now,"",307,location}});
    assert(status(app)["feed"]=="Unexpected NHL redirect" && status(app)["http"]==307);
  }
  send(app,"refresh","UTA");
  tick(app);
  replies(app,{{now,"",307,{day}},{day,"",307,{day}}});
  assert(status(app)["feed"]=="Unexpected NHL redirect");
  send(app,"refresh","UTA");
  tick(app);
  reply(app,now,"",503);
  assert(status(app)["http"]==503 && status(app)["feed"]=="NHL HTTP error");
  tick(app,300000);
  assert(!workerTask && !writes && commits==1);
}
static void manual(gd::Sports& app) {
  auto info=status(app);
  assert(info["team"]=="DAL" && info["limit"]==70 && info["delay"]==12);
  assert(info["presets"][gd::Win]==1 && !info["armed"].as<bool>());
  send(app,"test");
  tick(app);
  assert(status(app)["testing"]==true && writes==1 && bri==70);
  assert(current.find("\"fx\":12")!=string::npos);
  tick(app,4999);
  assert(writes==1);
  tick(app,1);
  assert(writes==2 && bri==33 && currentPreset==13);
  tick(app,200);
  assert(status(app)["testing"]==false);
  send(app,"test","DAL",70,"win");
  tick(app);
  assert(writes==3 && currentPreset==1);
  busy=true;
  send(app,"stop");
  send(app,"start"); // Stop occupies the one-slot command queue.
  tick(app);
  busy=false;
  tick(app,999);
  assert(writes==3 && !workerTask);
  tick(app,1);
  tick(app,5000);
  assert(writes==4 && currentPreset==13 && !workerTask);
}
static void staleTicket(gd::Sports& app) {
  const unsigned prior=writes;
  send(app,"start");
  tick(app);
  assert(workerTask && status(app)["armed"]==true);
  send(app,"stop");
  tick(app);
  send(app,"start");
  tick(app);
  reply(app,scores,schedule("1451")); // From the first start.
  assert(writes==prior && workerTask);
  reply(app,scores,schedule("1551"));
  tick(app,200);
  assert(!workerTask && writes==prior);
  auto info=status(app);
  assert(info["active"]=="" && info["strength"]=="even" && info["home"]=="DAL");
}
static void monitoring(gd::Sports& app) {
  const unsigned prior=writes;
  tick(app,9799);
  assert(!workerTask);
  tick(app,1);
  reply(app,landing,game("1451"));
  assert(writes==prior+1 && bri==70);
  for(int i=0;i<100;++i)tick(app,100);
  reply(app,landing,game("1451"));
  tick(app,10000);
  assert(writes==prior+1 && status(app)["active"]=="power");
  reply(app,landing,game("1451",1));
  assert(writes==prior+2 && current.find("\"fx\":28")!=string::npos);
  tick(app,10000);
  reply(app,landing,game("1451",1));
  tick(app,1999);
  assert(writes==prior+2);
  tick(app,1);
  assert(writes==prior+3 && current.find("\"fx\":12")!=string::npos);
  tick(app,8000);
  reply(app,landing,game("1551",1));
  tick(app,10000);
  assert(writes==prior+3); // No restore after a single unconfirmed even poll.
  reply(app,landing,game("1551",1));
  tick(app,200);
  assert(writes==prior+4 && bri==33 && status(app)["held"]=="");
  send(app,"stop");
  tick(app);
  tick(app,30000);
  assert(writes==prior+4 && !workerTask);
}
static void refreshAndDelay(gd::Sports& app) {
  const unsigned prior=writes;
  send(app,"refresh");
  tick(app);
  reply(app,landing,game("1541"));
  tick(app,30000);
  assert(!workerTask && writes==prior && status(app)["armed"]==false);
  send(app,"start","DAL",70,"power",3);
  tick(app);
  reply(app,scores,schedule("1541"));
  tick(app,2999);
  assert(writes==prior);
  tick(app,1);
  // Penalty kill: the opponent with the power play (WSH red) pulses with penalty amber.
  assert(writes==prior+1 && current.find("\"fx\":12")!=string::npos);
  assert(current.find("[200,16,46]")!=string::npos && current.find("[255,176,0]")!=string::npos);
  tick(app,7000);
  reply(app,landing,"",503);
  tick(app,9999);
  assert(!workerTask && writes==prior+1);
  tick(app,1);
  assert(workerTask);
  send(app,"stop");
  tick(app);
  assert(writes==prior+2 && bri==33);
  reply(app,landing,game("1451"));
  tick(app,30000);
  assert(!workerTask && writes==prior+2 && commits==1);
  assert(status(app)["feed"]=="Stopped");
}

static void retryBusyJson(gd::Sports& app) {
  const unsigned prior=writes;
  send(app,"start");
  tick(app);
  busy=true; // Another WLED request owns the shared document for this frame.
  reply(app,scores,schedule("1451"));
  assert(writes==prior);
  busy=false;
  tick(app,300);
  assert(writes==prior+1 && current.find("\"fx\":12")!=string::npos);
  for(int i=0;i<97;++i)tick(app,100);
  reply(app,landing,game("1451"));
  assert(status(app)["active"]=="power" && writes==prior+1);
  send(app,"stop");
  tick(app);
  assert(writes==prior+2 && bri==33);
}

static void nodeSettings() {
  // Original sports_v2 settings consist of team, delay, limit and 12 preset IDs.
  blob={'B','O','S',0,17,83,1,2,3,4,5,6,7,8,9,10,11,12};
  gd::Sports app;
  app.setup();
  auto info=status(app);
  assert(info["team"]=="BOS" && info["delay"]==17 && info["limit"]==83);
  assert(info["presets"][11]==12 && info["nodes"].is<JsonArray>() && !info["nodes"].size());
  const unsigned before=commits;
  for(const auto* invalid:{
      R"([{"ip":"192.168.1.50","leds":10}])",  // self
      R"([{"ip":"192.168.1.1","leds":10}])",   // gateway
      R"([{"ip":"192.168.1.0","leds":10}])",
      R"([{"ip":"192.168.1.255","leds":10}])",
      R"([{"ip":"192.168.2.20","leds":10}])",
      R"([{"ip":"192.168.1.256","leds":10}])",
      R"([{"ip":"192.168.1.21","leds":0}])",
      R"([{"ip":"192.168.1.21","leds":65535}])",
      R"([{"ip":"192.168.1.21","leds":1},{"ip":"192.168.1.21","leds":5}])",
      R"([{"ip":"192.168.1.21","leds":1},{"ip":"192.168.1.22","leds":1},{"ip":"192.168.1.23","leds":1},{"ip":"192.168.1.24","leds":1},{"ip":"192.168.1.25","leds":1}])"}) {
    send(app,"save","DAL",70,"power",0,invalid);
    tick(app);
    assert(!workerTask && commits==before && status(app)["team"]=="BOS");
    assert(status(app)["error"]=="Check node IPs, local subnet and LED counts");
  }
  assert(posts.empty());
}
static const char* nodes=R"([{"ip":"192.168.1.21","leds":120},{"ip":"192.168.1.22","leds":5278}])";
static const char* one=R"([{"ip":"192.168.1.21","mac":"123456789ABC"}])";
static string peer(int host,bool post=false) {
  return "http://192.168.1."+std::to_string(host)+(post?"/json/state":"/json/si");
}
static string original(int host) {
  const char* mac=host==21?"123456789abc":"fedcba987654";
  return string(R"({"info":{"live":false,"mac":")")+mac+
    R"("},"state":{"nl":{"on":false},"pl":-1,"ps":7,"on":false,"bri":)"+std::to_string(host)+
    R"(,"udpn":{"send":true},"ledmap":3,"psave":2,"seg":[)"
    R"({"id":0,"start":0,"stop":48,"on":true,"fx":1,"sx":27,"ix":64,"pal":2,"col":[[1,2,3,9],[4,5,6],[7,8,9]]},)"
    R"({"id":3,"on":false,"sel":false,"fx":8,"sx":9,"ix":7,"pal":4,"col":[[9,8,7],[6,5,4],[3,2,1]]}]}})";
}
static JsonObject lastPost(int host) {
  static DynamicJsonDocument body(8192);
  assert(!posts.empty() && posts.back().first==peer(host,true));
  assert(!deserializeJson(body,posts.back().second));
  auto cmd=body.as<JsonObject>();
  assert(cmd["udpn"]["nn"]==true && cmd["udpn"].size()==1 && cmd["tt"]==0);
  for(auto key:{"ps","psave","ledmap","win","live","transition"})assert(!cmd.containsKey(key));
  assert(cmd["seg"].size()==2 && cmd["seg"][0]["id"]==0 && cmd["seg"][1]["id"]==3);
  for(JsonObject s:cmd["seg"].as<JsonArray>()) {
    for(auto key:{"i","start","stop","sel","n","bri","grp","rev"})assert(!s.containsKey(key));
  }
  return cmd;
}
// A switch or restore reads the currently playing scene, never the original.
static void exchange(gd::Sports& app,int host,int fx,int limit=70,bool restore=false) {
  const auto n=posts.size();
  string current=original(host);
  if(restore || (fx==28 && currentPreset!=1 && limit==70))current.replace(current.find("[1,2,3,9]"),9,"[8,8,8,8]");
  replies(app,{{peer(host),current,200,{},true}});
  reply(app,peer(host,true),R"({"success":true})");
  auto data=lastPost(host);
  assert(posts.size()==n+1);
  if(restore) {
    assert(data["on"]==false && data["bri"]==host && data["pd"]==7);
    assert(data["seg"][0]["fx"]==1 && data["seg"][0]["pal"]==2);
    assert(data["seg"][0]["col"][0][3]==9 && data["seg"][0]["col"][1][3]==0);
    assert(data["seg"][1]["on"]==false && data["seg"][1]["fx"]==8);
  } else {
    assert(data["on"]==true && data["bri"]==limit);
    for(JsonObject seg:data["seg"].as<JsonArray>()) {
      assert(seg["on"]==true && seg["fx"]==fx && seg["pal"]==0);
      // Power play: DAL green pulses with penalty amber on every receiver.
      if(fx==12)assert(seg["sx"]==150 && seg["ix"]==0 && seg["col"][0][1]==104 &&
                       seg["col"][1][0]==255 && seg["col"][1][1]==176 && seg["col"][1][2]==0);
      if(fx==0)assert(seg["col"][0][1]==255 && seg["col"][0][2]==255);
    }
  }
}
static void nativeEffects() {
  gd::Sports app;
  app.setup();
  send(app,"save","DAL",70,"power",0,nodes);
  tick(app);
  reply(app,scores,schedule("1451"));
  assert(!workerTask && posts.empty());
  send(app,"test","DAL",70,"power",0,nodes);
  tick(app);
  exchange(app,21,12);
  exchange(app,22,12);
  assert(status(app)["receiversActive"]==2 && status(app)["nodes"][1]["leds"]==5278);
  for(unsigned i=0;i<499;++i)tick(app,10);
  assert(!workerTask && posts.size()==2);
  tick(app,10);
  assert(status(app)["recovering"]==true);
  exchange(app,21,0,0,true);
  exchange(app,22,0,0,true);
  assert(!workerTask && status(app)["recovering"]==false && bri==33);

  send(app,"start","DAL",70,"power",3,one);
  tick(app);
  reply(app,scores,schedule("1451"));
  tick(app,2999);
  assert(!workerTask);
  tick(app,1);
  exchange(app,21,12);
  tick(app,7000);
  reply(app,landing,game("1451"));
  assert(!workerTask);
  tick(app,10000);
  reply(app,landing,game("1451",1));
  tick(app,3000);
  exchange(app,21,28);
  tick(app,7000);
  reply(app,landing,game("1451",1));
  tick(app,5000);
  exchange(app,21,12);
  send(app,"stop");
  tick(app);
  exchange(app,21,0,0,true);
  assert(!workerTask && status(app)["receiversActive"]==0);
  posts.clear();
}
static void failures() {
  gd::Sports app;
  app.setup();
  auto play=[&]{
    send(app,"test","DAL",70,"power",0,one);
    tick(app);
    assert(workerTask && status(app)["active"]=="power");
  };
  auto stop=[&]{send(app,"stop");tick(app);};
  for(string bad:{original(22),string("{}"),string("{"),string(11000,' ')}) {
    play();
    reply(app,peer(21),bad);
    assert(!workerTask && posts.empty() && status(app)["nodeError"]!="");
    stop();
  }
  play();
  stop(); // Stop before the GET completes must suppress the event entirely.
  reply(app,peer(21),original(21));
  assert(!workerTask && posts.empty());
  play();
  reply(app,peer(21),original(21));
  stop(); // Stop after a POST has been scheduled must restore, even on a lost ACK.
  reply(app,peer(21,true),"",503);
  tick(app,1000);
  exchange(app,21,0,0,true);
  assert(!workerTask && posts.size()==2);
  posts.clear();

  play();
  reply(app,peer(21),"",307);
  assert(!workerTask && posts.empty());
  tick(app,999);
  assert(!workerTask);
  tick(app,1);
  exchange(app,21,12);
  stop();
  reply(app,peer(21),original(22)); // IP reused. Never write to another MAC.
  tick(app,1000);
  exchange(app,21,0,0,true);
  assert(!workerTask && posts.size()==2 && status(app)["nodeError"]=="");
  posts.clear();
}
static void isolatedFailures() {
  gd::Sports app;
  app.setup();
  send(app,"test","DAL",70,"power",0,nodes);
  tick(app);
  reply(app,peer(21),"",503);
  assert(status(app)["nodeIP"]=="192.168.1.21");
  tick(app);
  exchange(app,22,12);
  tick(app,1000);
  busy=true;
  reply(app,peer(21),original(21));
  assert(!workerTask && posts.size()==1);
  busy=false;
  tick(app);
  reply(app,peer(21,true),R"({"success":false})");
  assert(status(app)["receiversActive"]==1);
  tick(app,2000);
  exchange(app,21,12);
  assert(status(app)["receiversActive"]==2);
  tick(app,2000);
  exchange(app,22,0,0,true);
  for(unsigned attempt=0;attempt<6;attempt++) {
    if(attempt)tick(app,1000u<<(attempt-1));
    reply(app,peer(21),"",503);
  }
  tick(app,60000);
  assert(!workerTask && status(app)["recovering"]==false && bri==33);
  assert(status(app)["nodeIP"]=="192.168.1.21" && status(app)["nodeError"]=="Restore failed. Check receiver scenes");
  posts.clear();

  for(const char* field:{"live","frz","nl","pl","seg"}) {
    DynamicJsonDocument doc(8192);
    assert(!deserializeJson(doc,original(21)));
    auto state=doc["state"].as<JsonObject>();
    if(!strcmp(field,"live"))doc["info"]["live"]=true;
    if(!strcmp(field,"frz"))state["seg"][0]["frz"]=true;
    if(!strcmp(field,"nl"))state["nl"]["on"]=true;
    if(!strcmp(field,"pl"))state["pl"]=1;
    if(!strcmp(field,"seg"))state["seg"][1].remove("col");
    string data;
    serializeJson(doc,data);
    send(app,"test","DAL",70,"power",0,one);
    tick(app);
    reply(app,peer(21),data);
    assert(!workerTask && posts.empty() && status(app)["nodeError"]!="");
    send(app,"stop");
    tick(app);
  }

  // A local preset ID is meaningful only on the primary.
  send(app,"test","DAL",70,"win",0,one);
  tick(app);
  assert(currentPreset==1);
  exchange(app,21,28);
  tick(app,5000);
  exchange(app,21,0,0,true);
  assert(!workerTask && currentPreset==13);
  posts.clear();
}
static void scopedTest(gd::Sports& app) {
  const unsigned before=writes, saves=commits;
  for(const auto* bad:{"[]",nodes}) {
    send(app,"identify","DAL",20,"goal",0,bad);
    tick(app);
    assert(!workerTask && status(app)["testing"]==false);
  }
  const char* target=R"([{"ip":"192.168.1.29","leds":481}])";
  send(app,"identify","DAL",100,"goal",0,target);
  tick(app);
  exchange(app,29,0,48);
  auto info=status(app);
  assert(info["testing"]==true && info["identifying"]=="192.168.1.29");
  assert(info["nodes"][0]["ip"]=="192.168.1.21" && info["temporary"]==false);
  tick(app,5000);
  exchange(app,29,0,0,true);
  assert(status(app)["identifying"]=="" && status(app)["testing"]==false);
  assert(posts.size()==2 && writes==before && commits==saves && !workerTask);
  posts.clear();
}
static void phaseTwo() {
  // Version 2.0.1 stored the original 18 bytes plus four address/length pairs.
  blob={'D','A','L',0,12,70,0,0,0,0,0,0,0,0,0,0,0,1,192,168,1,21,120,0,192,168,1,22,48,2};
  blob.resize(42,0);
  gd::Sports legacy;
  legacy.setup();
  auto info=status(legacy);
  assert(info["colors"]==true && info["temporary"]==false && info["nodes"][1]["leds"]==560);
  assert(info["mask"]=="255.255.255.0" && info["gw"]=="192.168.1.1");
  scopedTest(legacy);
  const char* targets=R"([{"ip":"192.168.1.21","leds":120,"name":"Shelf","mac":"123456789abc"},{"ip":"192.168.1.22","leds":560,"name":"Matrix","mac":"fedcba987654"}])";
  const unsigned before=commits;
  send(legacy,"save","DAL",75,"power",0,R"([{"ip":"192.168.1.20","leds":8,"mac":"abc"}])");
  tick(legacy);
  assert(commits==before);
  send(legacy,"save","DAL",75,"power",0,targets,true);
  tick(legacy);
  reply(legacy,scores,schedule("1551"));
  assert(commits==before+1 && posts.empty());
  gd::Sports app;
  app.setup();
  assert(status(app)["nodes"][1]["name"]=="Matrix" && status(app)["nodes"][0]["mac"]=="123456789abc");
  assert(status(app)["temporary"]==false && status(app)["colors"]==true);
  send(app,"test","CHI",50,"goal");
  tick(app);
  tick(app,5000);
  assert(status(app)["temporary"]==true && status(app)["colors"]==false);
  assert(status(app)["nodes"].size()==0 && commits==before+1);
  send(app,"revert");
  tick(app);
  reply(app,scores,schedule("1551"));
  assert(status(app)["temporary"]==false && status(app)["nodes"].size()==2 && status(app)["colors"]==true);
  send(app,"start","DAL",75,"power",0,targets,true);
  tick(app);
  reply(app,scores,schedule("1551"));
  tick(app,250);
  app.handleOverlayDraw();
  assert(status(app)["active"]=="matchup" && status(app)["held"]=="matchup");
  assert(posts.empty() && bri==60 && strip.pixels[0]==0xC8102E && strip.pixels[59]==0x006847);
  tick(app,9750);
  reply(app,landing,game("1551",1));
  exchange(app,21,28,75);
  exchange(app,22,28,75);
  assert(status(app)["receiversActive"]==2 && status(app)["active"]=="goal");
  tick(app,10000);
  reply(app,landing,game("1551",1));
  tick(app,2000);
  exchange(app,21,0,0,true);
  exchange(app,22,0,0,true);
  assert(status(app)["receiversActive"]==0 && status(app)["active"]=="matchup");
  // Team colors on receivers can be switched on and off while monitoring.
  shareColors(app,true);
  assert(status(app)["share"]==true && status(app)["temporary"]==true && status(app)["armed"]==true);
  exchange(app,21,98,60);
  exchange(app,22,98,60);
  for(JsonObject seg:lastPost(22)["seg"].as<JsonArray>()) {
    assert(seg["sx"]==255 && seg["ix"]==50);
    assert(seg["col"][0][0]==0xC8 && seg["col"][0][1]==0x10 && seg["col"][1][1]==0x68 && seg["col"][1][2]==0x47);
  }
  assert(status(app)["receiversActive"]==2 && status(app)["active"]=="matchup");
  // Strip order applies at once while monitoring, on the primary and on receivers.
  // DAL is the followed team and plays at home, so "followed team first" puts DAL green first.
  assert(status(app)["order"]==0 && status(app)["isHome"]==true);
  setOrder(app,9); // out of range: ignored
  assert(status(app)["order"]==0);
  setOrder(app,2);
  tick(app,250);
  app.handleOverlayDraw();
  assert(status(app)["order"]==2 && strip.pixels[0]==0x006847 && strip.pixels[59]==0xC8102E);
  exchange(app,21,98,60);
  exchange(app,22,98,60);
  for(JsonObject seg:lastPost(22)["seg"].as<JsonArray>())
    assert(seg["col"][0][1]==0x68 && seg["col"][0][2]==0x47 && seg["col"][1][0]==0xC8 && seg["col"][1][1]==0x10);
  assert(status(app)["receiversActive"]==2);
  setOrder(app,3); // opponent first: back to CHI red first
  tick(app,250);
  app.handleOverlayDraw();
  assert(strip.pixels[0]==0xC8102E && strip.pixels[59]==0x006847);
  exchange(app,21,98,60);
  exchange(app,22,98,60);
  assert(lastPost(22)["seg"][0]["col"][0][0]==0xC8);
  setOrder(app,0);
  exchange(app,21,98,60);
  exchange(app,22,98,60);
  shareColors(app,false);
  exchange(app,21,0,0,true);
  exchange(app,22,0,0,true);
  assert(status(app)["receiversActive"]==0 && status(app)["share"]==false);
  posts.clear();
  send(app,"stop");
  tick(app);
  assert(status(app)["armed"]==false && bri==33 && currentPreset==13);
  assert(posts.empty() && !workerTask && commits==before+1);
}

// ESPN leagues: request order, conference lookup, team colors and scoring runs.
static void espnSend(gd::Sports& app,const char* cmd,const char* league,uint32_t id,bool tint=true) {
  DynamicJsonDocument request(2048);
  JsonObject root=request.to<JsonObject>();
  JsonObject obj=root.createNestedObject("glowdeck");
  obj["cmd"]=cmd; obj["team"]="DAL"; obj["league"]=league; obj["teamId"]=id;
  obj["limit"]=80; obj["delay"]=0; obj["event"]="goal";
  if(tint){auto t=obj.createNestedArray("tint");t.add(0x552583);t.add(0xFDB927);}
  auto ids=obj.createNestedArray("presets");
  for(int i=0;i<gd::None;++i)ids.add(0);
  app.readFromJsonState(root);
}
static string espnEvent(const string& state,int lal,int den,int period=1) {
  // Keep "next event" outside the pregame window regardless of the host date.
  const auto tomorrow=std::time(nullptr)+24*60*60;
  char date[24];
  std::strftime(date,sizeof(date),"%Y-%m-%dT%H:%MZ",std::gmtime(&tomorrow));
  return string(R"({"id":"401910148","date":")")+date+R"(","competitions":[{"competitors":[)"
    R"({"homeAway":"home","score":")"+std::to_string(den)+R"(","team":{"id":"7","abbreviation":"DEN","color":"0e2240","alternateColor":"fec524"}},)"
    R"({"homeAway":"away","score":")"+std::to_string(lal)+R"(","team":{"id":"13","abbreviation":"LAL","color":"552583","alternateColor":"fdb927"}}],)"
    R"("status":{"clock":600.0,"displayClock":"10:00","period":)"+std::to_string(period)+
    R"(,"type":{"name":"STATUS_IN_PROGRESS","state":")"+state+R"(","shortDetail":"10:00 - 1st"}}}]})";
}
static void espnFlow() {
  const string base="https://site.api.espn.com/apis/site/v2/sports/";
  const string board=base+"basketball/nba/scoreboard", single=board+"/401910148", team=base+"basketball/nba/teams/13";
  const string none=R"({"leagues":[],"events":[]})";
  gd::Sports app;
  app.setup();
  const unsigned before=commits;
  espnSend(app,"save","xfl",13);
  tick(app);
  espnSend(app,"save","nba",0);
  tick(app);
  assert(commits==before);
  espnSend(app,"save","nba",13);
  tick(app);
  assert(commits==before+1 && blob.size()==340);
  // No game today: the team endpoint supplies the next one.
  replies(app,{{board,none},{team,R"({"team":{"id":"13","groups":{"id":"4"},"nextEvent":[)"+espnEvent("pre",0,0)+"]}}"}});
  auto info=status(app);
  assert(info["league"]=="nba" && info["teamId"]==13 && info["feed"]=="ESPN connected");
  assert(info["state"]=="FUT" && info["away"]=="LAL" && info["home"]=="DEN" && info["hc"]==0x0e2240);
  // Saved settings survive a restart; 2.5 settings still load as NHL.
  {
    gd::Sports again;
    again.setup();
    assert(status(again)["league"]=="nba" && status(again)["teamId"]==13);
    const auto saved=blob;
    blob.resize(224);
    blob[223]=0; // 2.5 stored a reserved zero byte here
    gd::Sports older;
    older.setup();
    assert(status(older)["league"]=="nhl" && status(older)["team"]=="DAL");
    blob=saved;
    blob[336]=0b101; // segments 0 and 2
    gd::Sports chosen;
    chosen.setup();
    assert(status(chosen)["segs"]==5 && status(chosen)["league"]=="nba");
    blob.resize(336); // up to 2.10.22: no segment choice, so every segment
    gd::Sports before23;
    before23.setup();
    assert(status(before23)["segs"]==0 && status(before23)["league"]=="nba" && status(before23)["order"]==0);
    blob=saved;
    blob.resize(236); // 2.6 to 2.8 had no alert settings
    gd::Sports before29;
    before29.setup();
    assert(status(before29)["league"]=="nba" && status(before29)["ntfy"]=="" && status(before29)["alerts"]==3086);
    blob=saved;
  }
  const unsigned prior=writes;
  espnSend(app,"start","nba",13);
  tick(app);
  reply(app,board,R"({"events":[)"+espnEvent("in",0,0)+"]}");
  assert(status(app)["state"]=="LIVE" && status(app)["active"]=="" && writes==prior); // armed mid-game
  const int scores[][2]={{0,0},{3,0},{5,0},{8,0}};
  for(auto& sc:scores) {
    tick(app,10000);
    reply(app,single,espnEvent("in",sc[0],sc[1]));
  }
  tick(app,200);
  assert(status(app)["active"]=="goal" && status(app)["as"]==8);
  assert(writes>prior && current.find("[85,37,131]")!=string::npos); // lead change, then the 8-0 run, in dashboard team colors
  assert(urls.back()==single);
  // After the final, the small team endpoint names the next game: no daily
  // scoreboard. That game is then followed by id, every 15 minutes while it
  // is hours away.
  tick(app,10000);
  reply(app,single,espnEvent("post",8,0,4));
  assert(status(app)["state"]=="FINAL");
  tick(app,300000);
  reply(app,team,R"({"team":{"id":"13","nextEvent":[)"+espnEvent("pre",0,0)+"]}}");
  assert(status(app)["state"]=="FUT" && status(app)["feed"]=="ESPN connected");
  tick(app,300000);
  assert(!workerTask);
  tick(app,600000);
  reply(app,single,espnEvent("pre",0,0));
  assert(status(app)["state"]=="FUT");
  send(app,"stop");
  tick(app);
  tick(app,30000);
  assert(!workerTask && status(app)["armed"]==false);

  // College: learn the conference first, then use its scoreboard.
  const string cbb=base+"basketball/mens-college-basketball/";
  espnSend(app,"refresh","ncaab",2305,false);
  tick(app);
  replies(app,{{cbb+"teams/2305",R"({"team":{"id":"2305","groups":{"id":"8","parent":{"id":"50"}}}})"},
               {cbb+"scoreboard?groups=8",none}});
  assert(status(app)["feed"]=="No upcoming game" && status(app)["league"]=="ncaab");
  espnSend(app,"refresh","ncaab",2305,false);
  tick(app);
  replies(app,{{cbb+"scoreboard?groups=8",none},{cbb+"teams/2305",R"({"team":{"id":"2305","groups":{"id":"8"}}})"}});
  espnSend(app,"refresh","ncaab",2305,false);
  tick(app);
  reply(app,cbb+"scoreboard?groups=8","",503);
  assert(status(app)["feed"]=="ESPN HTTP error" && status(app)["http"]==503);
}

// Phone alerts: settings, URL checks, a test message and a delayed-goal alert.
static void alertSend(gd::Sports& app,const char* cmd,const char* ntfy,int mask=-1) {
  DynamicJsonDocument request(2048);
  JsonObject root=request.to<JsonObject>();
  JsonObject obj=root.createNestedObject("glowdeck");
  obj["cmd"]=cmd;
  obj["ntfy"]=ntfy;
  if(strcmp(cmd,"alert")) {
    obj["team"]="DAL"; obj["limit"]=70; obj["delay"]=0;
    if(mask>=0)obj["alerts"]=mask;
    auto ids=obj.createNestedArray("presets");
    for(int i=0;i<gd::None;++i)ids.add(0);
  }
  app.readFromJsonState(root);
  tick(app);
}
static void phoneAlerts() {
  blob.clear();
  posts.clear();
  gd::Sports app;
  app.setup();
  assert(status(app)["ntfy"]=="" && status(app)["alerts"]==3086);
  const unsigned before=commits;
  for(auto bad:{"http://ntfy.sh/x","https://ntfy.sh/","https://ntfy.sh/a b","https://ntfy.sh/a/b","https://Bad.host/x"}) {
    alertSend(app,"save",bad);
    assert(commits==before && status(app)["ntfy"]=="");
  }
  alertSend(app,"alert","https://ntfy.sh/");
  assert(!workerTask);
  // A test message goes out at once, without touching the lights.
  alertSend(app,"alert","https://ntfy.sh/glowdeck-try");
  assert(status(app)["alertAge"]==-1);
  replies(app,{{"https://ntfy.sh/",R"({"id":"1"})"}});
  assert(posts.back().first=="https://ntfy.sh/");
  assert(posts.back().second.find(R"("topic":"glowdeck-try")")!=string::npos);
  assert(posts.back().second.find(R"("title":"GlowDeck test")")!=string::npos);
  tick(app,250); // status snapshots refresh every 200 ms
  assert(status(app)["alertAge"]==0 && status(app)["alertError"]=="");
  // Only goals and wins are selected. Save, then monitor a game.
  alertSend(app,"save","https://ntfy.sh/glowdeck-test",1<<gd::Goal|1<<gd::Win);
  assert(commits==before+1 && blob.size()==340 && status(app)["alerts"]==(1<<gd::Goal|1<<gd::Win));
  assert(status(app)["ntfy"]=="https://ntfy.sh/glowdeck-test");
  reply(app,scores,schedule("1551"));
  alertSend(app,"start","https://ntfy.sh/glowdeck-test",1<<gd::Goal|1<<gd::Win);
  reply(app,scores,schedule("1551"));
  tick(app,10000);
  reply(app,landing,game("1551",1)); // DAL scores
  tick(app);
  assert(workerTask); // the alert goes out before the next score request
  const auto sent=posts.size();
  replies(app,{{"https://ntfy.sh/",R"({"id":"2"})"}});
  assert(posts.size()==sent+1);
  const string& body=posts.back().second;
  assert(body.find(R"("topic":"glowdeck-test")")!=string::npos && body.find(R"("title":"Goal!")")!=string::npos);
  assert(body.find(R"("message":"WSH 0 - 1 DAL")")!=string::npos && body.find(R"("priority":4)")!=string::npos);
  assert(body.find(R"("click":"http://192.168.1.50/sports")")!=string::npos);
  // A failed delivery is reported and doesn't block the feed.
  tick(app,12000);
  reply(app,landing,game("1551",2));
  tick(app);
  replies(app,{{"https://ntfy.sh/","",500}});
  tick(app,250);
  assert(string(status(app)["alertError"].as<const char*>()).find("not delivered")!=string::npos);
  tick(app,10000);
  assert(workerTask);
  reply(app,landing,game("1551",2));
  send(app,"stop");
  tick(app);
  assert(!workerTask);
}
static void snapshotFields() {
  assert(gd::Lights::validTeam("ANA") && gd::Lights::validTeam("WSH"));
  for (const char* invalid : {"", "AN", "ANAA", "ana", "XYZ"})
    assert(!gd::Lights::validTeam(invalid));
  assert(!gd::Lights::validTeam(nullptr));

  DynamicJsonDocument doc(256);
  char team[]="UTA";
  gd::copyField(doc.to<JsonObject>(), "team", team);
  team[0]='X';
  assert(doc["team"]=="UTA");
}
static void branding() {
  gd::Sports app;
  app.setup();
  assert(!strcmp(apSSID,"GlowDeck-AP") && !strcmp(serverDescription,"GlowDeck"));
  assert(!strcmp(apPass,"glowdeck"));
  assert(!strcmp(cmDNS,"glowdeck-d3e4f5"));
  // Names and passwords the user chose survive later restarts.
  strcpy(apSSID,"Den lights"); strcpy(serverDescription,"Den"); strcpy(cmDNS,"den"); strcpy(apPass,"den-secret");
  app.setup();
  assert(!strcmp(apSSID,"Den lights") && !strcmp(serverDescription,"Den") && !strcmp(cmDNS,"den"));
  assert(!strcmp(apPass,"den-secret"));
}

// Test while monitoring: plays for 5 s and returns to the game without stopping.
static void testWhileArmed() {
  gd::Sports app;
  app.setup();
  send(app,"start");
  tick(app);
  reply(app,scores,schedule("1551"));
  tick(app,200);
  assert(status(app)["armed"]==true && status(app)["active"]=="");
  const unsigned prior=writes;
  send(app,"test","DAL",70,"win");
  tick(app);
  auto info=status(app);
  assert(info["testing"]==true && info["armed"]==true && info["error"]=="");
  assert(writes==prior+1 && currentPreset==1);
  tick(app,5000);
  tick(app,200);
  info=status(app);
  assert(info["testing"]==false && info["armed"]==true);
  assert(writes==prior+2 && currentPreset==13);
  send(app,"stop");
  tick(app);
  assert(status(app)["armed"]==false);
}
static void soundSend(gd::Sports& app,const char* json) {
  DynamicJsonDocument request(1024);
  assert(!deserializeJson(request,json));
  JsonObject root=request.as<JsonObject>();
  app.readFromJsonState(root);
  tick(app);
}
static string lastPlayed() {
  return gd::Speaker::played.empty() ? "" : gd::Speaker::played.back();
}
// A mono 16-bit WAV of `samples` zeros, named in a LIST/INFO chunk like the page writes.
static std::vector<uint8_t> wavFile(const string& name,uint32_t rate,uint32_t samples) {
  std::vector<uint8_t> b;
  auto put=[&](const char* t){b.insert(b.end(),t,t+4);};
  auto u32=[&](uint32_t v){for(int i=0;i<4;++i)b.push_back(uint8_t(v>>(8*i)));};
  auto u16=[&](uint16_t v){b.push_back(uint8_t(v));b.push_back(uint8_t(v>>8));};
  put("RIFF"); u32(0); put("WAVE");
  put("fmt "); u32(16); u16(1); u16(1); u32(rate); u32(rate*2); u16(2); u16(16);
  if(!name.empty()) {
    const uint32_t n=uint32_t(name.size()+1), pad=n&1;
    put("LIST"); u32(4+8+n+pad); put("INFO"); put("INAM"); u32(n);
    b.insert(b.end(),name.begin(),name.end()); b.push_back(0);
    if(pad)b.push_back(0);
  }
  put("data"); u32(samples*2);
  b.resize(b.size()+samples*2,0);
  return b;
}
static void sounds() {
  using gd::Speaker;
  soundBlob.clear();
  gd::Sports app;
  app.setup();
  tick(app);
  JsonObject snd=status(app)["sound"];
  // Defaults: nothing wired, so nothing plays, and game events don't report it.
  assert(snd["ready"]==false && snd["bclk"]==-1 && snd["vol"]==50 && snd["max"]==70 && snd["on"]==true);
  assert(snd["brownout"]==false);
  assert(snd["picks"].size()==12 && snd["picks"][2]==int(gd::Synth::Horn) && snd["picks"][0]==0);
  send(app,"test","DAL",70,"goal");
  tick(app);
  assert(Speaker::played.empty() && status(app)["sound"]["error"]=="");
  tick(app,5000);
  // A preview says why it is silent.
  soundSend(app,R"({"glowdeck":{"cmd":"play","event":"goal"}})");
  assert(status(app)["sound"]["error"]=="Set the speaker pins first" && Speaker::played.empty());

  const char* wired=R"({"glowdeck":{"cmd":"sound","sound":{"on":true,"vol":70,"bclk":12,"ws":11,"dout":13,"amp":-1,)"
                    R"("picks":[0,3,100,0,0,0,4,3,9,5,6,7]}}})";
  correctPIN=false;
  soundSend(app,wired);
  assert(!soundCommits && status(app)["sound"]["error"]=="Unlock settings before saving");
  correctPIN=true;
  // Shared pins and a missing data pin are refused.
  soundSend(app,R"({"glowdeck":{"cmd":"sound","sound":{"on":true,"vol":70,"bclk":12,"ws":12,"dout":13,"amp":-1,"picks":[0,0,0,0,0,0,0,0,0,0,0,0]}}})");
  assert(!soundCommits && status(app)["sound"]["error"]=="Invalid sound settings");
  soundSend(app,R"({"glowdeck":{"cmd":"sound","sound":{"on":true,"vol":70,"bclk":12,"ws":11,"dout":-1,"amp":-1,"picks":[0,0,0,0,0,0,0,0,0,0,0,0]}}})");
  soundSend(app,R"({"glowdeck":{"cmd":"sound","sound":{"on":true,"vol":101,"bclk":12,"ws":11,"dout":13,"amp":-1,"picks":[0,0,0,0,0,0,0,0,0,0,0,0]}}})");
  soundSend(app,R"({"glowdeck":{"cmd":"sound","sound":{"on":true,"vol":70,"bclk":12,"ws":11,"dout":13,"amp":-1,"picks":[0,0,0,0,0,0,0,0,0,0,0,99]}}})");
  assert(!soundCommits && status(app)["sound"]["error"]=="Invalid sound settings");
  // A pin another WLED feature holds is reported, and nothing is opened.
  Speaker::refuse="GPIO 12 is used by LEDs";
  soundSend(app,wired);
  assert(soundCommits==1 && soundBlob.size()==20);
  snd=status(app)["sound"];
  assert(snd["ready"]==false && snd["error"]=="GPIO 12 is used by LEDs");
  // Saving again retries the pins.
  soundSend(app,wired);
  snd=status(app)["sound"];
  assert(soundCommits==2 && snd["ready"]==true && snd["error"]=="" && snd["vol"]==70 && snd["bclk"]==12);
  const int opens=Speaker::opens;
  // A volume change keeps the open I2S channel.
  soundSend(app,R"({"glowdeck":{"cmd":"sound","sound":{"on":true,"vol":40,"bclk":12,"ws":11,"dout":13,"amp":-1,)"
                R"("picks":[0,3,100,0,0,0,4,3,9,5,6,7]}}})");
  assert(Speaker::opens==opens && status(app)["sound"]["vol"]==40);

  // Previews: the saved pick and volume, or the page's unsaved choice.
  soundSend(app,R"({"glowdeck":{"cmd":"play","event":"win"}})");
  assert(lastPlayed()=="sound 6 40");
  soundSend(app,R"({"glowdeck":{"cmd":"play","event":"win","pick":8,"vol":90}})");
  assert(lastPlayed()=="sound 8 90");
  // An uploaded sound must exist to play.
  const size_t before=Speaker::played.size();
  soundSend(app,R"({"glowdeck":{"cmd":"play","event":"goal"}})");
  assert(Speaker::played.size()==before &&
         status(app)["sound"]["error"]=="That uploaded sound is gone. Choose another for this event.");
  // The library lists uploaded sounds by name and length, read from their WAV headers.
  clipFiles["/gdc-0.wav"]=wavFile("Goal horn",22050,2*22050);
  clipFiles["/gdc-3.wav"]=wavFile("",16000,8000);
  clipFiles["/gdc-16.wav"]=wavFile("Out of range",16000,8000); // only ids 0-15 count
  assert(status(app)["sound"]["library"].size()==0);
  soundSend(app,R"({"glowdeck":{"cmd":"clips"}})");
  JsonArray lib=status(app)["sound"]["library"];
  assert(lib.size()==2 && lib[0]["id"]==0 && lib[0]["name"]=="Goal horn" && lib[0]["ms"]==2000);
  assert(lib[1]["id"]==3 && lib[1]["name"]=="Sound 4" && lib[1]["ms"]==500);
  soundSend(app,R"({"glowdeck":{"cmd":"play","event":"goal"}})");
  assert(lastPlayed()=="clip /gdc-0.wav 40" && status(app)["sound"]["error"]=="");
  // One uploaded sound serves several events, and any event can preview any sound.
  soundSend(app,R"({"glowdeck":{"cmd":"play","event":"win","pick":100}})");
  assert(lastPlayed()=="clip /gdc-0.wav 40");
  soundSend(app,R"({"glowdeck":{"cmd":"play","event":"loss","pick":103}})");
  assert(lastPlayed()=="clip /gdc-3.wav 40");

  // Tests play the event's sound with the lights.
  send(app,"test","DAL",70,"period");
  tick(app);
  assert(lastPlayed()=="sound 3 40");
  tick(app,5000);
  tick(app,200);
  // While monitoring, events play once, when the lights show them.
  send(app,"start");
  tick(app);
  reply(app,scores,schedule("1551"));
  tick(app,200);
  const size_t quiet=Speaker::played.size();
  assert(Speaker::played.size()==quiet);
  tick(app,10000);
  reply(app,landing,game("1551",1));
  tick(app,200);
  assert(Speaker::played.size()==quiet+1 && lastPlayed()=="clip /gdc-0.wav 40");
  tick(app,200);
  assert(Speaker::played.size()==quiet+1);
  // Muted: events stay silent, the lights still run.
  soundSend(app,R"({"glowdeck":{"cmd":"sound","sound":{"on":false,"vol":40,"bclk":12,"ws":11,"dout":13,"amp":-1,)"
                R"("picks":[0,3,100,0,0,0,4,3,9,5,6,7]}}})");
  const int stops=Speaker::stops;
  soundSend(app,R"({"glowdeck":{"cmd":"hush"}})");
  assert(Speaker::stops==stops+1);
  send(app,"stop");
  tick(app);
  assert(Speaker::stops==stops+2);

  // A restart reads the saved sound settings and opens the speaker. After a brownout the card
  // says so until the sound settings are saved again.
  Speaker::lowPower=true;
  gd::Sports again;
  again.setup();
  tick(again);
  snd=status(again)["sound"];
  assert(snd["ready"]==true && snd["on"]==false && snd["picks"][2]==100 && snd["library"].size()==2);
  assert(snd["brownout"]==true && snd["max"]==100); // that page sent no limit: full range
  // The limit caps saved and previewed volumes alike.
  soundSend(again,R"({"glowdeck":{"cmd":"sound","sound":{"on":true,"vol":90,"max":60,"bclk":12,"ws":11,"dout":13,"amp":-1,)"
                  R"("picks":[0,3,100,0,0,0,4,3,9,5,6,7]}}})");
  snd=status(again)["sound"];
  assert(snd["brownout"]==false && snd["max"]==60 && snd["vol"]==90);
  soundSend(again,R"({"glowdeck":{"cmd":"play","event":"win"}})");
  assert(lastPlayed()=="sound 6 60");
  soundSend(again,R"({"glowdeck":{"cmd":"play","event":"win","vol":40}})");
  assert(lastPlayed()=="sound 6 40");
  soundSend(again,R"({"glowdeck":{"cmd":"sound","sound":{"on":true,"vol":90,"max":5,"bclk":12,"ws":11,"dout":13,"amp":-1,)"
                  R"("picks":[0,3,100,0,0,0,4,3,9,5,6,7]}}})");
  assert(status(again)["sound"]["error"]=="Invalid sound settings");
  Speaker::lowPower=false;
  // Settings saved before the limit existed (18 bytes) load with the safe default.
  soundBlob.resize(18);
  gd::Sports older;
  older.setup();
  tick(older);
  snd=status(older)["sound"];
  assert(snd["ready"]==true && snd["max"]==70 && snd["vol"]==90);
  clipFiles.clear();

  // Upgrading from v2.2.1-audio: per-event clips (pick 255) join the library, and the events
  // keep playing them. An event whose clip was never uploaded turns Off. Pins stay.
  {
    gd::SoundConfig old;
    old.bclk=12; old.ws=11; old.dout=13;
    old.pick[gd::Goal]=255; old.pick[gd::Win]=255; old.pick[gd::Loss]=255;
    soundBlob.assign(reinterpret_cast<uint8_t*>(&old),reinterpret_cast<uint8_t*>(&old)+18);
    clipFiles["/gdc-0.wav"]=wavFile("Already here",16000,1600);
    clipFiles["/gds-goal.wav"]=wavFile("",22050,22050);
    clipFiles["/gds-win.wav"]=wavFile("",22050,11025);
    const unsigned saves=soundCommits;
    gd::Sports upgraded;
    upgraded.setup();
    tick(upgraded);
    JsonObject up=status(upgraded)["sound"];
    assert(up["ready"]==true && up["bclk"]==12 && soundCommits==saves+1);
    assert(up["picks"][int(gd::Goal)]==101 && up["picks"][int(gd::Win)]==102 && up["picks"][int(gd::Loss)]==0);
    assert(up["library"].size()==3 && up["library"][1]["ms"]==1000 && up["library"][2]["ms"]==500);
    assert(!clipFiles.count("/gds-goal.wav") && clipFiles.count("/gdc-2.wav"));
    // The next restart finds nothing left to move.
    gd::Sports later;
    later.setup();
    tick(later);
    assert(soundCommits==saves+1 && status(later)["sound"]["picks"][int(gd::Goal)]==101);
    clipFiles.clear();
  }
}
// DAL is followed and at home, WSH is away. WSH's goal is an opponent goal, then the celebrated
// team's goal, then one of two teams' goals. The score goes 0-0, then the away side scores.
static void cheering() {
  auto away=[](int n){string s=game("1551");const auto at=s.find("\"score\":0");return s.replace(at,9,"\"score\":"+std::to_string(n));};
  const char* goalFx="\"fx\":28";
  for(int cheer=0;cheer<4;++cheer) {
    gd::Sports app;
    app.setup();
    send(app,"start","DAL");
    tick(app);
    reply(app,scores,schedule("1551"));
    setCheer(app,9); // out of range: ignored
    assert(status(app)["cheer"]==0);
    setCheer(app,cheer);
    assert(status(app)["cheer"]==cheer);
    tick(app,10000);
    reply(app,landing,away(0));
    tick(app,10000);
    reply(app,landing,away(1));
    tick(app,250);
    const string shown=status(app)["active"].as<string>();
    // Home is DAL here, so "home" and "my team" agree. looks[2] is the celebrated goal.
    assert(shown==(cheer<2?"against":"goal"));
    assert(status(app)["theirs"].as<bool>()==(cheer==3));
    assert((current.find(goalFx)!=string::npos)==(cheer>=2));
    const uint32_t goal=status(app)["looks"][2][1].as<uint32_t>()|status(app)["looks"][2][3].as<uint32_t>();
    const bool red=current.find("[200,16,46")!=string::npos, green=current.find("[0,104,71")!=string::npos;
    assert(red && (cheer<2 || !green));
    assert(goal);
    // DAL's answer: celebrated for my team, home and both. An opponent goal when WSH is chosen.
    tick(app,10000);
    string both=away(1);
    const auto at=both.rfind("\"score\":0");
    both.replace(at,9,"\"score\":1");
    reply(app,landing,both);
    tick(app,250);
    assert(status(app)["active"].as<string>()==(cheer==2?"against":"goal"));
    assert(status(app)["theirs"]==false && current.find("[0,104,71")!=string::npos);
    send(app,"stop");
    tick(app);
    tick(app,2000);
  }
}
int main() {
  snapshotFields();
  branding();
  settings();
  previews();
  glowdeck.setup(); // New instance loads saved NVS configuration.
  manual(glowdeck);
  staleTicket(glowdeck);
  monitoring(glowdeck);
  refreshAndDelay(glowdeck);
  retryBusyJson(glowdeck);
  nodeSettings();
  nativeEffects();
  failures();
  isolatedFailures();
  phaseTwo();
  espnFlow();
  phoneAlerts();
  testWhileArmed();
  sounds();
  cheering();
  std::cout<<"GlowDeck controller tests passed ("<<urls.size()<<" requests, "
           <<writes<<" light writes)\n";
}
