#pragma once
// Portable, versioned custom scene codec and renderer. No native layout on disk.
#include "LayeredFX.h"
#include <string.h>
namespace gd { namespace scenes {
using namespace layered;
constexpr uint8_t EffectId=232, SlotCount=8, NameSize=24;
constexpr unsigned LayerBytes=25, PayloadBytes=NameSize+5+MaxLayers*LayerBytes, FileBytes=12+PayloadBytes;
struct Custom {
  char name[NameSize];
  uint32_t base;
  Scene scene;
  uint32_t from[MaxLayers], to[MaxLayers];
};
inline bool validName(const char* s) {
  if(!s[0] || s[NameSize-1])return false;
  bool nonspace=false;
  for(unsigned i=0;i<NameSize && s[i];i++){
    const char c=s[i];nonspace|=c!=' ';
    if(!(c==' '||c=='-'||c=='_'||(c>='0'&&c<='9')||(c>='A'&&c<='Z')||(c>='a'&&c<='z')))return false;
  }
  return nonspace;
}
inline bool valid(const Custom& c) {
  if(!c.scene.count)return !c.name[0];
  if(!validName(c.name)||!layered::valid(c.scene))return false;
  for(unsigned i=0;i<c.scene.count;i++)
    if(c.scene.layers[i].source!=Source::Main && c.scene.layers[i].source!=Source::Gradient)return false;
  return true;
}
inline void put32(uint8_t* p,uint32_t x){for(unsigned i=0;i<4;i++)p[i]=uint8_t(x>>(i*8));}
inline uint32_t get32(const uint8_t* p){return uint32_t(p[0])|uint32_t(p[1])<<8|uint32_t(p[2])<<16|uint32_t(p[3])<<24;}
inline void encode(const Custom& c,uint8_t* p) {
  memset(p,0,PayloadBytes);
  if(!c.scene.count)return;
  memcpy(p,c.name,strlen(c.name));put32(p+NameSize,c.base);p[NameSize+4]=c.scene.count;
  for(unsigned i=0;i<c.scene.count;i++){
    const Layer& l=c.scene.layers[i];uint8_t* b=p+NameSize+5+i*LayerBytes;
    b[0]=uint8_t(l.pattern); b[1]=uint8_t(l.direction); b[2]=uint8_t(l.blend); b[3]=uint8_t(l.source);
    b[4]=l.width;b[5]=l.gap;b[6]=uint8_t(l.motionRate);b[7]=uint8_t(l.motionRate>>8);
    b[8]=l.colorRate;b[9]=l.pulseRate;b[10]=l.pulseMin;b[11]=l.pulseMax;b[12]=l.opacity;
    b[13]=l.phase;b[14]=l.colorPhase;b[15]=l.pulsePhase;b[16]=l.density;
    put32(b+17,c.from[i]);put32(b+21,c.to[i]);
  }
}
inline bool decode(const uint8_t* p,Custom& out){
  Custom c={};memcpy(c.name,p,NameSize);c.base=get32(p+NameSize);c.scene.count=p[NameSize+4];c.scene.background=255;
  if(c.scene.count>MaxLayers)return false;
  for(unsigned i=0;i<c.scene.count;i++){
    const uint8_t* b=p+NameSize+5+i*LayerBytes;
    c.scene.layers[i]={Pattern(b[0]),Direction(b[1]),Blend(b[2]),Source(b[3]),b[4],b[5],
      uint16_t(unsigned(b[6])|unsigned(b[7])<<8),b[8],b[9],b[10],b[11],b[12],b[13],b[14],b[15],b[16]};
    c.from[i]=get32(b+17);c.to[i]=get32(b+21);
  }
  if(!valid(c))return false;
  uint8_t canonical[PayloadBytes];encode(c,canonical);
  if(memcmp(p,canonical,PayloadBytes))return false;
  out=c;return true;
}
inline uint32_t crc(const uint8_t* p,unsigned n){
  uint32_t x=~uint32_t(0);
  for(unsigned i=0;i<n;i++){x^=p[i];for(unsigned j=0;j<8;j++)x=(x>>1)^(0xedb88320u&uint32_t(0-(x&1u)));}
  return ~x;
}
inline void pack(const Custom& c,uint32_t rev,uint8_t* p){
  memcpy(p,"GDS1",4);put32(p+4,rev);encode(c,p+8);put32(p+8+PayloadBytes,crc(p,8+PayloadBytes));
}
inline bool unpack(const uint8_t* p,Custom& c,uint32_t& rev){
  if(memcmp(p,"GDS1",4)||get32(p+8+PayloadBytes)!=crc(p,8+PayloadBytes)||!decode(p+8,c))return false;
  rev=get32(p+4);return true;
}
inline bool newer(uint32_t a,uint32_t b){return a!=b && uint32_t(a-b)<0x80000000u;}
inline uint32_t pixel(const Custom& c,const Frame& f,uint16_t i,uint16_t n) {
  if(!n||i>=n||!f.count||f.count>MaxLayers)return 0;
  uint32_t out=c.base;
  for(unsigned k=0;k<f.count;k++){
    const auto& layer=f.layers[k];const Sample s=sample(layer,i,n);
    if(s.alpha)out=blend(out,layer.layer.source==Source::Gradient?mix(c.from[k],c.to[k],s.color):c.from[k],s.alpha,layer.layer.blend);
  }
  return out;
}
static_assert(PayloadBytes==129 && FileBytes==141,"Custom scene file format v1");
} }
