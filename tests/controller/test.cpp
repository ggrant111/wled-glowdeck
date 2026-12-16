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
                 const char* event="power",int delay=0) {
  DynamicJsonDocument request(2048);
  JsonObject root=request.to<JsonObject>();
  JsonObject obj=root.createNestedObject("glowdeck");
  obj["cmd"]=cmd;
  if(strcmp(cmd,"stop") && strcmp(cmd,"refresh")) {
    obj["team"]=team;
    obj["limit"]=limit;
    obj["delay"]=delay;
    obj["event"]=event;
    auto ids=obj.createNestedArray("presets");
    for(int i=0;i<gd::None;++i)ids.add(i==gd::Win ? 1 : 0);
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
static void reply(gd::Sports& app,const string& url,const string& body,int code=200) {
  assert(workerTask);
  response={body,0,code};
  const size_t before=urls.size();
  workerTask();
  workerTask=nullptr;
  assert(urls.size()==before+1 && urls.back()==url);
  tick(app);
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
  assert(!workerTask && !writes);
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
int main() {
  settings();
  glowdeck.setup(); // New instance loads saved NVS configuration.
  manual(glowdeck);
  staleTicket(glowdeck);
  monitoring(glowdeck);
  refreshAndDelay(glowdeck);
  retryBusyJson(glowdeck);
  std::cout<<"GlowDeck controller tests passed ("<<urls.size()<<" requests, "
           <<writes<<" light writes)\n";
}
