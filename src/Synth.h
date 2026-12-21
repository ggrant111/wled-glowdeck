#pragma once
// Built-in GlowDeck sounds and WAV clip parsing. Plain C++ with integer math only:
// it runs on the host tests and on chips without an FPU (ESP32-C3).
// Every sound here is an original synthesized tone sequence, not a recording.
#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <math.h>

namespace gd {

struct Synth {
  static constexpr uint32_t rate=22050;
  enum Wave : uint8_t { Rest, Sine, Square, Saw, Brass, Noise, Bell };
  enum Shape : uint8_t { Flat, Decay, Swell };
  // One step of a sound. f2 adds a second voice (a chord). mod is a vibrato depth in
  // 1/256 of the pitch, or with bit 7 set, a tremolo depth in 1/128 of the level.
  struct Step { uint16_t f0, f1, ms; uint8_t wave, level, shape, f2ratio, rateHz, mod, soft; };
  // Levels: bright steady tones (whistle, siren, chimes) sit lower than the horns. They sound
  // as loud, and they draw the most current from a small amplifier.
  // Sound ids are stored in NVS and used by web/sports.htm: append only.
  enum Id : uint8_t { Off, Horn, AirHorn, Whistle, Buzzer, Chime, Fanfare, Womp, Crowd, Siren, Bells, count };

  static const Step* steps(uint8_t id, uint8_t& n) {
    // f2ratio: second voice at f*ratio/64 (0 = none). soft: one-pole low-pass shift.
    static const Step horn[]={
      {185,185,2800,Brass,255,Flat,80,5,3,2}};
    static const Step air[]={
      {440,440,320,Brass,230,Flat,80,0,0,1},{0,0,110,Rest,0,Flat,0,0,0,0},
      {440,440,320,Brass,230,Flat,80,0,0,1},{0,0,110,Rest,0,Flat,0,0,0,0},
      {440,440,950,Brass,240,Flat,80,0,0,1}};
    static const Step whistle[]={
      {2900,2900,240,Sine,150,Flat,0,28,0x80|90,0},{0,0,90,Rest,0,Flat,0,0,0,0},
      {2900,2850,900,Sine,155,Flat,0,30,0x80|100,0}};
    static const Step buzzer[]={
      {118,118,1700,Square,190,Flat,97,0,0,1}};
    static const Step chime[]={
      {659,659,750,Bell,200,Decay,0,0,0,0},{523,523,1500,Bell,200,Decay,0,0,0,0}};
    static const Step fanfare[]={
      {523,523,150,Brass,220,Flat,0,0,0,1},{0,0,25,Rest,0,Flat,0,0,0,0},
      {659,659,150,Brass,220,Flat,0,0,0,1},{0,0,25,Rest,0,Flat,0,0,0,0},
      {784,784,150,Brass,230,Flat,0,0,0,1},{0,0,25,Rest,0,Flat,0,0,0,0},
      {1047,1047,1100,Brass,240,Flat,0,6,5,1}};
    static const Step womp[]={
      {196,196,380,Brass,230,Flat,0,0,0,2},{0,0,40,Rest,0,Flat,0,0,0,0},
      {185,185,380,Brass,230,Flat,0,0,0,2},{0,0,40,Rest,0,Flat,0,0,0,0},
      {175,175,380,Brass,230,Flat,0,0,0,2},{0,0,40,Rest,0,Flat,0,0,0,0},
      {165,150,1400,Brass,235,Flat,0,6,9,2}};
    static const Step crowd[]={
      {1,1,3200,Noise,230,Swell,0,7,0x80|40,3}};
    static const Step siren[]={
      {600,1200,450,Sine,165,Flat,128,0,0,0},{1200,600,450,Sine,165,Flat,128,0,0,0},
      {600,1200,450,Sine,165,Flat,128,0,0,0},{1200,600,450,Sine,165,Flat,128,0,0,0}};
    static const Step bells[]={
      {880,880,280,Bell,185,Decay,0,0,0,0},{880,880,280,Bell,185,Decay,0,0,0,0},
      {880,880,900,Bell,190,Decay,0,0,0,0}};
    #define GD_STEPS(a) n=uint8_t(sizeof(a)/sizeof(a[0])); return a
    switch(id) {
      case Horn: GD_STEPS(horn);
      case AirHorn: GD_STEPS(air);
      case Whistle: GD_STEPS(whistle);
      case Buzzer: GD_STEPS(buzzer);
      case Chime: GD_STEPS(chime);
      case Fanfare: GD_STEPS(fanfare);
      case Womp: GD_STEPS(womp);
      case Crowd: GD_STEPS(crowd);
      case Siren: GD_STEPS(siren);
      case Bells: GD_STEPS(bells);
      default: n=0; return nullptr;
    }
    #undef GD_STEPS
  }

