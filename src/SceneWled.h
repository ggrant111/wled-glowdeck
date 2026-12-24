#pragma once
#include "SceneFX.h"
#include "SonicBoomWled.h"
namespace gd { namespace scenes {
// Implemented by the usermod; snapshots isolate HTTP and renderer access.
bool snapshot(uint8_t slot,Custom& out,uint32_t* revision=nullptr);
static void modeCustom(){
  const uint16_t n=SEGLEN;
  if(!n)return;
  Custom c={};Frame f={};
  const uint8_t slot=SEGMENT.custom3;
  uint32_t revision=0;
  bool ready=snapshot(slot,c,&revision);
  if(ready && c.timeline.duration){
    // Restart on effect activation, slot change, or a committed scene edit.
    // Unsigned subtraction keeps uptime rollover safe.
    const uint32_t now=millis();
    if(!SEGENV.call||SEGENV.aux0!=unsigned(slot)+1||SEGENV.aux1!=uint16_t(revision)){
      SEGENV.step=now;SEGENV.aux0=slot+1;SEGENV.aux1=uint16_t(revision);
    }
    ready=prepareTimeline(c,now-SEGENV.step,f);
  }else{
    SEGENV.aux0=0;
    if(ready)ready=prepare(c.scene,strip.now,f); // v1 timing unchanged
  }
  for(uint16_t i=0;i<n;i++)SEGMENT.setPixelColor(unsigned(i),ready?pixel(c,f,i,n):SEGCOLOR(0));
}
static const char customMeta[] PROGMEM="Layered Custom Scene@,,,,Scene slot;;;1;c3=0";
static inline void registerEffects(WS2812FX& fx){fx.addEffect(EffectId,modeCustom,customMeta);boom::registerEffects(fx);}
} }
