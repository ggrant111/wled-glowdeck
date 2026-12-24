#include "../src/SonicBoom.h"
#include <cassert>
#include <cstdio>
#include <initializer_list>
using namespace gd::boom;
int main(){
  const Controls normal={128,150,70,170,false,true},center={128,255,0,0,true,false},plain={0,0,255,255,false,false},fast={255,255,255,255,true,true};
  const uint32_t cycle=cycleMs(128);
  // The rocket only moves forward, reaches the burst, and nothing else is lit meanwhile.
  uint32_t last=0;
  for(uint32_t ms=0;ms<cycle*22/100;ms+=20){const Frame f=frame(normal,ms,250);assert(f.flying&&!f.count&&f.rocket>=last&&f.rocket<=f.burst);last=f.rocket;}
  assert(frame(normal,0,250).burst-last<2500);
  // Waves spread outward, follow one another, and are gone before the next launch.
  uint32_t radius=0;unsigned most=0;
  for(uint32_t ms=cycle*23/100;ms<cycle*66/100;ms+=20){const Frame f=frame(normal,ms,250);assert(!f.flying&&f.count&&f.waves[0].radius>=radius);radius=f.waves[0].radius;
    for(unsigned k=1;k<f.count;k++)assert(f.waves[k].radius<f.waves[k-1].radius);
    if(f.count>most)most=f.count;}
  assert(most==4&&radius>40000&&!frame(normal,cycle-1,250).count&&!frame(fast,cycleMs(255)-1,250).count);
  // Centered bursts are symmetrical; other bursts move around; both ends alternate.
  for(unsigned n:{2u,17u,18u,250u,1555u})for(uint32_t ms:{1700u,2500u,3600u,5000u}){const Frame f=frame(center,ms,n);
    unsigned off=0; // rounding may put a wave's sharp front one LED further on one side
    for(unsigned i=0;i<n;i++){const int a=sample(f,i,n).level,b=sample(f,n-1-i,n).level;off+=a-b>13||b-a>13;}
    assert(off<=f.count*4u);}
  assert(frame(normal,0,250).burst!=frame(normal,cycle,250).burst);
  assert(!frame(normal,0,250).mirror&&frame(normal,cycle,250).mirror&&!frame(center,cycle,250).mirror);
  assert(frame(normal,100,250,1).rocket!=frame(normal,100,250,0).rocket);
  // Every length and extreme clock stays in range, and Flash 0 means no flash.
  for(unsigned n:{1u,2u,3u,1555u})for(uint32_t ms:{0u,1700u,0xffffffffu}){const Frame f=frame(fast,ms,n,63);for(unsigned i=0;i<n;i++)sample(f,i,n);assert(!sample(f,n,n).level);}
  for(uint32_t ms=0;ms<cycle;ms+=10)assert(!frame(center,ms,250).flash);
  // Shared with the browser preview in tests/preview.cjs.
  uint32_t hash=2166136261u;
  for(auto c:{normal,center,plain,fast})for(unsigned n:{21u,250u})for(uint32_t ms:{0u,900u,1650u,2400u,3500u,999999u,0xfffffu})for(unsigned i=0;i<n;i++){
    const Sample s=sample(frame(c,ms,n),i,n);
    for(uint8_t v:{s.color,s.level,s.white,uint8_t(s.rocket)})hash=(hash^v)*16777619u;
  }
  printf("Sonic boom parity=%08x\n",hash);
  assert(hash==0x5f486b8du);
}
