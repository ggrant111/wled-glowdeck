#pragma once
// WLED/ESP32 runtime: one bounded command, two CRC-protected copies of each
// slot. Only the WLED loop writes flash; the previous valid copy is retained.
#include "SceneFX.h"
namespace gd { namespace scenes {
struct Entry {Custom custom;uint32_t revision;int8_t copy;};
struct Command {Custom custom;uint32_t id,expected;uint8_t slot;};
enum Result : uint8_t {Idle,Pending,Saved,Invalid,Locked,Busy,StorageError,Conflict};
static Entry bank[SlotCount]={};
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
bool snapshot(uint8_t slot,Custom& out){
  if(slot>=SlotCount)return false;
  portENTER_CRITICAL(&mux);out=bank[slot].custom;portEXIT_CRITICAL(&mux);return out.scene.count!=0;
}
static void filename(char* p,uint8_t slot,int copy){snprintf(p,20,"/gd-sc%u-%d.bin",unsigned(slot),copy);}
static bool readCopy(uint8_t slot,int copy,Entry& e){
  char path[20];filename(path,slot,copy);
  File file=WLED_FS.open(path,"r");if(!file)return false;
  uint8_t data[FileBytes];const bool read=file.size()==FileBytes&&file.read(data,sizeof(data))==sizeof(data);file.close();
  if(!read||!unpack(data,e.custom,e.revision))return false;
  e.copy=copy;return true;
}
static bool persist(const Command& cmd){
  Entry current=bank[cmd.slot];const int next=current.copy==0?1:0;
  char path[20];filename(path,cmd.slot,next);
  const uint32_t revision=current.revision+1;
  uint8_t data[FileBytes];pack(cmd.custom,revision,data);
  File file=WLED_FS.open(path,"w");if(!file)return false;
  const bool wrote=file.write(data,sizeof(data))==sizeof(data);file.close();
  Entry verified={};
  if(!wrote||!readCopy(cmd.slot,next,verified)||verified.revision!=revision)return false;
  uint8_t verify[FileBytes];pack(verified.custom,verified.revision,verify);
  if(memcmp(data,verify,FileBytes))return false;
  portENTER_CRITICAL(&mux);bank[cmd.slot]=verified;portEXIT_CRITICAL(&mux);return true;
}
static int nibble(char c){return c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:c>='A'&&c<='F'?c-'A'+10:-1;}
static void readCommand(JsonObject& root){
  JsonObject obj=root["gdScene"].as<JsonObject>();if(obj.isNull()||!obj["id"].is<uint32_t>())return;
  const uint32_t id=obj["id"];if(!id)return;
  if(!correctPIN){status(id,Locked);return;}
  if(!commands||!obj["expected"].is<uint32_t>()||!obj["slot"].is<uint8_t>()||obj["slot"].as<uint8_t>()>=SlotCount){status(id,Invalid);return;}
  Command cmd={};cmd.id=id;cmd.slot=obj["slot"];cmd.expected=obj["expected"];
  const char* hex=obj["data"]|"";
  uint8_t data[PayloadBytes];
  if(strlen(hex)!=sizeof(data)*2){status(id,Invalid);return;}
  for(unsigned i=0;i<sizeof(data);i++){
    const int a=nibble(hex[i*2]),b=nibble(hex[i*2+1]);
    if(a<0||b<0){status(id,Invalid);return;}
    data[i]=uint8_t(a*16+b);
  }
  if(!decode(data,cmd.custom)){status(id,Invalid);return;}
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
    res->printf("{\"version\":1,\"id\":%lu,\"result\":\"%s\",\"slots\":[",(unsigned long)id,resultName(r));
    const char chars[]="0123456789abcdef";
    for(uint8_t s=0;s<SlotCount;s++){
      Custom c={};snapshot(s,c);uint8_t data[PayloadBytes];encode(c,data);
      char hex[PayloadBytes*2+1];for(unsigned i=0;i<PayloadBytes;i++){hex[i*2]=chars[data[i]>>4];hex[i*2+1]=chars[data[i]&15];}hex[PayloadBytes*2]=0;
      res->printf("%s\"%s\"",s?",":"",hex);
    }
    res->print("]}");req->send(res);
  });
}
static void loop(){
  Command cmd;
  if(commands&&xQueueReceive(commands,&cmd,0)==pdTRUE){
    uint8_t current[PayloadBytes];encode(bank[cmd.slot].custom,current);
    status(cmd.id,crc(current,PayloadBytes)!=cmd.expected?Conflict:persist(cmd)?Saved:StorageError);
  }
}
} }
