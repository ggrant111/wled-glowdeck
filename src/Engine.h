#pragma once
#include "Game.h"
#include "Leagues.h"

namespace gd {
// Firmware and web/sports.htm share this order. None is also a restore request.
// Other sports reuse the slots: Goal is a touchdown, run or scoring run,
// Advantage/Shorthanded are red zone, runners in scoring position or crunch
// time, and Shootout is a field goal (football) or taking the lead.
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
inline bool scoring(Effect k) { return k==Goal || k==Against || k==Shootout; }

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
  // them: the event belongs to the other club. Only set when both teams are celebrated.
  struct Cue { Effect fx; bool them; };
  struct Change { uint32_t at; Cue base, pulse, after; };
  static constexpr uint8_t capacity=32;
  Change queue[capacity];
  uint8_t count=0;
  Game prior;
  Strength settled=Even;
  AdvantageWatch watch;
  uint32_t lastSeen=0, until=0;
  int16_t runFor=0, runAgainst=0; // basketball points since the other side last scored
  Cue projected={None,false}, base={None,false}, pulse={None,false}, after={None,false};
  void overlay(Cue k,uint32_t now) {
    static const uint8_t seconds[]={0,10,12,5,0,0,0,8,15,12,25,10,0};
    pulse=k;
    until=now+uint32_t(seconds[k.fx])*1000;
  }
  void push(uint32_t at,Cue next,Cue fx=Cue{None,false},Cue then=Cue{None,false}) {
    if(next.fx==projected.fx && next.them==projected.them && fx.fx==None)return;
    // Defensive bound for manually accelerated refreshes. Keep the latest state.
    if(count==capacity) count=0;
    queue[count++]={at,next,fx,then};
    projected=next;
  }
public:
  // Score changes between two samples. Polls are 10 s apart, so a delta is
  // usually one play: 6-8 is a touchdown, 2-3 a field goal or safety.
  Effect score(Kind kind,int mine,int theirs,Effect fx) {
    if(kind==Football) {
      if(mine>=6)return Goal;
      if(mine>=2)return Shootout;
      if(theirs>=2 && mine<=0)return Against;
      return fx;
    }
    if(kind==Baseball) {
      if(mine>0)return Goal;
      if(theirs>0)return Against;
      return fx;
    }
    // Basketball: celebrate 8-0 runs, not every basket.
    if(mine>0 && theirs>0){runFor=runAgainst=0;return fx;}
    if(mine>0){runAgainst=0;const bool crossed=runFor<8 && runFor+mine>=8;runFor+=mine;if(crossed)return Goal;}
    if(theirs>0){runFor=0;const bool crossed=runAgainst<8 && runAgainst+theirs>=8;runAgainst+=theirs;if(crossed)return Against;}
    return fx;
  }
  uint8_t pending() const { return count; }
  Effect held() const { return base.fx; }
  Effect visible() const { return pulse.fx==None?base.fx:pulse.fx; }
  bool theirs() const { return pulse.fx==None?base.them:pulse.them; }
  Strength strength() const { return settled; }
  void reset() { *this=Engine(); }
  // A different team is celebrated from now on. Events still waiting for the TV delay were
  // recorded for the previous choice, so drop them. The next sample sets the game state again.
  void retarget(bool colors) {
    const Cue none={None,false}, calm={colors?Matchup:None,false};
    auto plain=[&](Cue& c){if(c.fx==Advantage || c.fx==Shorthanded)c=calm;};
    for(uint8_t i=0;i<count;i++){plain(queue[i].base);queue[i].pulse=queue[i].after=none;}
    plain(base);plain(projected);
    pulse=after=none;
    watch=AdvantageWatch();
    settled=Even;
    runFor=runAgainst=0;
  }

  void observe(const Game& g,uint32_t now,uint8_t delay,bool colors=false,Kind kind=Hockey,bool both=false) {
    const bool related=g.id && prior.id==g.id;
    const bool fresh=related && prior.phase!=Unknown && now-lastSeen<120000;
    if(!fresh) {
      if(prior.id && !related) reset();
      watch=AdvantageWatch();
    }
    Effect fx=None, result=None;
    bool own=false,other=false,them=false;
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
        for(uint8_t i=0;i<count;i++) if(scoring(queue[i].pulse.fx))queue[i].pulse=Cue{None,false};
      } else {
        own=g.isHome?(h>0 && !a):(a>0 && !h);
        other=g.isHome?(a>0 && !h):(h>0 && !a);
        if(kind==Hockey) {
          if(own || other)fx=own?Goal:Against;
        } else {
          const int mine=g.isHome?h:a, theirs=g.isHome?a:h;
          fx=score(kind,mine,theirs,fx);
          // Taking the lead outranks a plain basket or run, not a touchdown.
          const int before=g.isHome?prior.homeScore-prior.awayScore:prior.awayScore-prior.homeScore;
          const int after=g.isHome?g.homeScore-g.awayScore:g.awayScore-g.homeScore;
          if(kind!=Football && before<=0 && after>0 && fx!=Against)fx=Shootout;
          else if(both && kind!=Football && before>=0 && after<0){fx=Shootout;them=true;}
          else if(both && fx==Against && kind==Football && theirs<6){fx=Shootout;them=true;}
        }
        // Celebrating both teams: the other club's score is a score too.
        if(both && fx==Against){fx=Goal;them=true;}
      }
    }
    bool themResult=false;
    if(fresh && prior.phase==Live && g.phase==Final && g.homeScore!=g.awayScore) {
      result=((g.homeScore>g.awayScore)==g.isHome)?Win:Loss;
      if(both && result==Loss){result=Win;themResult=true;}
      if(!scoring(fx)){fx=result; them=themResult; result=None; themResult=false;}
    }
    if(kind==Hockey)settled=watch.observe(g,now,(own && settled==Power)||(other && settled==Kill));
    else settled=g.phase==Live && !g.inter && (g.strength==Power || g.strength==Kill)?g.strength:Even;
    const Effect next=g.phase==Pregame?Before:g.phase!=Live?None:g.inter?Break:
        settled==Power?Advantage:settled==Kill?Shorthanded:colors?Matchup:None;
    const bool kill=both && next==Shorthanded;
    push(now+uint32_t(delay)*1000,Cue{kill?Advantage:next,kill},Cue{fx,them},Cue{result,themResult});
    prior=g;
    lastSeen=now;
  }

  // A bounded outage relinquishes the lamps. Never replay missed goals when
  // reconnecting. Delay the release like other strength changes.
  void tick(uint32_t now,uint8_t delay) {
    if(prior.id && now-lastSeen>=120000 && (prior.phase==Live || prior.phase==Pregame)) {
      push(now+uint32_t(delay)*1000,Cue{None,false});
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
      const bool changed=base.fx!=c.base.fx || base.them!=c.base.them;
      base=c.base;
      if(c.pulse.fx!=None) {
        overlay(c.pulse,now);
        after=c.after;
      } else if(changed && !scoring(pulse.fx)) {
        pulse=after=Cue{None,false};
      }
    }
    if(pulse.fx!=None && due(now,until)){
      overlay(after,now);
      after=Cue{None,false};
    }
  }
};
} // namespace gd
