#pragma once
#include "SonicBoom.h"
namespace gd { namespace boom {
static void mode(){
  const uint16_t n=SEGLEN;
  if(!n)return;
  const Controls c={SEGMENT.speed,SEGMENT.intensity,SEGMENT.custom1,SEGMENT.custom2,bool(SEGMENT.check1),bool(SEGMENT.check2)};
  const Frame f=frame(c,strip.now,n,SEGMENT.check3?strip.getCurrSegmentId():0);
  const uint32_t main=SEGCOLOR(0),bg=SEGCOLOR(1),rocket=SEGCOLOR(2)?SEGCOLOR(2):main;
  for(uint16_t i=0;i<n;i++){
    const Sample s=sample(f,i,n);
    if(!s.level){SEGMENT.setPixelColor(unsigned(i),bg);continue;}
    uint32_t fg=s.rocket?rocket:SEGMENT.palette?SEGMENT.color_from_palette(s.color,false,true,0):main;
    if(s.white)fg=color_blend(fg,0x00ffffffu,s.white);
    SEGMENT.setPixelColor(unsigned(i),color_blend(bg,fg,s.level));
  }
}
static const char meta[] PROGMEM="Sonic Boom@!,Waves,Wave width,Flash,,Burst in center,Launch from both ends,Zones take turns;Waves,Background,Rocket;!;1;sx=128,ix=150,c1=90,c2=170,o1=0,o2=1,o3=0";
static inline void registerEffects(WS2812FX& fx){fx.addEffect(EffectId,mode,meta);}
} }
