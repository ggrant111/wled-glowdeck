// This is a single translation unit. Include the actual usermod, not a duplicate
// implementation, and drive its JSON callbacks and WLED loop from the host.
#include "../../src/GlowDeck.cpp"
#include <iostream>

using std::string;
static const string api="https://api-web.nhle.com/v1/";
static const string scores=api+"score/now";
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
  assert(!workerTask && !writes);
}
static void previews() {
  gd::Sports app;
  app.setup();
  const string day=api+"score/2026-12-17", week=api+"club-schedule/UTA/week/";
  const string empty=R"({"games":[]})";
  const string upcoming=R"({"games":[{"id":2026020558,"gameState":"FUT",)"
    R"("awayTeam":{"abbrev":"CAR"},"homeTeam":{"abbrev":"UTA"},"startTimeUTC":"2026-12-18T02:00:00Z"}]})";
  send(app,"refresh",nullptr); // Backward-compatible request without a team.
  tick(app);
  send(app,"refresh","UTA");
  tick(app);
  reply(app,scores,schedule("1451")); // The DAL response cannot overwrite UTA.
  assert(workerTask && status(app)["team"]=="UTA" && status(app)["state"]=="");
  replies(app,{{scores,"",307,{day}},{day,upcoming,200,{},true}});
  auto info=status(app);
  assert(info["http"]==200 && info["updating"]==false && info["state"]=="FUT");
  assert(info["away"]=="CAR" && info["home"]=="UTA" && info["startUTC"]=="2026-12-18T02:00:00Z");
  assert(info["armed"]==false && !writes);

  // A day off reuses the NHL date for the team's week. A nonempty
  // scoreboard for other teams is also a valid reason to check the week.
  send(app,"refresh","UTA");
  tick(app);
  replies(app,{{scores,"",307,{"/v1/score/2026-12-17"}},{day,schedule("1551")},{week+"2026-12-17",upcoming}});
  assert(status(app)["home"]=="UTA" && status(app)["feed"]=="NHL connected");
  send(app,"refresh","UTA");
  tick(app);
  replies(app,{{scores,empty},{week+"now","",307,{week+"2026-12-17"}},{week+"2026-12-17",empty}});
  info=status(app);
  assert(info["feed"]=="No game in the next 7 days" && info["state"]=="" && info["startUTC"]=="");

  for(const auto& location:std::vector<std::vector<string>>{
      {}, {day,day}, {"https://other.example/v1/score/2026-12-17"},
      {"http://api-web.nhle.com/v1/score/2026-12-17"}, {day+"?x=1"}, {week+"2026-12-17"},
      {"/v1/score/2026-xx-17"}, {"//other.example/v1/score/2026-12-17"}}) {
    send(app,"refresh","UTA");
    tick(app);
    replies(app,{{scores,"",307,location}});
    assert(status(app)["feed"]=="Unexpected NHL redirect" && status(app)["http"]==307);
  }
  send(app,"refresh","UTA");
  tick(app);
  replies(app,{{scores,"",307,{day}},{day,"",307,{day}}});
  assert(status(app)["feed"]=="Unexpected NHL redirect");
  send(app,"refresh","UTA");
  tick(app);
  reply(app,scores,"",503);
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
  assert(writes==prior+1 && current.find("\"fx\":6")!=string::npos);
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
      R"([{"ip":"192.168.1.21","leds":1441}])",
      R"([{"ip":"192.168.1.21","leds":1},{"ip":"192.168.1.21","leds":5}])",
      R"([{"ip":"192.168.1.21","leds":1},{"ip":"192.168.1.22","leds":1},{"ip":"192.168.1.23","leds":1},{"ip":"192.168.1.24","leds":1},{"ip":"192.168.1.25","leds":1}])"}) {
    send(app,"save","DAL",70,"power",0,invalid);
    tick(app);
    assert(!workerTask && commits==before && status(app)["team"]=="BOS");
    assert(status(app)["error"]=="Check node IPs, local subnet and LED counts");
  }
  assert(datagrams.empty());
}
static void mirror() {
  const char* nodes=R"([{"ip":"192.168.1.21","leds":120},{"ip":"192.168.1.22","leds":1440}])";
  gd::Sports setup;
  setup.setup();
  send(setup,"save","DAL",70,"power",0,nodes);
  tick(setup);
  reply(setup,scores,schedule("1451"));
  assert(datagrams.empty()); // Preview cannot stream, even for a live power play.
  gd::Sports app;
  app.setup();
  auto info=status(app);
  assert(info["nodes"].size()==2 && info["port"]==21324);
  assert(info["nodes"][0]["ip"]=="192.168.1.21" && info["nodes"][1]["leds"]==1440);
  assert(info["streaming"]==false);

  send(app,"test","DAL",70,"power",0,nodes);
  tick(app);
  for(int i=0;i<50;++i) {
    const auto count=datagrams.size();
    tick(app,10);
    assert(datagrams.size()<=count+1); // One data packet per pass through WLED.
  }
  assert(status(app)["streaming"]==true && datagrams.size()>=4);
  unsigned offsets=0;
  for(const auto& packet:datagrams) {
    const auto& b=packet.data;
    assert(packet.port==21324 && packet.ip[0]==192 && packet.ip[1]==168 && packet.ip[2]==1);
    assert(b.size()>=7 && b[0]==4 && b[1]==2 && b[4]==70 && b[6]==0);
    const unsigned start=(b[2]<<8)|b[3];
    if(packet.ip[3]==21) {
      assert(!start && b.size()==4+3*120);
      offsets|=8;
    } else {
      assert(packet.ip[3]==22 && !(start%480) && start<1440 && b.size()==4+3*480);
      offsets|=1u<<(start/480);
    }
  }
  assert(offsets==15);
  auto released=[&]{
    for(int i=0;i<30;++i)tick(app,10);
    unsigned recipients=0;
    for(const auto& p:datagrams) {
      assert(p.data==std::vector<uint8_t>({4,0}));
      recipients|=p.ip[3]==21 ? 1 : p.ip[3]==22 ? 2 : 0;
    }
    assert(recipients==3 && status(app)["streaming"]==false);
    datagrams.clear();
    tick(app,500);
    assert(datagrams.empty() && bri==33);
  };
  datagrams.clear();
  tick(app,4500); // End the original five-second test.
  released();

  send(app,"start","DAL",70,"power",3,nodes);
  tick(app);
  reply(app,scores,schedule("1451"));
  tick(app,2999);
  assert(datagrams.empty()); // Obey the same TV delay as the local controller.
  for(int i=0;i<50;++i)tick(app,10);
  assert(datagrams.size()>=4 && status(app)["active"]=="power");
  datagrams.clear();
  send(app,"stop");
  tick(app);
  released();

  // UDP trouble must leave local effects working. Check the smallest strip
  // and ensure the sender recovers without another Test or Start command.
  udpFailure=true;
  send(app,"test","DAL",70,"goal",0,R"([{"ip":"192.168.1.21","leds":1}])");
  tick(app);
  tick(app,250);
  assert(datagrams.empty() && status(app)["streaming"]==false && status(app)["active"]=="goal");
  assert(status(app)["nodeError"].as<string>().size()>0);
  udpFailure=false;
  tick(app,250);
  assert(datagrams.size()==1 && datagrams[0].data.size()==5 && datagrams[0].data[0]==2);
  assert(status(app)["streaming"]==true && status(app)["nodeError"]=="");
  send(app,"stop");
  tick(app);
  assert(datagrams.back().data==std::vector<uint8_t>({4,0}));
  datagrams.clear();
}
static void scopedTest(gd::Sports& app) {
  const unsigned before=writes, saves=commits;
  const char* one=R"([{"ip":"192.168.1.29","leds":481}])";
  for(const auto* bad:{"[]",R"([{"ip":"192.168.1.29","leds":4},{"ip":"192.168.1.30","leds":4}])"}) {
    send(app,"identify","DAL",20,"goal",0,bad);
    tick(app);
    assert(datagrams.empty() && status(app)["testing"]==false);
  }
  // Match the minimal command sent by the dashboard.
  DynamicJsonDocument cmd(768);
  assert(!deserializeJson(cmd,R"({"glowdeck":{"cmd":"identify","limit":100,"nodes":[{"ip":"192.168.1.29","leds":481}]}})"));
  auto request=cmd.as<JsonObject>();
  app.readFromJsonState(request);
  tick(app);
  tick(app,100);
  auto info=status(app);
  assert(info["testing"]==true && info["identifying"]=="192.168.1.29");
  assert(info["nodes"][0]["ip"]=="192.168.1.21" && info["temporary"]==false);
  assert(info["streaming"]==true && datagrams.size()==2 && writes==before);
  unsigned n=0;
  for(const auto& d:datagrams) {
    assert(d.ip[3]==29 && d.port==21324 && d.data[0]==4);
    assert(n==unsigned((d.data[2]<<8)|d.data[3]));
    assert(d.data.size()>7);
    for(size_t i=4;i<d.data.size();i+=3,n++)
      assert(!d.data[i] && d.data[i+1]==48 && d.data[i+2]==48);
  }
  assert(n==481);
  tick(app,4900);
  assert(datagrams.size()==3 && datagrams.back().ip[3]==29);
  assert(datagrams.back().data==std::vector<uint8_t>({4,0}));
  assert(status(app)["identifying"]=="" && status(app)["testing"]==false);
  datagrams.clear();
  send(app,"identify","DAL",15,"goal",0,one);
  tick(app);
  assert(datagrams[0].data[5]==15);
  send(app,"stop");
  tick(app);
  assert(datagrams.size()==2 && datagrams.back().ip[3]==29 && datagrams.back().data.size()==2);
  assert(writes==before && commits==saves && !workerTask);
  datagrams.clear();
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
  assert(commits==before+1 && datagrams.empty());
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
  assert(datagrams.empty() && bri==60 && strip.pixels[0]==0xC8102E && strip.pixels[59]==0x006847);
  tick(app,9750);
  strip.framePending=true;
  reply(app,landing,game("1551",1));
  assert(datagrams.empty());
  strip.framePending=false;
  for(unsigned n=0;n<4;n++)tick(app,100);
  assert(status(app)["streaming"]==true && status(app)["active"]=="goal");
  tick(app,9600);
  reply(app,landing,game("1551",1));
  datagrams.clear();
  tick(app,2000);
  assert(status(app)["streaming"]==false && status(app)["active"]=="matchup");
  assert(datagrams.size()==2 && datagrams[0].data.size()==2 && datagrams[1].data.size()==2);
  datagrams.clear();
  send(app,"stop");
  tick(app);
  assert(status(app)["armed"]==false && bri==33 && currentPreset==13);
  assert(datagrams.empty() && !workerTask && commits==before+1);
}

int main() {
  settings();
  previews();
  glowdeck.setup(); // New instance loads saved NVS configuration.
  manual(glowdeck);
  staleTicket(glowdeck);
  monitoring(glowdeck);
  refreshAndDelay(glowdeck);
  retryBusyJson(glowdeck);
  nodeSettings();
  mirror();
  phaseTwo();
  std::cout<<"GlowDeck controller tests passed ("<<urls.size()<<" requests, "
           <<writes<<" light writes)\n";
}
