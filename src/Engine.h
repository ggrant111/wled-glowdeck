#pragma once
#include "Game.h"

namespace gd {
// Firmware and web/sports.htm share this order. None is also a restore request.
enum Effect : uint8_t {
  Before, Start, Goal, Against, Advantage, Shorthanded, Break, Period,
  Overtime, Shootout, Win, Loss, None, Matchup
};
inline const char* nameOf(Effect k) {
  static const char* const keys[] = {"pregame","start","goal","against","power","kill",
    "intermission","period","overtime","shootout","win","loss",""};
  return k==Matchup?"matchup":keys[k];
}
inline bool due(uint32_t now, uint32_t when) { return int32_t(now-when)>=0; }
inline bool scoring(Effect k) { return k==Goal || k==Against; }

// The NHL clock pauses on stoppages. Only use it to corroborate a change,
// never turn an advertised number of penalty seconds into a wall-clock timer.
class AdvantageWatch {
  Strength side = Even;
  uint8_t period = 0;
  int16_t expiry = -1;
  bool pending = false;
  uint32_t candidate = 0, verified = 0;
public:
  Strength observe(const Game& g, uint32_t now, bool ppGoal) {
    if(g.phase!=Live || g.inter || g.so) { *this=AdvantageWatch(); return Even; }
    if(g.strength==Power || g.strength==Kill) {
      if(period!=g.period || side!=g.strength) expiry=-1;
      period=g.period;
      side=g.strength;
      pending=false;
      verified=now;
      if(g.seconds>=0 && g.ppSeconds>0) expiry=g.seconds-g.ppSeconds;
    } else if(side!=Even) {
      // A TV timeout may remove the situation object for several samples.
      // Don't let silence beat a known, unexpired game-clock deadline.
      const bool early=g.inferredEven && period==g.period && expiry>=0 && g.seconds>expiry;
      if(g.strength==Even && (!early || ppGoal)) {
        if(ppGoal || (period==g.period && expiry>=0 && g.seconds>=0 && g.seconds<=expiry)
           || (pending && now-candidate>=10000)) {
          *this=AdvantageWatch();
        } else if(!pending) { pending=true; candidate=now; }
      } else pending=false;
      if(now-verified>=120000) *this=AdvantageWatch();
    }
    return side;
  }
};

// Each observation produces at most one batch. The eventual baseline and
// celebration travel together even if the broadcast is three minutes behind.
class Engine {
  struct Change { uint32_t at; Effect base, pulse, after; };
  static constexpr uint8_t capacity=32;
  Change queue[capacity];
  uint8_t count=0;
  Game prior;
  Strength settled=Even;
  AdvantageWatch watch;
  uint32_t lastSeen=0, until=0;
  Effect projected=None, base=None, pulse=None, after=None;
  void overlay(Effect k,uint32_t now) {
    static const uint8_t seconds[]={0,10,12,5,0,0,0,8,15,12,25,10,0};
    pulse=k;
    until=now+uint32_t(seconds[k])*1000;
  }
  void push(uint32_t at,Effect next,Effect fx=None,Effect then=None) {
    if(next==projected && fx==None)return;
    // Defensive bound for manually accelerated refreshes. Keep the latest state.
    if(count==capacity) count=0;
    queue[count++]={at,next,fx,then};
    projected=next;
  }
public:
  uint8_t pending() const { return count; }
  Effect held() const { return base; }
  Effect visible() const { return pulse==None?base:pulse; }
  Strength strength() const { return settled; }
  void reset() { *this=Engine(); }

  void observe(const Game& g,uint32_t now,uint8_t delay,bool colors=false) {
    const bool related=g.id && prior.id==g.id;
    const bool fresh=related && prior.phase!=Unknown && now-lastSeen<120000;
    if(!fresh) {
      if(prior.id && !related) reset();
      watch=AdvantageWatch();
    }
    Effect fx=None, result=None;
    bool own=false,other=false;
    if(fresh && g.phase==Live) {
      if(prior.phase!=Live)fx=Start;
      else if(g.so && !prior.so)fx=Shootout;
      else if(g.ot && !prior.ot)fx=Overtime;
      else if(!g.inter && (prior.inter || g.period>prior.period))fx=Period;
    }
    if(fresh && prior.phase==Live && (g.phase==Live || g.phase==Final) &&
       !prior.so && !g.so && prior.awayScore>=0 && prior.homeScore>=0) {
      int h=g.homeScore-prior.homeScore, a=g.awayScore-prior.awayScore;
      if(h<0 || a<0) {
        // Keep queued strength transitions even when the NHL overturns a goal.
        for(uint8_t i=0;i<count;i++) if(scoring(queue[i].pulse))queue[i].pulse=None;
      } else {
        own=g.isHome?(h>0 && !a):(a>0 && !h);
        other=g.isHome?(a>0 && !h):(h>0 && !a);
        if(own || other)fx=own?Goal:Against;
      }
    }
    if(fresh && prior.phase==Live && g.phase==Final && g.homeScore!=g.awayScore) {
      result=((g.homeScore>g.awayScore)==g.isHome)?Win:Loss;
      if(!scoring(fx)){fx=result; result=None;}
    }
    settled=watch.observe(g,now,(own && settled==Power)||(other && settled==Kill));
    const Effect next=g.phase==Pregame?Before:g.phase!=Live?None:g.inter?Break:
        settled==Power?Advantage:settled==Kill?Shorthanded:colors?Matchup:None;
    push(now+uint32_t(delay)*1000,next,fx,result);
    prior=g;
    lastSeen=now;
  }

  // A bounded outage relinquishes the lamps. Never replay missed goals when
  // reconnecting. Delay the release like other strength changes.
  void tick(uint32_t now,uint8_t delay) {
    if(prior.id && now-lastSeen>=120000 && (prior.phase==Live || prior.phase==Pregame)) {
      push(now+uint32_t(delay)*1000,None);
      // Preserve the ID so a different game discards pending TV-delayed
      // events. Mark this sample stale even if millis() wraps before recovery.
      prior.phase=Unknown;
      watch=AdvantageWatch();
      settled=Even;
    }
    while(count && due(now,queue[0].at)) {
      const Change c=queue[0];
      --count;
      for(uint8_t i=0;i<count;i++)queue[i]=queue[i+1];
      const bool changed=base!=c.base;
      base=c.base;
      if(c.pulse!=None) {
        overlay(c.pulse,now);
        after=c.after;
      } else if(changed && !scoring(pulse)) {
        pulse=after=None;
      }
    }
    if(pulse!=None && due(now,until)){
      overlay(after,now);
      after=None;
    }
  }
};
} // namespace gd
