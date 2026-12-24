#pragma once
// Original GlowDeck 1D effect: a rocket speeds up, bursts, and shock waves spread from the burst.
// Everything follows from the clock, so nothing is stored and the browser preview (gdBoom in
// index.js) can repeat the same integer math. Positions run 0..65535 along the segment, so
// zones of different lengths burst and finish together.
#include <stdint.h>

namespace gd {
namespace boom {
enum : uint8_t { EffectId=237 };
struct Controls { uint8_t speed,waves,width,flash; bool center,bothEnds; };
struct Wave { uint32_t radius; uint8_t level,color; };
struct Frame {
  uint32_t burst,rocket,tail,flashRadius,width;
  uint16_t flicker;
  uint8_t count,flash;
  bool mirror,flying;
  Wave waves[6];
};
struct Sample { uint8_t color,level,white; bool rocket; };
constexpr uint32_t Launch=14418,Gap=3932,Travel=29490;   // 22 %, 6 % and 45 % of a cycle

inline uint32_t hash(uint32_t x){x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;return x;}
inline uint32_t cycleMs(uint8_t speed){return 12000u-speed*37u;}
// seed: 0, or the zone number when zones take turns.
inline Frame frame(const Controls& c,uint32_t ms,uint16_t length,uint8_t seed=0){
  Frame f={};
  const uint32_t cycle=cycleMs(c.speed);
  ms+=seed*(cycle*3u/8u);
  const uint32_t round=ms/cycle,p=(ms%cycle)*65535u/cycle,h=hash(round+seed*977u);
  f.mirror=c.bothEnds&&(round&1u);
  f.burst=c.center?32768u:19661u+(h&0xffffu)*26214u/65535u;   // 30-70 % along
  const uint32_t pixel=length>1?65535u/(length-1u):65535u;
  f.width=1200u+c.width*22u;
  if(f.width<pixel*3u)f.width=pixel*3u;
  f.flicker=uint16_t(p>>8);
  if(p<Launch){
    const uint32_t a=p*65535u/Launch;
    f.flying=true;
    f.rocket=uint32_t(uint64_t(f.burst)*((a+((a*a)>>16))/2u)>>16);   // half steady, half speeding up
    f.tail=1500u+((a*7000u)>>16);
    if(f.tail<pixel*4u)f.tail=pixel*4u;
    return f;
  }
  const uint32_t q=p-Launch;
  if(q<3000u&&c.flash){
    f.flash=uint8_t(c.flash-c.flash*q/3000u);
    f.flashRadius=2500u+q*2u;
    if(f.flashRadius<pixel*2u)f.flashRadius=pixel*2u;
  }
  const uint8_t total=uint8_t(1u+c.waves*6u/256u);
  const uint32_t reach=(f.burst>32767u?f.burst:65535u-f.burst)+f.width*2u;
  for(uint8_t k=0;k<total;k++){
    if(q<k*Gap)break;
    const uint32_t e=q-k*Gap;
    if(e>=Travel)continue;
    const uint32_t a=e*65535u/Travel,eased=a+((a*((65535u-a)>>1))>>16);   // fast at first
    f.waves[f.count++]={uint32_t(uint64_t(reach)*eased>>16),uint8_t(255u-k*26u-((a*110u)>>16)),
      uint8_t(total>1?k*255u/(total-1u):0u)};
  }
  return f;
}
inline Sample sample(const Frame& f,uint16_t i,uint16_t length){
  Sample out={};
  if(!length||i>=length)return out;
  uint32_t x=length>1?uint32_t(i)*65535u/(length-1u):f.burst;
  if(f.mirror&&length>1)x=65535u-x;
  if(f.flying){
    if(x>f.rocket||f.rocket-x>=f.tail)return out;
    const uint32_t d=f.rocket-x,l=255u-d*255u/f.tail;
    const uint32_t spark=d*4u<f.tail?0u:hash(i*31u+f.flicker)&63u;   // the exhaust flickers
    out.rocket=true;out.color=255;
    out.level=uint8_t(l*l/255u*(255u-spark)/255u);
    out.white=d*4u<f.tail?uint8_t(255u-d*1020u/f.tail):0;
    return out;
  }
  const uint32_t d=x>f.burst?x-f.burst:f.burst-x;
  for(uint8_t k=0;k<f.count;k++){
    const Wave& w=f.waves[k];
    if(d>w.radius)continue;
    const uint32_t b=w.radius-d;
    uint32_t l=0;
    // A sharp front that fades behind it, then the fainter second edge of a sonic boom.
    if(b<f.width){l=255u-b*255u/f.width;l=l*l/255u;}
    else if(b>=f.width*3u/2u&&b<f.width*2u)l=(b-f.width*3u/2u)*200u/f.width;
    l=l*w.level/255u;
    if(l>out.level){
      out.level=uint8_t(l);out.color=w.color;
      out.white=b*4u<f.width?uint8_t(180u-b*720u/f.width):0;
    }
  }
  if(f.flash&&d<f.flashRadius){
    const uint32_t l=f.flash-f.flash*d/f.flashRadius;
    if(l>out.level){out.level=uint8_t(l);out.white=255;}
  }
  return out;
}
static_assert(EffectId==237,"GlowDeck effect IDs must remain stable");
} // namespace boom
} // namespace gd