  // Q15 gain for a volume of 0..100, on a squared curve that sounds even.
  static int32_t gain(uint8_t volume) {
    if(volume>100)volume=100;
    return int32_t(volume)*volume*32767/10000;
  }

  bool start(uint8_t id, uint8_t volume) {
    list=steps(id,steps_);
    index=0; total=0;
    level=gain(volume);
    if(!list || !level){list=nullptr;return false;}
    begin();
    return true;
  }
  bool active() const { return list!=nullptr; }
  void stop() { list=nullptr; }

  // Fills up to n mono samples. Returns how many were written, 0 at the end.
  size_t render(int16_t* out, size_t n) {
    size_t done=0;
    while(done<n && list) {
      if(pos>=len) {
        if(++index>=steps_){list=nullptr;break;}
        begin();
        continue;
      }
      out[done++]=sample();
      ++pos; ++total;
    }
    return done;
  }
  uint32_t played() const { return total; }

  // Total length of a sound in samples (for tests and the UI).
  static uint32_t length(uint8_t id) {
    uint8_t n; const Step* s=steps(id,n);
    uint32_t sum=0;
    for(uint8_t i=0;i<n;++i)sum+=uint32_t(s[i].ms)*rate/1000;
    return sum;
  }

private:
  const Step* list=nullptr;
  uint8_t steps_=0, index=0;
  uint32_t pos=0, len=0, total=0;
  uint32_t phase=0, phase2=0, lfo=0, noise=0x12345678;
  int32_t level=0, smooth=0, env=0;

  static int16_t sine(uint32_t p) {
    static int16_t table[256];
    static bool ready=false;
    if(!ready) {
      for(int i=0;i<256;++i)table[i]=int16_t(lroundf(32767.0f*sinf(float(i)*6.2831853f/256.0f)));
      ready=true;
    }
    // Linear interpolation between table entries keeps high tones clean.
    const uint32_t i=p>>24, f=(p>>8)&0xFFFF;
    const int32_t a=table[i], b=table[(i+1)&255];
    return int16_t(a+((b-a)*int32_t(f>>1)>>15));
  }
  static uint32_t increment(uint32_t hz) { return uint32_t((uint64_t(hz)<<32)/rate); }

