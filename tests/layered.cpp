#include "../src/LayeredFX.h"
#include <cassert>
#include <cstdio>
#include <initializer_list>
using namespace gd::layered;

int main() {
  static_assert(sizeof(Scene)<=128 && sizeof(Frame)<=256,"bounded layer memory");
  static_assert(MaxLayers==4 && Ribbon==228 && End==232,"stable IDs");
  const Controls defaults={80,80,50,22,13,false,false,false};
  const Controls stopped={0,0,0,0,0,false,false,false};
  const Controls max={255,255,255,255,31,false,false,false};
  const Controls toggled={90,12,70,100,7,true,true,true};
  const Controls reversedOverlay={90,12,70,100,7,false,false,true};
  const Controls variants[]={defaults,stopped,max,toggled,reversedOverlay};
  const Colors colors={0x55b4ff,0x110c09,0xff7720};
  auto palette=[&](uint8_t h){return mix(colors.main,colors.accent,h);};

  // Alpha blending is exact for transparent/full coverage and respects RGBW.
  assert(blend(0x01020304,0xa0b0c0d0,0,Blend::Add)==0x01020304);
  assert(blend(0x01020304,0xa0b0c0d0,255,Blend::Over)==0xa0b0c0d0);
  assert(blend(0xc8c8c8c8,0x9f9f9f9f,255,Blend::Add)==0xffffffffu);
  assert(blend(0x80808080,0x80808080,255,Blend::Screen)==0xbfbfbfbfu);
  assert(blend(0x10203040,0x30102050,255,Blend::Lighten)==0x30203050);
  assert(scale(0xff000000u,128)==0x80000000u);

  Frame a={},b={};
  Scene scene=preset(Ribbon,defaults);
  assert(valid(scene) && prepare(scene,1234,a));
  // Individual motion clocks: setting primary motion to zero does not stop overlay.
  auto m=defaults;m.motion=0;
  assert(prepare(preset(Ribbon,m),1234,b));
  assert(a.layers[0].shift!=b.layers[0].shift);
  assert(a.layers[1].shift==b.layers[1].shift);
  assert(a.layers[0].hue==b.layers[0].hue && a.layers[0].envelope==b.layers[0].envelope);
  auto color=defaults;color.color=0;
  assert(prepare(preset(Ribbon,color),1234,b));
  assert(a.layers[0].shift==b.layers[0].shift && a.layers[0].hue!=b.layers[0].hue);
  assert(a.layers[0].envelope==b.layers[0].envelope);
  auto pulse=defaults;pulse.pulse=0;
  assert(prepare(preset(Ribbon,pulse),1234,b));
  assert(a.layers[0].shift==b.layers[0].shift && a.layers[0].hue==b.layers[0].hue);
  assert(a.layers[0].envelope!=b.layers[0].envelope && b.layers[0].envelope==255);
  auto overlay=defaults;overlay.secondary=0;
  assert(prepare(preset(Ribbon,overlay),1234,b));
  assert(a.layers[0].shift==b.layers[0].shift && a.layers[1].shift!=b.layers[1].shift);
  auto hidden=defaults;hidden.disableOverlay=true;hidden.disableDetail=true;
  assert(prepare(preset(Ribbon,hidden),1234,b));
  bool changed=false;
  for(unsigned i=0;i<31;i++)changed|=pixel(a,i,31,colors,palette)!=pixel(b,i,31,colors,palette);
  assert(changed);
  assert(!b.layers[1].layer.opacity&&!b.layers[2].layer.opacity);
  auto flip=defaults;flip.reverseOverlay=true;
  assert(preset(Ribbon,flip).layers[1].direction==Direction::Forward);

  // The general compositor supports an arbitrary four-layer scene, not just the presets.
  Scene four={};four.count=4;four.background=0;
  const Layer solid={Pattern::Solid,Direction::Forward,Blend::Over,Source::Main,1,0,0,0,0,255,255,255,0,0,0,0};
  for(unsigned i=0;i<MaxLayers;i++)four.layers[i]=solid;
  four.layers[1].source=Source::Accent;
  four.layers[2].source=Source::Background;
  four.layers[3].source=Source::Gradient;
  four.layers[3].blend=Blend::Add;
  const Colors rgbw={0x10203040,0x01020304,0x20304050};
  unsigned calls=0;
  auto white=[&](uint8_t){++calls;return uint32_t(0x10000000);};
  assert(prepare(four,0,a));
  assert(pixel(a,0,1,rgbw,white)==0x11020304u && calls==1);
  four.layers[3].opacity=0;assert(prepare(four,0,a));
  assert(pixel(a,0,1,rgbw,white)==rgbw.background && calls==1);
  four.count=5;
  assert(!valid(four)&&!prepare(four,0,a)&&a.count==0);
  four.count=1;four.layers[0].width=0;
  assert(!prepare(four,0,a));four.layers[0].width=64;four.layers[0].gap=63;
  assert(prepare(four,0,a)&&a.layers[0].period==127*256);
  four.layers[0].pulseMin=255;four.layers[0].pulseMax=0;
  assert(!prepare(four,0,a));
  four.layers[0]=solid;four.layers[0].pattern=Pattern::Count;
  assert(!prepare(four,0,a));
  assert(pixel(a,0,1,rgbw,white)==0);

  // Check center-based masks on even and odd runs including single pixels.
  for(uint16_t n:{1,2,17,18,998,1556})for(unsigned j=0;j<n;j++) {
    assert(coordinate(Direction::Outward,j,n)==coordinate(Direction::Outward,n-1-j,n));
    assert(coordinate(Direction::Inward,j,n)==coordinate(Direction::Inward,n-1-j,n));
  }
  for(unsigned v=0;v<256;v++)for(unsigned id=Ribbon;id<RooflineEnd;id++){
    if(id==End)continue;
    Controls c={uint8_t(v),uint8_t(v),uint8_t(255-v),uint8_t(v),uint8_t(v%32),bool(v&1),bool(v&2),bool(v&4)};
    assert(prepare(preset(Effect(id),c),v*12345u,a));
  }
  // All preset / extreme control combinations valid including 32-pixel width.
  uint32_t checksum=2166136261u;
  uint32_t perEffect[4]={};
  for(auto c:variants)for(unsigned id=Ribbon;id<End;id++)for(uint32_t ms:{0u,400u,1000u,999999u,0xffffffffu}) {
    Frame f={};assert(prepare(preset(Effect(id),c),ms,f));
    for(unsigned i=0;i<31;i++){
      uint32_t px=pixel(f,i,31,colors,palette);
      for(int bit:{16,8,0})checksum=(checksum^uint8_t(px>>bit))*16777619u;
      if(c.motion==defaults.motion && ms==400)perEffect[id-Ribbon]=perEffect[id-Ribbon]*31+px;
    }
    assert(pixel(f,31,31,colors,palette)==0);
  }
  for(unsigned i=0;i<4;i++)for(unsigned j=i+1;j<4;j++)assert(perEffect[i]!=perEffect[j]);
  // Exercise the user's long roofline-sized logical segments at extreme timing.
  assert(prepare(preset(Aurora,max),0xffffffffu,a));
  for(uint16_t i=0;i<1556;i++) (void)pixel(a,i,1556,colors,palette);
  assert(checksum==0xabc2a204u);
  uint32_t roofHash=2166136261u, roofPerEffect[4]={};
  for(auto c:variants)for(unsigned id=EaveWash;id<RooflineEnd;id++)for(uint32_t ms:{0u,400u,1000u,999999u,0xffffffffu}) {
    Frame f={};assert(prepare(preset(Effect(id),c),ms,f));
    for(unsigned i=0;i<31;i++){
      uint32_t px=pixel(f,i,31,colors,palette);
      for(int bit:{16,8,0})roofHash=(roofHash^uint8_t(px>>bit))*16777619u;
      if(c.motion==defaults.motion && ms==400)roofPerEffect[id-EaveWash]=roofPerEffect[id-EaveWash]*31+px;
      if(id==PeakSweep)assert(px==pixel(f,30-i,31,colors,palette));
    }
    assert(pixel(f,31,31,colors,palette)==0);
  }
  for(unsigned i=0;i<4;i++)for(unsigned j=i+1;j<4;j++)assert(roofPerEffect[i]!=roofPerEffect[j]);
  for(unsigned id=EaveWash;id<RooflineEnd;id++){
    assert(prepare(preset(Effect(id),max),0xffffffffu,a));
    for(uint16_t i=0;i<1556;i++)(void)pixel(a,i,1556,colors,palette);
    assert(prepare(preset(Effect(id),defaults),1234,a));
    assert(prepare(preset(Effect(id),defaults),4321,b));
    bool moving=false,usesPalette=false;
    for(uint16_t i=0;i<72;i++){
      const auto px=pixel(a,i,72,colors,palette);
      moving|=px!=pixel(b,i,72,colors,palette);
      usesPalette|=px!=pixel(a,i,72,colors,[](uint8_t){return uint32_t(0x00ff00);});
    }
    assert(moving&&usesPalette);
  }
  assert(roofHash==0x2bd11a02u);
  std::printf("Roofline native parity=%08x\n",roofHash);
  std::printf("Layered compositor: all tests passed, scene=%zu, frame=%zu, parity=%08x\n",sizeof(Scene),sizeof(Frame),checksum);
}
