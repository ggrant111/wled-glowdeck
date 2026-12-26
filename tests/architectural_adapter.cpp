// Exercise the WLED adapter surface with a small fake strip. This is not a
// substitute for building the pinned WLED firmware on the actual ESP32 targets.
#include <stdint.h>
#include <assert.h>
#include <cstdio>
#include <cstring>
struct MockSegment {
  uint8_t speed=88,intensity=48,custom1=56,custom2=48,custom3=0,palette=0;
  bool check1=false,check2=false,check3=false;
  unsigned len=20,calls=0,paletteCalls=0;
  uint32_t pixels[64]={};
  uint32_t colors[3]={0xff0000,0x0000ff,0x00ff00};
  void setPixelColor(unsigned i,uint32_t c){assert(i<len && i<64);pixels[i]=c;++calls;}
  uint32_t color_from_palette(unsigned p,bool,bool,unsigned){++paletteCalls;return uint32_t(p)<<8;}
} segment;
struct WS2812FX {
  unsigned long now=0;
  void (*modes[255])()={};
  const char* meta[255]={};
  uint8_t addEffect(uint8_t i,void(*fn)(),const char* text) {
    assert(i>=223&&i<232&&!modes[i]);modes[i]=fn;meta[i]=text;return i;
  }
} strip;
static uint32_t color_blend(uint32_t a,uint32_t b,uint8_t k) {
  uint32_t out=0;
  for(unsigned sh=0;sh<32;sh+=8)out|=((a>>sh&255)*(255-k)+(b>>sh&255)*k)/255<<sh;
  return out;
}
#define PROGMEM
#define SEGMENT segment
#define SEGLEN segment.len
#define SEGCOLOR(i) segment.colors[i]
#include "../src/ArchitecturalWled.h"
#include "../src/LayeredWled.h"
int main(){
 gd::architecture::registerEffects(strip);
 gd::layered::registerEffects(strip);
 for(unsigned id=223;id<228;++id){
   assert(strip.modes[id]&&strstr(strip.meta[id],"Architectural ")==strip.meta[id]);
   segment.calls=0;strip.modes[id]();assert(segment.calls==20);
   segment.palette=1;segment.paletteCalls=0;strip.modes[id]();assert(segment.paletteCalls>0);
   segment.palette=0;
 }
 for(unsigned id=228;id<232;++id){
   assert(strip.modes[id]&&strstr(strip.meta[id],"Layered ")==strip.meta[id]);
   assert(strstr(strip.meta[id],"Overlay motion,Hide overlay,Hide detail,Reverse overlay"));
   segment.calls=0;strip.modes[id]();assert(segment.calls==20);
   segment.palette=1;segment.paletteCalls=0;strip.modes[id]();assert(segment.paletteCalls>0);
   segment.palette=0;
   segment.check1=true;segment.check2=true;segment.check3=true;
   segment.calls=0;strip.modes[id]();assert(segment.calls==20);
   segment.check1=segment.check2=segment.check3=false;
 }
 segment.len=0;segment.calls=0;strip.modes[223]();assert(segment.calls==0);
 segment.len=1;strip.modes[226]();assert(segment.calls==1);
 puts("Architectural and layered adapter IDs, metadata, palette and segment writes verified");
}