  void begin() {
    const Step& s=list[index];
    len=uint32_t(s.ms)*rate/1000;
    pos=0;
    env=1<<24;
    // Each step starts its voices fresh, so a new note has a clean attack.
    phase=phase2=0;
  }
  int32_t voice(uint8_t wave, uint32_t p) {
    switch(wave) {
      case Sine: return sine(p);
      case Square: return p&0x80000000u ? -22000 : 22000;
      case Saw: return int32_t(p>>16)-32768;
      case Brass: {
        // A saw with its fundamental pushed up: bright but less buzzy than a pure saw.
        const int32_t saw=int32_t(p>>16)-32768;
        return (saw*3+sine(p)*2)/5;
      }
      case Noise: {
        noise^=noise<<13; noise^=noise>>17; noise^=noise<<5;
        return int32_t(int16_t(noise>>16));
      }
      case Bell: return (sine(p)*3 + sine(p*2+(p>>2))*1)/4; // partial near 2.25x
      default: return 0;
    }
  }
  int16_t sample() {
    const Step& s=list[index];
    if(s.wave==Rest){smooth=0;return 0;}
    // Pitch glides linearly from f0 to f1 across the step.
    const uint32_t hz=s.f0+uint32_t(int32_t(s.f1-s.f0)*int32_t(pos)/int32_t(len));
    uint32_t inc=increment(hz);
    int32_t lf=0;
    if(s.rateHz) { lfo+=increment(s.rateHz); lf=sine(lfo); }
    if(s.mod && !(s.mod&0x80))inc+=int32_t((int64_t(inc)*s.mod*lf)>>23);
    phase+=inc;
    int32_t v=voice(s.wave,phase);
    if(s.f2ratio) {
      phase2+=uint32_t(uint64_t(inc)*s.f2ratio/64);
      v=(v+voice(s.wave,phase2))/2;
    }
    if(s.soft) { smooth+=(v-smooth)>>s.soft; v=smooth; }
    if(s.mod&0x80) {
      const int32_t depth=s.mod&0x7F; // tremolo: lf -32767..32767
      v=int32_t(int64_t(v)*(128*32768-depth*(32767-lf)/2)/(128*32768));
    }
    // Envelope: 6 ms ramps at both ends avoid clicks; Decay rings out, Swell rises and falls.
    const uint32_t ramp=rate*6/1000;
    int32_t a=256;
    if(pos<ramp)a=int32_t(pos*256/ramp);
    if(len-pos<ramp)a=a*int32_t(len-pos)/int32_t(ramp);
    if(s.shape==Decay) {
      env-=int32_t(int64_t(env)*5/len); // about e^-5 over the step
      a=int32_t(int64_t(a)*env>>24);
    } else if(s.shape==Swell) {
      const uint32_t half=len/2;
      a=a*int32_t(pos<half?pos:len-pos)/int32_t(half?half:1);
    }
    int64_t out=int64_t(v)*a/256*s.level/255*level>>15;
    if(out>32767)out=32767;
    if(out<-32768)out=-32768;
    return int16_t(out);
  }
};

// A 16-bit PCM WAV clip. The Sports page converts uploads to mono 16-bit.
struct Wav {
  static constexpr size_t nameSize=25; // 24 characters and the terminator
  uint32_t rate=0, offset=0, bytes=0;
  uint8_t channels=0;
  char name[nameSize]={}; // the sound's name from a LIST/INFO INAM chunk, if any
  uint32_t ms() const { return channels && rate ? uint32_t(uint64_t(bytes)/(2u*channels)*1000/rate) : 0; }
  // Reads the header from the first bytes of the file (the data chunk may follow a few
  // optional chunks such as LIST).
  bool parse(const uint8_t* b, size_t n) {
    auto u32=[&](size_t i){return uint32_t(b[i])|uint32_t(b[i+1])<<8|uint32_t(b[i+2])<<16|uint32_t(b[i+3])<<24;};
    auto u16=[&](size_t i){return uint16_t(b[i]|b[i+1]<<8);};
    if(n<12 || memcmp(b,"RIFF",4) || memcmp(b+8,"WAVE",4))return false;
    bool fmt=false;
    name[0]=0;
    size_t i=12;
    while(i+8<=n) {
      const uint32_t size=u32(i+4);
      if(!memcmp(b+i,"fmt ",4)) {
        if(size<16 || i+8+16>n)return false;
        if(u16(i+8)!=1 || u16(i+22)!=16)return false; // PCM, 16-bit
        channels=uint8_t(u16(i+10));
        rate=u32(i+12);
        if(channels<1 || channels>2 || rate<8000 || rate>48000)return false;
        fmt=true;
      } else if(!memcmp(b+i,"LIST",4) && i+12<=n && !memcmp(b+i+8,"INFO",4)) {
        // Sub-chunks: the page writes INAM with the name the user gave the sound.
        for(size_t k=i+12; k+8<=i+8+size && k+8<=n; ) {
          const uint32_t len=u32(k+4);
          if(!memcmp(b+k,"INAM",4)) {
            size_t c=0;
            while(c<len && c<nameSize-1 && k+8+c<n && b[k+8+c]) { name[c]=char(b[k+8+c]); ++c; }
            name[c]=0;
          }
          k+=8+len+(len&1);
        }
      } else if(!memcmp(b+i,"data",4)) {
        if(!fmt)return false;
        offset=uint32_t(i+8);
        bytes=size&~uint32_t(channels*2-1);
        return bytes>0;
      }
      i+=8+size+(size&1);
    }
    return false;
  }
};

} // namespace gd
