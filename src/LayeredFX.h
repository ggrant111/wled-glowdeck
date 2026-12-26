#pragma once
// Original, bounded 1D layer compositor. No heap, LEDs, filesystem, WLED or
// network dependencies. All phases are resolved once per layer per frame.
#include <stdint.h>

namespace gd {
namespace layered {

constexpr uint8_t MaxLayers=4;
enum Effect : uint8_t { Ribbon=228, Skyline, Aurora, Celebration, End, EaveWash=233, PeakSweep, PrismChase, Starfall, RooflineEnd };
enum class Pattern : uint8_t { Solid, Bands, Wave, Comet, Pools, Spark, Count };
enum class Direction : uint8_t { Forward, Reverse, Outward, Inward, Count };
enum class Blend : uint8_t { Over, Add, Screen, Lighten, Count };
enum class Source : uint8_t { Main, Background, Accent, Gradient, Count };

struct Layer {
  Pattern pattern;
  Direction direction;
  Blend blend;
  Source source;
  uint8_t width, gap;           // logical pixels: 1..64, 0..63
  uint16_t motionRate;           // Q8 logical pixels/sec
  uint8_t colorRate, pulseRate;  // 0..255 phase steps/sec; zero freezes that clock
  uint8_t pulseMin, pulseMax;    // effective opacity envelope
  uint8_t opacity;              // 0 is transparent
  uint8_t phase, colorPhase, pulsePhase; // spatial / color / envelope offsets
  uint8_t density;              // sparkle probability out of 255
};
struct Scene {
  uint8_t count, background;    // background color level (0..255)
  Layer layers[MaxLayers];
};
struct LayerFrame {
  Layer layer;
  uint16_t period, width, shift;
  uint8_t hue, envelope, sparkleGlow;
  uint32_t sparkleTick;
};
struct Frame {
  uint8_t count, background;
  LayerFrame layers[MaxLayers];
};
struct Sample {
  uint8_t color, alpha;
};
struct Colors {
  uint32_t main, background, accent;  // packed WWRRGGBB, all four channels retained
};

inline uint8_t mul255(uint8_t a,uint8_t b) { return uint8_t(uint16_t(a)*b/255u); }
inline uint8_t tri(uint8_t p) { return p<128 ? uint8_t(p*2u) : uint8_t((255u-p)*2u); }
inline uint8_t lerp8(uint8_t a,uint8_t b,uint8_t f) {
  return uint8_t((uint16_t(a)*(255u-f)+uint16_t(b)*f)/255u);
}
inline uint32_t scale(uint32_t c,uint8_t a) {
  uint32_t out=0;
  for(unsigned s=0;s<32;s+=8) out|=uint32_t(mul255(uint8_t(c>>s),a))<<s;
  return out;
}
inline uint32_t mix(uint32_t bottom,uint32_t top,uint8_t alpha) {
  uint32_t out=0;
  for(unsigned s=0;s<32;s+=8)
    out|=uint32_t(lerp8(uint8_t(bottom>>s),uint8_t(top>>s),alpha))<<s;
  return out;
}
inline uint8_t blendChannel(uint8_t b,uint8_t t,uint8_t a,Blend mode) {
  if(mode==Blend::Over) return lerp8(b,t,a);
  const uint8_t x=mul255(t,a);
  switch(mode) {
    case Blend::Add: { const unsigned sum=unsigned(b)+x;return uint8_t(sum>255?255:sum); }
    case Blend::Screen: return uint8_t(b+mul255(uint8_t(255-b),x));
    case Blend::Lighten: return b>x?b:x;
    default: return b;
  }
}
inline uint32_t blend(uint32_t below,uint32_t above,uint8_t a,Blend mode) {
  if(!a) return below;
  uint32_t out=0;
  for(unsigned s=0;s<32;s+=8)
    out|=uint32_t(blendChannel(uint8_t(below>>s),uint8_t(above>>s),a,mode))<<s;
  return out;
}
inline bool valid(const Scene& scene) {
  if(!scene.count || scene.count>MaxLayers) return false;
  for(unsigned i=0;i<scene.count;i++) {
    const Layer& l=scene.layers[i];
    if(l.pattern>=Pattern::Count || l.direction>=Direction::Count ||
       l.blend>=Blend::Count || l.source>=Source::Count ||
       l.width<1 || l.width>64 || l.gap>63 || l.pulseMin>l.pulseMax) return false;
  }
  return true;
}
// Resolve a layer from already integrated clocks. Native presets supply a
// constant rate; custom timelines integrate changing rates per interval.
inline void prepareLayer(const Layer& l,uint64_t travel,uint64_t color,uint64_t pulse,LayerFrame& f) {
  f.layer=l;
  f.width=uint16_t(l.width)*256u;
  f.period=uint16_t(l.width+l.gap)*256u;
  f.shift=uint16_t((travel+uint32_t(l.phase)*f.period/256u)%f.period);
  f.hue=uint8_t(l.colorPhase+color);
  f.envelope=l.pulseRate?lerp8(l.pulseMin,l.pulseMax,tri(uint8_t(l.pulsePhase+pulse))):l.pulseMax;
  f.sparkleTick=uint32_t(travel/256u);
  f.sparkleGlow=l.motionRate?tri(uint8_t(travel)):255;
}
inline bool prepare(const Scene& scene,uint32_t ms,Frame& out) {
  out.count=0;
  if(!valid(scene)) return false;
  out.background=scene.background;
  for(unsigned i=0;i<scene.count;i++) {
    const Layer& l=scene.layers[i];
    prepareLayer(l,uint64_t(ms)*l.motionRate/1000u,uint64_t(ms)*l.colorRate/1000u,
      uint64_t(ms)*l.pulseRate/1000u,out.layers[i]);
  }
  out.count=scene.count;
  return true;
}
// Direction is logical within the segment. WLED handles physical reverse/mirror/map.
inline uint32_t coordinate(Direction d,uint16_t i,uint16_t n) {
  if(d==Direction::Reverse) return uint32_t(n-1u-i);
  if(d==Direction::Outward || d==Direction::Inward) {
    const uint32_t a=uint32_t(i)*2u, b=n-1u;
    const uint32_t dist=(a>b?a-b:b-a)/2u;
    return d==Direction::Outward?dist:b/2u-dist;
  }
  return i;
}
inline uint32_t hash(uint32_t x) {
  x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; return x^(x>>16);
}
inline Sample sample(const LayerFrame& f,uint16_t i,uint16_t n) {
  if(!n || i>=n || !f.period || !f.width || !f.layer.opacity) return {0,0};
  const Layer& l=f.layer;
  const uint32_t q=coordinate(l.direction,i,n)*256u;
  const uint16_t phase=uint16_t((q+f.period-f.shift)%f.period);
  const uint8_t hue=uint8_t(f.hue+phase*255u/f.period+(q/f.period)*73u);
  uint8_t shape=0;
  switch(l.pattern) {
    case Pattern::Solid: shape=255;break;
    case Pattern::Bands: shape=phase<f.width?255:0;break;
    case Pattern::Wave: shape=tri(uint8_t(phase*256u/f.period));break;
    case Pattern::Comet: shape=phase<f.width?uint8_t(1u+phase*254u/f.width):0;break;
    case Pattern::Pools: shape=phase<f.width?tri(uint8_t(phase*256u/f.width)):0;break;
    case Pattern::Spark: {
      const uint32_t seed=coordinate(l.direction,i,n)^f.sparkleTick*0x9e3779b9u^
                          (uint32_t(l.phase)<<16);
      shape=uint8_t(hash(seed))<l.density?f.sparkleGlow:0;
      break;
    }
    default: return {0,0};
  }
  return {hue,mul255(shape,mul255(l.opacity,f.envelope))};
}
// Palette must be a callable uint32_t(uint8_t); it can be the native WLED
// palette sampler or a host/browser equivalent. A non-gradient source never
// invokes it. All layers are blended in declared back-to-front order.
template<class Palette>
inline uint32_t pixel(const Frame& f,uint16_t i,uint16_t n,const Colors& c,Palette palette) {
  if(!n || i>=n || !f.count || f.count>MaxLayers) return 0;
  uint32_t out=scale(c.background,f.background);
  for(unsigned k=0;k<f.count;k++) {
    const LayerFrame& layer=f.layers[k];
    const Sample s=sample(layer,i,n);
    if(!s.alpha) continue;
    uint32_t fg=c.main;
    switch(layer.layer.source) {
      case Source::Background: fg=c.background;break;
      case Source::Accent: fg=c.accent?c.accent:c.main;break;
      case Source::Gradient: fg=palette(s.color);break;
      default: break;
    }
    out=blend(out,fg,s.alpha,layer.layer.blend);
  }
  return out;
}

// Native WLED segment controls. Each clock is independent: sx controls
// layer 1 movement, c3 layer 2 movement (0..31), c1 color-cycle rate, and
// c2 brightness-pulse rate. Per-layer coefficients/offsets are scene data.
struct Controls {
  uint8_t motion, width, color, pulse, secondary;
  bool disableOverlay, disableDetail, reverseOverlay;
};
inline Direction reversed(Direction d) {
  switch(d) {
    case Direction::Forward: return Direction::Reverse;
    case Direction::Reverse: return Direction::Forward;
    case Direction::Outward: return Direction::Inward;
    case Direction::Inward: return Direction::Outward;
    default: return d;
  }
}
inline Scene preset(Effect effect,const Controls& c) {
  Scene s={};
  s.count=3;s.background=32;
  const uint8_t w=uint8_t(1u+c.width*31u/255u),half=uint8_t((w+1u)/2u),
                longer=uint8_t(w*2u),longGap=longer>63?63:longer,gap=uint8_t(w+2u),
                narrow=uint8_t(1u+w/3u),density=uint8_t(4u+w);
  const uint16_t first=uint16_t(c.motion)*24u,
                 second=uint16_t(c.secondary>31?31:c.secondary)*200u,
                 detail=uint16_t(c.secondary>31?31:c.secondary)*48u;
  const uint8_t slowColor=c.color/2u,slowPulse=c.pulse/2u;
  // Each literal is a complete layer (shape, direction, blend, color source,
  // width/gap, movement/color/pulse clocks, envelope, opacity, offsets, density).
  switch(effect) {
    case Ribbon:
      s.layers[0]={Pattern::Bands,Direction::Forward,Blend::Over,Source::Gradient,w,half,first,c.color,c.pulse,140,255,210,0,0,32,0};
      s.layers[1]={Pattern::Comet,Direction::Reverse,Blend::Add,Source::Gradient,half,gap,second,slowColor,slowPulse,100,255,180,64,128,160,0};
      s.layers[2]={Pattern::Spark,Direction::Forward,Blend::Screen,Source::Accent,1,gap,detail,0,slowPulse,120,255,190,81,0,64,density};
      break;
    case Skyline:
      s.layers[0]={Pattern::Pools,Direction::Forward,Blend::Over,Source::Main,w,half,uint16_t(first/4u),0,slowPulse,190,255,255,0,0,96,0};
      s.layers[1]={Pattern::Comet,Direction::Outward,Blend::Screen,Source::Gradient,half,gap,second,c.color,c.pulse,105,255,215,0,45,32,0};
      s.layers[2]={Pattern::Wave,Direction::Forward,Blend::Lighten,Source::Accent,longer,w,detail,0,slowPulse,90,255,100,128,0,200,0};
      break;
    case Aurora:
      s.background=48;
      s.layers[0]={Pattern::Wave,Direction::Forward,Blend::Over,Source::Gradient,longer,half,first,c.color,slowPulse,150,255,235,0,0,64,0};
      s.layers[1]={Pattern::Wave,Direction::Reverse,Blend::Screen,Source::Gradient,w,longGap,second,slowColor,c.pulse,100,255,190,76,128,140,0};
      s.layers[2]={Pattern::Pools,Direction::Forward,Blend::Add,Source::Accent,narrow,gap,detail,0,slowPulse,120,255,105,140,0,32,0};
      break;
    case Celebration:
      s.layers[0]={Pattern::Bands,Direction::Outward,Blend::Over,Source::Gradient,w,gap,first,c.color,c.pulse,90,255,205,0,25,20,0};
      s.layers[1]={Pattern::Comet,Direction::Inward,Blend::Add,Source::Accent,half,w,second,0,slowPulse,135,255,230,100,0,80,0};
      s.layers[2]={Pattern::Spark,Direction::Outward,Blend::Screen,Source::Main,1,half,detail,0,c.pulse,130,255,215,170,0,180,uint8_t(density*2u)};
      break;
    case EaveWash:
      s.background=80;
      s.layers[0]={Pattern::Pools,Direction::Forward,Blend::Over,Source::Gradient,longer,half,uint16_t(first/8u),slowColor,slowPulse,205,255,245,0,0,32,0};
      s.layers[1]={Pattern::Wave,Direction::Reverse,Blend::Screen,Source::Gradient,longer,longGap,uint16_t(second/4u),slowColor,slowPulse,135,255,125,96,96,128,0};
      s.layers[2]={Pattern::Pools,Direction::Forward,Blend::Lighten,Source::Accent,half,gap,detail,0,slowPulse,100,255,75,64,0,192,0};
      break;
    case PeakSweep:
      s.background=20;
      s.layers[0]={Pattern::Wave,Direction::Outward,Blend::Over,Source::Gradient,longer,longGap,first,c.color,slowPulse,160,255,240,0,0,40,0};
      s.layers[1]={Pattern::Comet,Direction::Outward,Blend::Add,Source::Accent,half,longGap,second,0,c.pulse,130,255,205,0,0,0,0};
      s.layers[2]={Pattern::Pools,Direction::Inward,Blend::Screen,Source::Gradient,w,gap,detail,slowColor,slowPulse,120,255,140,110,120,128,0};
      break;
    case PrismChase:
      s.background=12;
      s.layers[0]={Pattern::Bands,Direction::Forward,Blend::Over,Source::Gradient,w,w,first,c.color,c.pulse,190,255,255,0,0,32,0};
      s.layers[1]={Pattern::Bands,Direction::Reverse,Blend::Screen,Source::Gradient,half,longGap,second,c.color,slowPulse,155,255,190,128,128,160,0};
      s.layers[2]={Pattern::Comet,Direction::Forward,Blend::Add,Source::Accent,narrow,gap,detail,0,slowPulse,160,255,175,32,0,40,0};
      break;
    case Starfall:
      s.background=54;
      s.layers[0]={Pattern::Wave,Direction::Reverse,Blend::Over,Source::Gradient,longer,longGap,uint16_t(first/3u),slowColor,slowPulse,135,255,155,0,0,90,0};
      s.layers[1]={Pattern::Comet,Direction::Forward,Blend::Screen,Source::Gradient,narrow,longGap,second,c.color,slowPulse,140,255,230,128,96,0,0};
      s.layers[2]={Pattern::Spark,Direction::Forward,Blend::Add,Source::Accent,1,half,detail,0,slowPulse,150,255,230,44,0,72,uint8_t(3u+w/3u)};
      break;
    default: s.count=0;return s;
  }
  if(c.disableOverlay) s.layers[1].opacity=0;
  if(c.disableDetail) s.layers[2].opacity=0;
  if(c.reverseOverlay) s.layers[1].direction=reversed(s.layers[1].direction);
  return s;
}
static_assert(MaxLayers==4 && Ribbon==228 && End==232 && EaveWash==233 && RooflineEnd==237,"Layered engine ID contract");

} // namespace layered
} // namespace gd
