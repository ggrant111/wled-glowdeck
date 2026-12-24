#pragma once
// Included only by the pinned WLED FX.cpp, after WLED's segment declarations.
// Registration takes the constructing WS2812FX instance, not the global strip.
#include "ArchitecturalFX.h"
namespace gd {
namespace architecture {

static void render(Effect effect) {
  const uint16_t length=SEGLEN;
  if(!length) return;
  const Controls c={SEGMENT.speed, SEGMENT.intensity, SEGMENT.custom1,
                    SEGMENT.custom2, SEGMENT.custom3};
  const Frame f=frame(c,strip.now);
  const uint32_t main=SEGCOLOR(0), accent=SEGCOLOR(2);
  const uint32_t bg=color_blend(0,SEGCOLOR(1),f.background);
  for(uint16_t i=0;i<length;++i) {
    const Sample s=sample(effect,i,length,f);
    if(!s.level) { SEGMENT.setPixelColor(unsigned(i),bg); continue; }
    const uint32_t fg=SEGMENT.palette
      ? SEGMENT.color_from_palette(s.color,false,true,0)
      : color_blend(main,accent?accent:main,s.color);
    SEGMENT.setPixelColor(unsigned(i),color_blend(bg,fg,s.level));
  }
}
static void modeAccent(){render(Accent);}
static void modeBands(){render(Bands);}
static void modeComet(){render(Comet);}
static void modeGable(){render(Gable);}
static void modeAurora(){render(Aurora);}
// Do not specify a pal default: WLED would replace the segment's selected palette.
#define GD_ARCH_META "Motion speed,Pattern width,Spacing,Background level,Color drift;Main,Background,Accent;!;1;sx=88,ix=48,c1=56,c2=48,c3=0"
static const char accentMeta[] PROGMEM="Architectural Accent@,Pattern width,Spacing,Background level,Color drift;Main,Background,Accent;!;1;sx=0,ix=48,c1=56,c2=48,c3=0";
static const char bandsMeta[] PROGMEM="Architectural Color Bands@" GD_ARCH_META;
static const char cometMeta[] PROGMEM="Architectural Comet Trails@" GD_ARCH_META;
static const char gableMeta[] PROGMEM="Architectural Gable Burst@" GD_ARCH_META;
static const char auroraMeta[] PROGMEM="Architectural Aurora Drift@" GD_ARCH_META;
#undef GD_ARCH_META
static_assert(Accent==223 && End==228, "GlowDeck effect IDs must remain stable");
static inline void registerEffects(WS2812FX& fx) {
  fx.addEffect(Accent,modeAccent,accentMeta);
  fx.addEffect(Bands,modeBands,bandsMeta);
  fx.addEffect(Comet,modeComet,cometMeta);
  fx.addEffect(Gable,modeGable,gableMeta);
  fx.addEffect(Aurora,modeAurora,auroraMeta);
}
} // namespace architecture
} // namespace gd
