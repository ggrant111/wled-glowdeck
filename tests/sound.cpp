// Built-in sounds and WAV parsing. Set GD_SOUND_DUMP=<dir> to also write each
// built-in sound as a WAV file to listen to.
#include "../src/Synth.h"
#include <cassert>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>

using gd::Synth;
using gd::Wav;

static std::vector<int16_t> render(uint8_t id, uint8_t volume) {
  Synth s;
  std::vector<int16_t> out;
  if(!s.start(id,volume))return out;
  int16_t buf[256];
  size_t n;
  while((n=s.render(buf,256))>0)out.insert(out.end(),buf,buf+n);
  assert(!s.active() && s.played()==out.size());
  return out;
}
static int peak(const std::vector<int16_t>& v) {
  int p=0;
  for(auto x:v)p=std::max(p,std::abs(int(x)));
  return p;
}
static std::vector<uint8_t> header(uint16_t format, uint16_t channels, uint32_t rate, uint16_t bits,
                                   uint32_t bytes, bool list=false) {
  std::vector<uint8_t> h;
  auto put=[&](const char* s){h.insert(h.end(),s,s+4);};
  auto u32=[&](uint32_t v){for(int i=0;i<4;++i)h.push_back(uint8_t(v>>(8*i)));};
  auto u16=[&](uint16_t v){h.push_back(uint8_t(v));h.push_back(uint8_t(v>>8));};
  put("RIFF"); u32(36+bytes+(list?14:0)); put("WAVE");
  put("fmt "); u32(16); u16(format); u16(channels); u32(rate); u32(rate*channels*bits/8);
  u16(uint16_t(channels*bits/8)); u16(bits);
  if(list){put("LIST"); u32(5); h.insert(h.end(),{'I','N','F','O','x'}); h.push_back(0);}
  put("data"); u32(bytes);
  return h;
}
static void dump(const char* dir, uint8_t id, const std::vector<int16_t>& v) {
  std::string path=std::string(dir)+"/sound"+std::to_string(id)+".wav";
  FILE* f=fopen(path.c_str(),"wb");
  assert(f);
  auto h=header(1,1,Synth::rate,16,uint32_t(v.size()*2));
  fwrite(h.data(),1,h.size(),f);
  fwrite(v.data(),2,v.size(),f);
  fclose(f);
}

int main() {
  const char* dir=getenv("GD_SOUND_DUMP");
  assert(!Synth().start(Synth::Off,100) && !Synth().start(Synth::count,100));
  assert(!Synth().start(Synth::Horn,0)); // volume 0 is silent: nothing to play
  assert(Synth::gain(0)==0 && Synth::gain(100)==32767 && Synth::gain(200)==32767);
  assert(Synth::gain(50)>8000 && Synth::gain(50)<8300);
  for(uint8_t id=1;id<Synth::count;++id) {
    auto loud=render(id,100);
    // Every sound is short enough not to talk over the next event, and long enough to notice.
    assert(loud.size()==Synth::length(id));
    assert(loud.size()>Synth::rate/2 && loud.size()<Synth::rate*4);
    // Clearly audible at full volume without clipping, and quiet at both ends (no clicks).
    const int p=peak(loud);
    assert(p>9000 && p<32767);
    assert(std::abs(int(loud.front()))<1500 && std::abs(int(loud.back()))<1500);
    // Lower volumes scale down on the squared curve, and rendering is repeatable.
    const int half=peak(render(id,50));
    assert(half>p/5 && half<p/3);
    assert(render(id,100)==loud);
    if(dir)dump(dir,id,loud);
  }

  Wav w;
  auto h=header(1,1,22050,16,4410);
  assert(w.parse(h.data(),h.size()) && w.offset==44 && w.bytes==4410 && w.rate==22050 && w.channels==1);
  h=header(1,2,44100,16,4410,true); // stereo, with a LIST chunk first; bytes round to frames
  assert(w.parse(h.data(),h.size()) && w.offset==58 && w.bytes==4408 && w.channels==2);
  assert(!w.name[0] && w.ms()==24); // 1102 stereo frames at 44.1 kHz
  {
    // The page names each uploaded sound in LIST/INFO/INAM; names are cut to 24 characters.
    std::vector<uint8_t> named={'R','I','F','F',0,0,0,0,'W','A','V','E','f','m','t',' ',16,0,0,0,1,0,1,0,0x22,0x56,0,0,0x44,0xAC,0,0,2,0,16,0};
    const std::string n="Hockey goal horn from my seats!!";
    const uint32_t len=uint32_t(n.size()+1);
    auto u32=[&](uint32_t v){for(int i=0;i<4;++i)named.push_back(uint8_t(v>>(8*i)));};
    named.insert(named.end(),{'L','I','S','T'}); u32(4+8+len+(len&1));
    named.insert(named.end(),{'I','N','F','O','I','N','A','M'}); u32(len);
    named.insert(named.end(),n.begin(),n.end()); named.push_back(0); if(len&1)named.push_back(0);
    named.insert(named.end(),{'d','a','t','a'}); u32(44100);
    assert(w.parse(named.data(),named.size()) && std::string(w.name)=="Hockey goal horn from my" && w.ms()==1000);
  }
  h=header(1,1,22050,8,4410);
  assert(!w.parse(h.data(),h.size()));          // 8-bit
  h=header(3,1,22050,16,4410);
  assert(!w.parse(h.data(),h.size()));          // float
  h=header(1,1,4000,16,4410);
  assert(!w.parse(h.data(),h.size()));          // rate out of range
  h=header(1,1,22050,16,0);
  assert(!w.parse(h.data(),h.size()));          // empty
  h=header(1,1,22050,16,4410);
  assert(!w.parse(h.data(),30));                // truncated before data
  h[0]='X';
  assert(!w.parse(h.data(),h.size()));
  std::cout<<"GlowDeck sound tests passed ("<<int(Synth::count)-1<<" built-in sounds)\n";
}
