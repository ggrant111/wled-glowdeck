#pragma once
// WLED/ESP32 runtime: one bounded command, two CRC-protected copies of each
// slot. Only the WLED loop writes flash; the previous valid copy is retained.
#include "SceneFX.h"
namespace gd { namespace scenes {
struct Entry {Custom custom;uint32_t revision;int8_t copy;};
struct Command {Custom custom;uint32_t id,expected;uint8_t slot;bool restart;};
enum Result : uint8_t {Idle,Pending,Saved,Invalid,Locked,Busy,StorageError,Conflict};
// Slot 8 is volatile: ordinary playback, not a saved scene.
constexpr uint8_t LiveSlot=SlotCount;
static Entry bank[SlotCount+1]={};
static portMUX_TYPE mux=portMUX_INITIALIZER_UNLOCKED;
static QueueHandle_t commands=nullptr;
static uint32_t lastId=0;
static Result lastResult=Idle;
static const char* resultName(Result r){
  switch(r){case Pending:return "pending";case Saved:return "saved";case Invalid:return "invalid";
    case Locked:return "locked";case Busy:return "busy";case StorageError:return "storage";case Conflict:return "conflict";default:return "idle";}
}
static void status(uint32_t id,Result r){
  portENTER_CRITICAL(&mux);lastId=id;lastResult=r;portEXIT_CRITICAL(&mux);
}
bool snapshot(uint8_t slot,Custom& out,uint32_t* revision){
  if(slot>LiveSlot)return false;
  portENTER_CRITICAL(&mux);out=bank[slot].custom;if(revision)*revision=bank[slot].revision;portEXIT_CRITICAL(&mux);return out.scene.count!=0;
}
static void filename(char* p,uint8_t slot,int copy){snprintf(p,20,"/gd-sc%u-%d.bin",unsigned(slot),copy);}
static bool readCopy(uint8_t slot,int copy,Entry& e){
  char path[20];filename(path,slot,copy);
  File file=WLED_FS.open(path,"r");if(!file)return false;
  uint8_t data[TimelineFileBytes];const unsigned len=file.size();
  const bool read=(len==FileBytes||len==TimelineFileBytes)&&file.read(data,len)==len;file.close();
  if(!read||!unpackRecord(data,len,e.custom,e.revision))return false;
  e.copy=copy;return true;
}
static bool persist(const Command& cmd){
  Entry current=bank[cmd.slot];const int next=current.copy==0?1:0;
  char path[20];filename(path,cmd.slot,next);
  const uint32_t revision=current.revision+1;
  uint8_t data[TimelineFileBytes];const unsigned len=packRecord(cmd.custom,revision,data);
  File file=WLED_FS.open(path,"w");if(!file)return false;
  const bool wrote=file.write(data,len)==len;file.close();
  Entry verified={};
  if(!wrote||!readCopy(cmd.slot,next,verified)||verified.revision!=revision)return false;
  uint8_t verify[TimelineFileBytes];
  if(packRecord(verified.custom,verified.revision,verify)!=len||memcmp(data,verify,len))return false;
  portENTER_CRITICAL(&mux);bank[cmd.slot]=verified;portEXIT_CRITICAL(&mux);return true;
}
static int nibble(char c){return c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:c>='A'&&c<='F'?c-'A'+10:-1;}
static bool parseHex(const char* hex,Custom& out){
  uint8_t data[TimelinePayloadBytes];const unsigned length=strlen(hex);
  if(length!=PayloadBytes*2&&length!=TimelinePayloadBytes*2)return false;
  const unsigned len=length/2;
  for(unsigned i=0;i<len;i++){
    const int a=nibble(hex[i*2]),b=nibble(hex[i*2+1]);
    if(a<0||b<0)return false;
    data[i]=uint8_t(a*16+b);
  }
  return decodeRecord(data,len,out);
}
static void hexOf(const Custom& c,char* hex){
  static const char chars[]="0123456789abcdef";
  uint8_t data[TimelinePayloadBytes];const unsigned len=encodeRecord(c,data);
  for(unsigned i=0;i<len;i++){hex[i*2]=chars[data[i]>>4];hex[i*2+1]=chars[data[i]&15];}
  hex[len*2]=0;
}
// A preset that holds its own scene: {"gdScene":{"data":"..."}}, no id, no slot. It goes
// to the live entry in RAM at once, before the next frame. The same scene again keeps its
// place in the timeline.
static void readPreset(JsonObject obj){
  Custom next={};
  if(!parseHex(obj["data"]|"",next)||!next.scene.count)return;
  uint8_t a[TimelinePayloadBytes],b[TimelinePayloadBytes];
  const unsigned n=encodeRecord(next,a),m=encodeRecord(bank[LiveSlot].custom,b);
  if(n==m&&!memcmp(a,b,n))return;
  portENTER_CRITICAL(&mux);bank[LiveSlot].custom=next;++bank[LiveSlot].revision;portEXIT_CRITICAL(&mux);
}
// Called while WLED writes a preset. Puts the scene that its segments play into the preset
// itself, so that no saved slot is needed. Segments that play several saved scenes keep
// their slots, because only one scene can travel with a preset.
void addToPreset(JsonObject root){
  int from=-1;bool several=false;
  JsonArray segs=root["seg"].as<JsonArray>();
  for(JsonObject s:segs){
    if((s["fx"]|-1)!=EffectId||(s["stop"]|1)==0)continue;
    const int slot=s["c3"]|0;
    if(slot==LiveSlot)from=LiveSlot;
    else if(from<0)from=slot;
    else if(from!=slot&&from!=LiveSlot)several=true;
  }
  if(from<0||(several&&from!=LiveSlot))return;
  Custom c={};if(!snapshot(uint8_t(from),c,nullptr))return;
  char hex[TimelinePayloadBytes*2+1];hexOf(c,hex);
  root.createNestedObject("gdScene")["data"]=hex;           // char*, so the document copies it
  for(JsonObject s:segs)if((s["fx"]|-1)==EffectId&&(s["c3"]|0)==from)s["c3"]=LiveSlot;
}
static void readCommand(JsonObject& root){
  JsonObject obj=root["gdScene"].as<JsonObject>();if(obj.isNull())return;
  if(obj["id"].isNull()){readPreset(obj);return;}
  if(!obj["id"].is<uint32_t>())return;
  const uint32_t id=obj["id"];if(!id)return;
  if(!commands||!obj["expected"].is<uint32_t>()||!obj["slot"].is<uint8_t>()||obj["slot"].as<uint8_t>()>LiveSlot){status(id,Invalid);return;}
  // Keep persistent writes PIN protected; live changes are ordinary effect control.
  if(obj["slot"].as<uint8_t>()!=LiveSlot&&!correctPIN){status(id,Locked);return;}
  Command cmd={};cmd.id=id;cmd.slot=obj["slot"];cmd.expected=obj["expected"];cmd.restart=obj["restart"]|true;
  if(!parseHex(obj["data"]|"",cmd.custom)){status(id,Invalid);return;}
  // Publish Pending before the main loop can finish processing.
  status(id,Pending);
  if(xQueueSend(commands,&cmd,0)!=pdTRUE)status(id,Busy);
}
static void setup(){
  commands=xQueueCreate(1,sizeof(Command));
  for(uint8_t s=0;s<SlotCount;s++){
    Entry a={},b={};const bool va=readCopy(s,0,a),vb=readCopy(s,1,b);
    if(va||vb)bank[s]=vb&&(!va||newer(b.revision,a.revision))?b:a;
    else bank[s].copy=-1;
  }
  server.on("/gd-scenes",HTTP_GET,[](AsyncWebServerRequest* req){
    auto* res=req->beginResponseStream("application/json");
    res->addHeader("Cache-Control","no-store");
    uint32_t id;Result r;
    portENTER_CRITICAL(&mux);id=lastId;r=lastResult;portEXIT_CRITICAL(&mux);
    res->printf("{\"version\":2,\"timelineMax\":8,\"id\":%lu,\"result\":\"%s\",\"slots\":[",(unsigned long)id,resultName(r));
    for(uint8_t s=0;s<=LiveSlot;s++){
      Custom c={};snapshot(s,c,nullptr);char hex[TimelinePayloadBytes*2+1];hexOf(c,hex);
      if(s==LiveSlot)res->print("],\"liveSlot\":8,\"presetScenes\":true,\"live\":");
      else if(s)res->print(",");
      res->printf("\"%s\"",hex);
    }
    res->print("}");req->send(res);
  });
}
static void loop(){
  Command cmd;
  if(commands&&xQueueReceive(commands,&cmd,0)==pdTRUE){
    uint8_t current[TimelinePayloadBytes];const unsigned len=encodeRecord(bank[cmd.slot].custom,current);
    if(crc(current,len)!=cmd.expected){status(cmd.id,Conflict);return;}
    if(cmd.slot==LiveSlot){
      portENTER_CRITICAL(&mux);
      Entry& live=bank[LiveSlot];
      if(cmd.restart||!live.custom.scene.count||live.custom.timeline.duration!=cmd.custom.timeline.duration||
         live.custom.timeline.mode!=cmd.custom.timeline.mode)++live.revision;
      live.custom=cmd.custom;portEXIT_CRITICAL(&mux);
      status(cmd.id,Saved); // RAM only; never opens a scene file.
    }else status(cmd.id,persist(cmd)?Saved:StorageError);
  }
}
} }
