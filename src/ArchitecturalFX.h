#pragma once
// Original GlowDeck 1D architectural renderer. No controller-specific scene data,
// dynamic allocation, network access or hardware dependencies.
#include <stdint.h>

namespace gd {
namespace architecture {
enum Effect : uint8_t { Accent=223, Bands, Comet, Gable, Aurora, End };
struct Controls {
  uint8_t speed, width, spacing, background, drift; // drift: 0..31
};
struct Frame {
  uint32_t motion;   // Q8 pixels
  uint16_t width, period;
  uint8_t colorPhase, background;
};
struct Sample { uint8_t color, level; };
inline Frame frame(const Controls& c, uint32_t ms) {
  const uint16_t width=uint16_t(1+c.width*31u/255u)*256u;
  const uint16_t gap=uint16_t(c.spacing*31u/255u)*256u;
  return {uint32_t(uint64_t(ms)*c.speed*32u/1000u), width, uint16_t(width+gap),
          uint8_t(uint64_t(ms)*(c.drift>31?31:c.drift)/100u), c.background};
}
inline uint8_t triangle(uint8_t p) {
  return p<128 ? uint8_t(p*2u) : uint8_t((255u-p)*2u);
}
inline Sample sample(Effect effect, uint16_t i, uint16_t length, const Frame& f) {
  if (!length || i>=length || !f.period || !f.width) return {0,0};
  // Gable is symmetric about the logical segment center (odd and even lengths).
  uint32_t pos=i;
  // Even lengths need two equal center pixels; avoid unsigned underflow.
  if(effect==Gable) {
    const uint32_t twice=uint32_t(i)*2u;
    const uint32_t center=length-1u;
    pos=(twice>center?twice-center:center-twice)/2u;
  }
  const uint32_t q=pos*256u;
  const uint32_t movement=effect==Accent?0u:f.motion%f.period;
  const uint16_t phase=uint16_t((q+f.period-movement)%f.period);
  const uint8_t hue=uint8_t(phase*255u/f.period+f.colorPhase+
                            (q/f.period)*73u);
  uint8_t level=0;
  switch(effect) {
    case Accent: level=phase<f.width ? uint8_t(128u+triangle(uint8_t(phase*256u/f.width))/2u) : 0; break;
    case Bands: level=phase<f.width ? 255 : 0; break;
    case Comet: level=phase<f.width ? uint8_t(1u+phase*254u/f.width) : 0; break;
    case Gable: level=phase<f.width ? uint8_t(255u-phase*254u/f.width) : 0; break;
    case Aurora: {
      const uint8_t a=triangle(uint8_t(phase*256u/f.period));
      const uint8_t b=triangle(uint8_t(((q+f.motion/2u)%(2u*f.period))*128u/f.period));
      level=uint8_t((2u*a+b)/3u);
      break;
    }
    default: return {0,0};
  }
  return {hue,level};
}
} // namespace architecture
} // namespace gd
