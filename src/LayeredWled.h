#pragma once
#include "LayeredFX.h"

namespace gd {
namespace layered {
static void render(Effect effect) {
  const uint16_t length=SEGLEN;
  if(!length) return;
  const Controls c={SEGMENT.speed, SEGMENT.intensity, SEGMENT.custom1, SEGMENT.custom2,
    SEGMENT.custom3, bool(SEGMENT.check1), bool(SEGMENT.check2), bool(SEGMENT.check3)};
  const Scene scene=preset(effect,c);
  Frame f={};
  if(!prepare(scene,strip.now,f)) return;
  const Colors colors={SEGCOLOR(0),SEGCOLOR(1),SEGCOLOR(2)};
  const auto palette=[&colors](uint8_t h) {
    return SEGMENT.palette?SEGMENT.color_from_palette(h,false,true,0):
      mix(colors.main,colors.accent?colors.accent:colors.main,h);
  };
  for(uint16_t i=0;i<length;i++)
    SEGMENT.setPixelColor(unsigned(i),pixel(f,i,length,colors,palette));
}
static void modeRibbon(){render(Ribbon);}
static void modeSkyline(){render(Skyline);}
static void modeAurora(){render(Aurora);}
static void modeCelebration(){render(Celebration);}
static void modeEaveWash(){render(EaveWash);}
static void modePeakSweep(){render(PeakSweep);}
static void modePrismChase(){render(PrismChase);}
static void modeStarfall(){render(Starfall);}
// Preserve the selected WLED palette even when loading effect slider defaults.
#define GD_LAYER_META "@Main motion,Pattern width,Color cycle,Brightness pulse,Overlay motion,Hide overlay,Hide detail,Reverse overlay;Main,Background,Accent;!;1;sx=80,ix=80,c1=50,c2=22,c3=13,o1=0,o2=0,o3=0"
static const char ribbonMeta[] PROGMEM="Layered Ribbon" GD_LAYER_META;
static const char skylineMeta[] PROGMEM="Layered Skyline" GD_LAYER_META;
static const char auroraMeta[] PROGMEM="Layered Aurora" GD_LAYER_META;
static const char celebrationMeta[] PROGMEM="Layered Celebration" GD_LAYER_META;
static const char eaveWashMeta[] PROGMEM="Architectural Eave Wash" GD_LAYER_META;
static const char peakSweepMeta[] PROGMEM="Architectural Peak Sweep" GD_LAYER_META;
static const char prismChaseMeta[] PROGMEM="Architectural Prism Chase" GD_LAYER_META;
static const char starfallMeta[] PROGMEM="Architectural Starfall" GD_LAYER_META;
#undef GD_LAYER_META
static inline void registerEffects(WS2812FX& fx) {
  fx.addEffect(Ribbon,modeRibbon,ribbonMeta);
  fx.addEffect(Skyline,modeSkyline,skylineMeta);
  fx.addEffect(Aurora,modeAurora,auroraMeta);
  fx.addEffect(Celebration,modeCelebration,celebrationMeta);
  fx.addEffect(EaveWash,modeEaveWash,eaveWashMeta);
  fx.addEffect(PeakSweep,modePeakSweep,peakSweepMeta);
  fx.addEffect(PrismChase,modePrismChase,prismChaseMeta);
  fx.addEffect(Starfall,modeStarfall,starfallMeta);
}
} // namespace layered
} // namespace gd
