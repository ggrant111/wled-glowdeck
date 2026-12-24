#pragma once
// Portable, versioned custom scene codec and renderer. No native layout on disk.
#include "LayeredFX.h"
#include <string.h>
namespace gd { namespace scenes {
using namespace layered;
constexpr uint8_t EffectId=232, SlotCount=8, NameSize=24;
constexpr unsigned LayerBytes=25, PayloadBytes=NameSize+5+MaxLayers*LayerBytes, FileBytes=12+PayloadBytes;
// A timeline is optional. All boards use the same bounded record format.
constexpr uint8_t MaxKeys=8;
constexpr uint16_t MinDuration=10, MaxDuration=1200; // 100ms units
enum class Playback : uint8_t { Loop, PingPong, Once, Count };
struct Key {
  uint32_t from,to;  // packed RGBW endpoints
  uint16_t tick,motion;
  uint8_t layer,pattern,direction,opacity,color,pulse;
};
struct Timeline {
  uint16_t duration;  // zero: legacy scene, no timeline
  Playback mode;
  uint8_t count;
  Key keys[MaxKeys];
};
constexpr unsigned KeyBytes=18, TimelinePayloadBytes=PayloadBytes+4+MaxKeys*KeyBytes,
                   TimelineFileBytes=12+TimelinePayloadBytes;
struct Custom {
  char name[NameSize];
  uint32_t base;
  Scene scene;
  uint32_t from[MaxLayers], to[MaxLayers];
  Timeline timeline;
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
// Timeline keys are sorted by (tick, layer), unique per layer per tick.
inline bool validTimeline(const Custom& c){
  const Timeline& t=c.timeline;
  if(!t.duration)return !t.count&&t.mode==Playback::Loop;
  if(!c.scene.count||t.duration<MinDuration||t.duration>MaxDuration||t.mode>=Playback::Count||t.count>MaxKeys)return false;
  for(unsigned i=0;i<t.count;i++){
    const Key& k=t.keys[i];
    if(!k.tick||k.tick>t.duration||k.layer>=c.scene.count||k.pattern>=uint8_t(Pattern::Count)||k.direction>=uint8_t(Direction::Count))return false;
    if(i){const Key& prev=t.keys[i-1];if(k.tick<prev.tick||(k.tick==prev.tick&&k.layer<=prev.layer))return false;}
  }
  return true;
}
inline void put16(uint8_t* p,uint16_t x){p[0]=uint8_t(x);p[1]=uint8_t(x>>8);}
inline uint16_t get16(const uint8_t* p){return uint16_t(unsigned(p[0])|unsigned(p[1])<<8);}
inline unsigned encodeRecord(const Custom& c,uint8_t* p){
  encode(c,p);
  if(!c.timeline.duration)return PayloadBytes;
  const Timeline& t=c.timeline;
  memset(p+PayloadBytes,0,TimelinePayloadBytes-PayloadBytes);
  uint8_t* q=p+PayloadBytes;
  put16(q,t.duration);q[2]=uint8_t(t.mode);q[3]=t.count;
  for(unsigned i=0;i<t.count;i++){
    const Key& k=t.keys[i];uint8_t* b=q+4+i*KeyBytes;
    put16(b,k.tick);b[2]=k.layer;b[3]=k.pattern;b[4]=k.direction;b[5]=k.opacity;put16(b+6,k.motion);
    b[8]=k.color;b[9]=k.pulse;put32(b+10,k.from);put32(b+14,k.to);
  }
  return TimelinePayloadBytes;
}
inline bool decodeRecord(const uint8_t* p,unsigned len,Custom& out){
  if(len!=PayloadBytes&&len!=TimelinePayloadBytes)return false;
  Custom c={};if(!decode(p,c))return false;
  if(len==TimelinePayloadBytes){
    const uint8_t* q=p+PayloadBytes;Timeline& t=c.timeline;
    t.duration=get16(q);t.mode=Playback(q[2]);t.count=q[3];
    if(!t.duration||t.count>MaxKeys)return false;
    for(unsigned i=0;i<t.count;i++){
      const uint8_t* b=q+4+i*KeyBytes;
      t.keys[i]={get32(b+10),get32(b+14),get16(b),get16(b+6),b[2],b[3],b[4],b[5],b[8],b[9]};
    }
    if(!validTimeline(c))return false;
    // Padding and unused records must be zero (same canonical CRC on both sides).
    for(unsigned i=4+t.count*KeyBytes;i<TimelinePayloadBytes-PayloadBytes;i++)if(q[i])return false;
  }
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
// V1 files are retained byte-for-byte for scenes without timelines.
inline unsigned packRecord(const Custom& c,uint32_t rev,uint8_t* p){
  const unsigned len=encodeRecord(c,p+8);
  memcpy(p,len==PayloadBytes?"GDS1":"GDS2",4);put32(p+4,rev);put32(p+8+len,crc(p,8+len));
  return 12+len;
}
inline bool unpackRecord(const uint8_t* p,unsigned len,Custom& c,uint32_t& rev){
  if(len!=FileBytes&&len!=TimelineFileBytes)return false;
  if(memcmp(p,len==FileBytes?"GDS1":"GDS2",4)||get32(p+len-4)!=crc(p,len-4)||!decodeRecord(p+8,len-12,c))return false;
  rev=get32(p+4);return true;
}
inline uint32_t timelineTime(const Timeline& t,uint32_t elapsed){
  const uint32_t duration=uint32_t(t.duration)*100u;
  if(!duration)return elapsed;
  if(t.mode==Playback::Once)return elapsed>duration?duration:elapsed;
  if(t.mode==Playback::PingPong){const uint32_t v=elapsed%(duration*2u);return v>duration?duration*2u-v:v;}
  return elapsed%duration;
}
inline uint16_t interpolate(uint16_t a,uint16_t b,uint32_t dt,uint32_t span){
  return uint16_t((uint64_t(a)*(span-dt)+uint64_t(b)*dt)/span);
}
inline uint32_t interpolateColor(uint32_t a,uint32_t b,uint32_t dt,uint32_t span){
  uint32_t out=0;
  for(unsigned sh=0;sh<32;sh+=8)out|=uint32_t(interpolate(uint8_t(a>>sh),uint8_t(b>>sh),dt,span))<<sh;
  return out;
}
// Integrate a linearly varying rate. No speed-dependent phase jumps.
// Use 64-bit only at the frame/layer level, never in the per-pixel loop.
inline uint64_t area(uint16_t a,uint16_t b,uint32_t dt,uint32_t span){
  return uint64_t(int64_t(a)*dt+int64_t(int32_t(b)-a)*dt*dt/(2*int64_t(span)));
}
inline Key baseKey(const Custom& c,unsigned i){
  const Layer& l=c.scene.layers[i];
  return {c.from[i],c.to[i],0,l.motionRate,uint8_t(i),uint8_t(l.pattern),uint8_t(l.direction),l.opacity,l.colorRate,l.pulseRate};
}
// Only mutates a local snapshot's color endpoints, never the stored scene.
// Playback elapsed is supplied by the segment, so changing slots restarts.
inline bool prepareTimeline(Custom& c,uint32_t elapsed,Frame& out){
  if(!c.timeline.duration)return prepare(c.scene,elapsed,out);
  const uint32_t ms=timelineTime(c.timeline,elapsed);
  out.count=0;
  if(!layered::valid(c.scene)||!validTimeline(c))return false;
  out.background=c.scene.background;
  for(unsigned i=0;i<c.scene.count;i++){
    Layer l=c.scene.layers[i];Key prev=baseKey(c,i),current=prev;
    uint64_t travel=0,color=0,pulse=0;bool between=false;
    for(unsigned j=0;j<c.timeline.count;j++){
      const Key& next=c.timeline.keys[j];if(next.layer!=i)continue;
      const uint32_t left=uint32_t(prev.tick)*100u,right=uint32_t(next.tick)*100u,span=right-left;
      const uint32_t dt=ms<right?ms-left:span;
      travel+=area(prev.motion,next.motion,dt,span);
      color+=area(prev.color,next.color,dt,span);
      pulse+=area(prev.pulse,next.pulse,dt,span);
      if(ms<right){
        current=prev;
        current.motion=interpolate(prev.motion,next.motion,dt,span);
        current.color=uint8_t(interpolate(prev.color,next.color,dt,span));
        current.pulse=uint8_t(interpolate(prev.pulse,next.pulse,dt,span));
        current.opacity=uint8_t(interpolate(prev.opacity,next.opacity,dt,span));
        current.from=interpolateColor(prev.from,next.from,dt,span);
        current.to=interpolateColor(prev.to,next.to,dt,span);
        between=true;break;
      }
      prev=next;current=prev;
    }
    if(!between){
      const uint32_t dt=ms-uint32_t(prev.tick)*100u;
      travel+=uint64_t(prev.motion)*dt;color+=uint64_t(prev.color)*dt;pulse+=uint64_t(prev.pulse)*dt;
    }
    l.pattern=Pattern(current.pattern);l.direction=Direction(current.direction);
    l.motionRate=current.motion;l.colorRate=current.color;l.pulseRate=current.pulse;l.opacity=current.opacity;
    c.from[i]=current.from;c.to[i]=current.to;
    prepareLayer(l,travel/1000u,color/1000u,pulse/1000u,out.layers[i]);
  }
  out.count=c.scene.count;return true;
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
static_assert(TimelinePayloadBytes==277 && TimelineFileBytes==289,"Timeline file format v2");
static_assert(sizeof(Custom)<=336,"Bounded custom scene memory");
} }
