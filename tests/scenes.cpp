#include "../src/SceneFX.h"
#include <assert.h>
#include <stdio.h>
#include <initializer_list>
using namespace gd::scenes;
static Custom fixture(){
  Custom c={};strcpy(c.name,"Roofline Test");c.base=0x07030509;
  c.scene=preset(Ribbon,{80,80,50,22,13,false,false,false});
  c.scene.background=255;c.scene.count=4;
  c.scene.layers[2].source=Source::Main;
  c.scene.layers[3]={Pattern::Wave,Direction::Inward,Blend::Lighten,Source::Gradient,64,63,65535,255,255,0,255,120,255,255,255,255};
  for(unsigned i=0;i<4;i++){c.from[i]=0x48300011u+i*0x01234567u;c.to[i]=0x10ffb400u+i*0x01001011u;}
  return c;
}
int main(){
  Custom c=fixture(),result={};assert(valid(c));
  uint8_t data[PayloadBytes],encoded[PayloadBytes],file[FileBytes];
  encode(c,data);assert(decode(data,result));encode(result,encoded);assert(!memcmp(data,encoded,sizeof(data)));
  uint32_t revision=0;pack(c,0xffffffff,file);assert(unpack(file,result,revision)&&revision==0xffffffff);
  assert(newer(0,0xffffffff)&&!newer(0xffffffff,0)&&!newer(25,25));
  for(unsigned i=0;i<FileBytes;i++){file[i]^=1;assert(!unpack(file,result,revision));file[i]^=1;}
  uint8_t bad[PayloadBytes];memcpy(bad,data,sizeof(data));bad[28]=5;assert(!decode(bad,result));
  memcpy(bad,data,sizeof(data));bad[29+4]=0;assert(!decode(bad,result));
  memcpy(bad,data,sizeof(data));bad[29+3]=2;assert(!decode(bad,result));
  memcpy(bad,data,sizeof(data));bad[29+10]=255;bad[29+11]=0;assert(!decode(bad,result));
  memcpy(bad,data,sizeof(data));bad[0]='"';assert(!decode(bad,result));
  Custom empty={};encode(empty,bad);assert(decode(bad,result)&&!result.scene.count);bad[100]=1;assert(!decode(bad,result));
  uint32_t hash=2166136261u;const uint32_t times[]={0,400,1000,999999,0xffffffff};
  for(auto ms:times){Frame f={};assert(prepare(c.scene,ms,f));for(unsigned i=0;i<31;i++){
    uint32_t x=pixel(c,f,i,31);for(unsigned sh: {16u,8u,0u,24u})hash=(hash^uint8_t(x>>sh))*16777619u;
  }}
  assert(crc(data,PayloadBytes)==0xaf40f33fu && hash==0xb5dd877eu);
  printf("scene bytes CRC %08x, RGBW sample parity %08x\n",unsigned(crc(data,PayloadBytes)),unsigned(hash));
  // Legacy records remain byte-identical. V2 records extend the canonical
  // payload, support dual-copy revisions and reject bad lengths/padding.
  uint8_t record[TimelineFileBytes],v1[FileBytes],payload[TimelinePayloadBytes];
  pack(c,27,v1);assert(packRecord(c,27,record)==FileBytes&&!memcmp(v1,record,FileBytes));
  assert(unpackRecord(record,FileBytes,result,revision)&&revision==27&&!result.timeline.duration);
  c.timeline.duration=100;c.timeline.mode=Playback::Loop;c.timeline.count=5;
  c.timeline.keys[0]={0xff007700,0x114499ff,20,5120,0,2,1,125,66,20};
  c.timeline.keys[1]={0x220000ff,0x55ffaa00,20,0,1,3,2,255,0,0};
  c.timeline.keys[2]={0x10991122,0x000033ff,50,0,0,4,3,0,0,0};
  c.timeline.keys[3]={0x330088ff,0x99004422,80,65535,3,5,0,220,255,255};
  c.timeline.keys[4]={0x7700ffff,0x01020304,100,1024,1,0,1,80,100,23};
  assert(validTimeline(c));
  assert(encodeRecord(c,payload)==TimelinePayloadBytes);
  assert(decodeRecord(payload,TimelinePayloadBytes,result));
  assert(encodeRecord(result,record)==TimelinePayloadBytes&&!memcmp(payload,record,TimelinePayloadBytes));
  assert(packRecord(c,0xffffffffu,record)==TimelineFileBytes);
  assert(unpackRecord(record,TimelineFileBytes,result,revision)&&revision==0xffffffffu);
  for(unsigned i=0;i<TimelineFileBytes;i++){record[i]^=1;assert(!unpackRecord(record,TimelineFileBytes,result,revision));record[i]^=1;}
  assert(!unpackRecord(record,TimelineFileBytes-1,result,revision));
  assert(!decodeRecord(payload,TimelinePayloadBytes-1,result));
  uint8_t wrong[TimelinePayloadBytes];memcpy(wrong,payload,sizeof(wrong));wrong[132]=9;
  assert(!decodeRecord(wrong,sizeof(wrong),result));
  memcpy(wrong,payload,sizeof(wrong));wrong[133+2]=4;assert(!decodeRecord(wrong,sizeof(wrong),result));
  memcpy(wrong,payload,sizeof(wrong));wrong[133+3]=6;assert(!decodeRecord(wrong,sizeof(wrong),result));
  memcpy(wrong,payload,sizeof(wrong));wrong[133+18+2]=0;assert(!decodeRecord(wrong,sizeof(wrong),result));
  memcpy(wrong,payload,sizeof(wrong));wrong[sizeof(wrong)-1]=1;assert(!decodeRecord(wrong,sizeof(wrong),result));
  auto badTimeline=c;badTimeline.timeline.duration=9;assert(!validTimeline(badTimeline));
  badTimeline=c;badTimeline.timeline.keys[0].tick=0;assert(!validTimeline(badTimeline));
  badTimeline=c;badTimeline.timeline.keys[4].tick=101;assert(!validTimeline(badTimeline));
  badTimeline=c;badTimeline.timeline.count=8;assert(!validTimeline(badTimeline));
  badTimeline=c;badTimeline.timeline.mode=Playback::Count;assert(!validTimeline(badTimeline));
  auto single=fixture();single.scene.count=1;auto& l=single.scene.layers[0];l.pattern=Pattern::Solid;
  l.motionRate=0;l.colorRate=0;l.pulseRate=0;l.opacity=50;l.phase=0;l.colorPhase=0;
  single.from[0]=0;single.timeline.duration=20;single.timeline.mode=Playback::Once;single.timeline.count=1;
  single.timeline.keys[0]={0xffaa5500,0,20,2560,0,1,1,250,100,0};
  auto mid=single;Frame f={};assert(prepareTimeline(mid,1000,f));
  assert(mid.from[0]==0x7f552a00u&&f.layers[0].layer.opacity==150&&f.layers[0].layer.motionRate==1280);
  assert(f.layers[0].shift==640%f.layers[0].period&&f.layers[0].hue==25);
  assert(f.layers[0].layer.pattern==Pattern::Solid&&f.layers[0].layer.direction==l.direction);
  mid=single;assert(prepareTimeline(mid,2000,f)&&mid.from[0]==0xffaa5500u&&f.layers[0].layer.pattern==Pattern::Bands&&f.layers[0].layer.direction==Direction::Reverse);
  auto once=single;Frame held={};assert(prepareTimeline(once,9000,held)&&pixel(once,held,0,31)==pixel(mid,f,0,31));
  assert(timelineTime(c.timeline,10000)==0);c.timeline.mode=Playback::PingPong;
  assert(timelineTime(c.timeline,12000)==8000&&timelineTime(c.timeline,20000)==0);
  // Long logical rooflines: timeline evaluation is once per layer, not per LED.
  uint32_t timelineHash=2166136261u;
  const uint32_t timelineTimes[]={0,1,999,1000,1001,1999,2000,2001,4999,5000,8000,9999,10000,10001,19999,20000,0xffffffffu};
  for(unsigned mode=0;mode<3;mode++)for(auto ms:timelineTimes){
    auto snapshot=c;snapshot.timeline.mode=Playback(mode);Frame frame={};assert(prepareTimeline(snapshot,ms,frame));
    for(unsigned i=0;i<31;i++){uint32_t x=pixel(snapshot,frame,i,31);for(unsigned sh:{16u,8u,0u,24u})timelineHash=(timelineHash^uint8_t(x>>sh))*16777619u;}
    for(unsigned i=0;i<1556;i++)(void)pixel(snapshot,frame,i,1556);
  }
  assert(crc(payload,TimelinePayloadBytes)==0xeed4f0beu&&timelineHash==0x1d20248fu);
  printf("Timeline CRC %08x, RGBW parity %08x, scene struct %zu bytes\n",unsigned(crc(payload,TimelinePayloadBytes)),unsigned(timelineHash),sizeof(Custom));
  puts("Scene canonical codec, CRC corruption, revision wrap and RGBW compositor verified");
}
