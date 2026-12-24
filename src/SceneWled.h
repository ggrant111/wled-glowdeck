#pragma once
#include "SceneFX.h"
namespace gd { namespace scenes {
// Implemented by the usermod; snapshots isolate HTTP and renderer access.
bool snapshot(uint8_t slot,Custom& out);
static void modeCustom(){
  const uint16_t n=SEGLEN;
  if(!n)return;
  Custom c={};Frame f={};
  const bool ready=snapshot(SEGMENT.custom3,c)&&prepare(c.scene,strip.now,f);
  for(uint16_t i=0;i<n;i++)SEGMENT.setPixelColor(unsigned(i),ready?pixel(c,f,i,n):SEGCOLOR(0));
}
static const char customMeta[] PROGMEM="Layered Custom Scene@,,,,Scene slot;;;1;c3=0";
static inline void registerEffects(WS2812FX& fx){fx.addEffect(EffectId,modeCustom,customMeta);}
} }
