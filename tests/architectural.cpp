#include "../src/ArchitecturalFX.h"
#include <assert.h>
#include <cstdio>
#include <initializer_list>
using namespace gd::architecture;

int main() {
  const Controls standard={88,48,56,48,0};
  assert(Accent==223 && End==228);
  const Frame zero=frame(standard,0), next=frame(standard,400);
  assert(zero.width==6*256 && zero.period==12*256);
  assert(zero.motion==0 && next.motion>0);
  assert(sample(Accent,0,20,zero).level>0);
  assert(sample(Accent,6,20,zero).level==0);
  assert(sample(Accent,4,20,zero).level==sample(Accent,4,20,next).level);
  assert(sample(Bands,0,20,zero).level!=sample(Bands,0,20,next).level);
  assert(sample(Comet,0,20,zero).level<sample(Comet,5,20,zero).level);
  for(unsigned n: {1u,2u,17u,18u,998u,1556u}) {
    for(unsigned i=0;i<n;++i) {
      auto a=sample(Gable,i,n,next),b=sample(Gable,n-1-i,n,next);
      assert(a.color==b.color && a.level==b.level);
    }
  }
  assert(sample(Aurora,0,0,zero).level==0);
  assert(sample(Bands,20,20,zero).level==0);
  const Controls stopped={0,0,0,255,0};
  const auto still=frame(stopped,0xffffffffu);
  assert(still.motion==0 && still.period==256);
  assert(sample(Bands,1555,1556,still).level==255);
  const Controls max={255,255,255,255,31};
  auto last=frame(max,0xffffffffu);
  assert(last.period==63*256 && last.background==255);
  // Stable cross-language fixture: hash the raw sample bytes rather than approximate RGB colors.
  uint32_t hash=2166136261u;
  const Controls variants[]={standard,stopped,max,{25,216,49,77,12}};
  for(auto c:variants)for(unsigned id=Accent;id<End;id++)for(uint32_t ms:{0u,400u,1000u,999999u,0xffffffffu})
    for(unsigned i=0;i<21u;i++){
      auto s=sample(Effect(id),i,21,frame(c,ms));
      hash=(hash^s.color)*16777619u;hash=(hash^s.level)*16777619u;
    }
  assert(hash==0xd387ca51u);
  printf("Architectural samples verified; parity hash %08x\n",hash);
}
