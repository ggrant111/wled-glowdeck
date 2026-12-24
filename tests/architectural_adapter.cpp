// Exercise the WLED adapter surface with a small fake strip. This is not a
// substitute for building the pinned WLED firmware on the actual ESP32 targets.
#include <stdint.h>
#include <assert.h>
#include <cstdio>
#include <cstring>
struct MockSegment {
  uint8_t speed=88,intensity=48,custom1=56,custom2=48,custom3=0,palette=0;
  bool check1=false,check2=false,check3=false;
  uint32_t step=0,call=0;uint16_t aux0=0,aux1=0;
  unsigned len=20,calls=0,paletteCalls=0;
  uint32_t pixels[64]={};
  uint32_t colors[3]={0xff0000,0x0000ff,0x00ff00};
  void setPixelColor(unsigned i,uint32_t c){assert(i<len && i<64);pixels[i]=c;++calls;}
  uint32_t color_from_palette(unsigned p,bool,bool,unsigned){++paletteCalls;return palette==1?(0xff0000u|uint32_t(p)<<8):(0x0000ffu|uint32_t(p)<<8);}
} segment;
struct WS2812FX {
  unsigned long now=0;
  void (*modes[255])()={};
  const char* meta[255]={};
  uint8_t addEffect(uint8_t i,void(*fn)(),const char* text) {
    assert(i>=223&&i<238&&!modes[i]);modes[i]=fn;meta[i]=text;return i;
  }
  uint8_t getCurrSegmentId() const {return 1;}
} strip;
static uint32_t color_blend(uint32_t a,uint32_t b,uint8_t k) {
  uint32_t out=0;
  for(unsigned sh=0;sh<32;sh+=8)out|=((a>>sh&255)*(255-k)+(b>>sh&255)*k)/255<<sh;
  return out;
}
#define PROGMEM
#define SEGMENT segment
#define SEGLEN segment.len
#define SEGENV segment
static uint32_t mockNow=0;
static uint32_t millis(){return mockNow;}
#define SEGCOLOR(i) segment.colors[i]
#include "../src/ArchitecturalWled.h"
#include "../src/LayeredWled.h"
#include "../src/SceneWled.h"
namespace gd { namespace scenes {
  static uint32_t mockRevision=7;
  bool snapshot(uint8_t slot,Custom& out,uint32_t* revision){
    if(slot!=2&&slot!=3&&slot!=8)return false;
    if(revision)*revision=mockRevision;
    out={};out.scene.count=1;out.scene.layers[0]={Pattern::Solid,Direction::Forward,Blend::Over,Source::Main,1,0,0,0,0,255,255,255,0,0,0,0};out.from[0]=0x44332211;
    if(slot==3||slot==8){out.timeline.duration=10;out.timeline.mode=Playback::Once;out.timeline.count=1;
     out.timeline.keys[0]={0x00ff0000,0,10,0,0,0,0,255,0,0};}
    return true;
  }
} }
int main(){
 gd::architecture::registerEffects(strip);
 gd::layered::registerEffects(strip);
 gd::scenes::registerEffects(strip);
 for(unsigned id=223;id<228;++id){
   assert(strip.modes[id]&&strstr(strip.meta[id],"Architectural ")==strip.meta[id]);
   segment.calls=0;strip.modes[id]();assert(segment.calls==20);
   // WLED setMode only calls setPalette when a pal default is present.
   // Preserve the existing palette without disabling recommended slider defaults.
   assert(!strstr(strip.meta[id],"pal="));
   assert(strstr(strip.meta[id],"sx=")&&strstr(strip.meta[id],"ix="));
   segment.palette=1;segment.paletteCalls=0;strip.modes[id]();assert(segment.paletteCalls>0&&segment.palette==1);
   uint32_t first[64];memcpy(first,segment.pixels,sizeof(first));
   segment.palette=2;segment.paletteCalls=0;strip.modes[id]();assert(segment.paletteCalls>0&&segment.palette==2);
   assert(memcmp(first,segment.pixels,segment.len*sizeof(uint32_t))!=0);
   segment.palette=0;
 }
 for(unsigned id=228;id<237;++id){
   if(id==232)continue;
   assert(strip.modes[id]&&strstr(strip.meta[id],id<232?"Layered ":"Architectural ")==strip.meta[id]);
   assert(strstr(strip.meta[id],"Overlay motion,Hide overlay,Hide detail,Reverse overlay"));
   segment.calls=0;strip.modes[id]();assert(segment.calls==20);
   // WLED setMode only calls setPalette when a pal default is present.
   // Preserve the existing palette without disabling recommended slider defaults.
   assert(!strstr(strip.meta[id],"pal="));
   assert(strstr(strip.meta[id],"sx=")&&strstr(strip.meta[id],"ix="));
   segment.palette=1;segment.paletteCalls=0;strip.modes[id]();assert(segment.paletteCalls>0&&segment.palette==1);
   uint32_t first[64];memcpy(first,segment.pixels,sizeof(first));
   segment.palette=2;segment.paletteCalls=0;strip.modes[id]();assert(segment.paletteCalls>0&&segment.palette==2);
   assert(memcmp(first,segment.pixels,segment.len*sizeof(uint32_t))!=0);
   segment.palette=0;
   segment.check1=true;segment.check2=true;segment.check3=true;
   segment.calls=0;strip.modes[id]();assert(segment.calls==20);
   segment.check1=segment.check2=segment.check3=false;
 }
 // Sonic Boom: dark ahead of the rocket, waves in the chosen palette, and the rocket's own color.
 assert(strip.modes[237]&&strstr(strip.meta[237],"Sonic Boom@")==strip.meta[237]&&!strstr(strip.meta[237],"pal="));
 {
  const MockSegment saved=segment;segment.speed=128;segment.intensity=150;segment.custom1=70;segment.custom2=170;segment.check1=true;
  strip.now=700;segment.calls=0;strip.modes[237]();assert(segment.calls==20&&segment.pixels[19]==segment.colors[1]&&segment.pixels[1]!=segment.colors[1]);
  strip.now=2600;segment.palette=1;segment.paletteCalls=0;strip.modes[237]();assert(segment.paletteCalls>0);
  uint32_t turn[20];memcpy(turn,segment.pixels,sizeof(turn));segment.check3=true;strip.modes[237]();assert(memcmp(turn,segment.pixels,sizeof(turn)));
  strip.now=0;segment=saved;
 }
 segment.custom3=2;segment.calls=0;strip.modes[232]();assert(segment.calls==20&&segment.pixels[0]==0x44332211);
 segment.custom3=7;segment.calls=0;strip.modes[232]();assert(segment.calls==20&&segment.pixels[0]==segment.colors[0]);
 segment.custom3=3;segment.call=0;mockNow=10000;segment.calls=0;strip.modes[232]();assert(segment.pixels[0]==0x44332211);
 segment.call=1;mockNow=11000;segment.calls=0;strip.modes[232]();assert(segment.pixels[0]==0x00ff0000);
 gd::scenes::mockRevision++;segment.calls=0;strip.modes[232]();assert(segment.pixels[0]==0x44332211);
 mockNow=12000;segment.calls=0;strip.modes[232]();assert(segment.pixels[0]==0x00ff0000);
 segment.custom3=2;segment.calls=0;strip.modes[232]();assert(segment.pixels[0]==0x44332211);
 segment.custom3=3;segment.calls=0;strip.modes[232]();assert(segment.pixels[0]==0x44332211);
 // Slot 8 is the volatile renderer input. It uses exactly the same
 // native timeline path and revision/epoch behavior as a saved slot.
 segment.custom3=8;segment.call=1;mockNow=13000;segment.calls=0;strip.modes[232]();
 assert(segment.pixels[0]==0x44332211 && segment.calls==20);
 mockNow=14000;strip.modes[232]();assert(segment.pixels[0]==0x00ff0000);
 segment.custom3=9;strip.modes[232]();assert(segment.pixels[0]==segment.colors[0]);
 segment.len=0;segment.calls=0;strip.modes[223]();assert(segment.calls==0);
 segment.len=1;strip.modes[226]();assert(segment.calls==1);
 puts("Architectural and layered adapter IDs, metadata, palette and segment writes verified");
}
