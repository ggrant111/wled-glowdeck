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
  puts("Scene canonical codec, CRC corruption, revision wrap and RGBW compositor verified");
}
