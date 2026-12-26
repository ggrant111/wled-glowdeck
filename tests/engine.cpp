// g++ -std=c++11 -Wall -Wextra -Werror tests/engine.cpp -o /tmp/gd-engine && /tmp/gd-engine
#include "../src/Engine.h"
#include <cassert>
#include <iostream>

using namespace gd;

// All times are simulated millis(). A poll includes the normal loop tick.
struct Match {
  Game g;
  Engine engine;
  uint8_t delay;
  explicit Match(uint8_t seconds=0) : delay(seconds) {
    g.id=2026020001;
    g.isHome=true;
    g.phase=Live;
    g.period=1;
    g.homeScore=g.awayScore=0;
    g.seconds=900;
  }
  void at(uint32_t now,Effect expected) {
    engine.tick(now,delay);
    if(engine.visible()!=expected) {
      std::cerr<<"At "<<now<<" ms, expected effect "<<int(expected)
               <<" but got "<<int(engine.visible())<<"\n";
    }
    assert(engine.visible()==expected);
  }
  void poll(uint32_t now,Strength strength,Effect expected) {
    g.strength=strength;
    engine.observe(g,now,delay);
    at(now,expected);
  }
};

static void confirmation() {
  for(Strength s:{Power,Kill}) {
    Match m;
    const Effect effect=s==Power?Advantage:Shorthanded;
    // Arm mid-penalty. A stopped clock can last longer than a minor penalty.
    m.g.ppSeconds=90;
    m.poll(0,s,effect);
    m.at(12000,effect);
    m.g.inferredEven=true; // Missing situation, with time still on the penalty clock.
    m.poll(13000,Even,effect);
    m.poll(24000,Even,effect);
    m.g.inferredEven=false;
    for(uint32_t t=40000;t<=180000;t+=20000)m.poll(t,s,effect);
    assert(!m.engine.pending());
    m.poll(190000,Even,effect);
    m.poll(200000,s,effect);       // Retract a one-poll glitch.
    m.poll(210000,Even,effect);
    m.poll(220000,Unclear,effect); // Ambiguity breaks consecutive confirmation.
    m.poll(230000,Even,effect);
    m.poll(239999,Even,effect);
    m.at(240000,effect);           // Time alone cannot end a power play.
    assert(m.engine.strength()==s);
    m.poll(240001,Even,None);
    assert(m.engine.strength()==Even);
  }
}

static void gameClock() {
  Match m;
  m.g.ppSeconds=60;                 // 15:00 minus 60s gives 14:00.
  m.poll(0,Power,Advantage);
  m.g.seconds=841;
  m.poll(70000,Even,Advantage);
  m.g.seconds=840;
  m.poll(71000,Even,None);         // Clock corroboration bypasses the 10s wait.
  m.g.ppSeconds=30;
  m.poll(80000,Kill,Shorthanded);
  m.g.seconds=810;
  m.g.ppSeconds=60;                 // Another penalty extends the kill.
  m.poll(110000,Kill,Shorthanded);
  m.g.seconds=800;
  m.poll(120000,Even,Shorthanded);
  m.g.seconds=750;
  m.poll(121000,Even,None);
  m.g.seconds=30;
  m.g.ppSeconds=120;                // Penalty runs into the next period.
  m.poll(140000,Power,Advantage);
  m.g.seconds=0;
  m.poll(170000,Even,Advantage);
  m.g.inter=true;
  m.poll(171000,Power,Break);
  m.g.inter=false;
  ++m.g.period;
  m.g.seconds=1200;
  m.g.ppSeconds=90;
  m.poll(180000,Power,Period);
  m.at(188000,Advantage);
}

static void scoring() {
  for(bool home:{false,true})for(Strength s:{Power,Kill}) {
    Match m;
    m.g.isHome=home;
    const bool favorite=s==Power;
    m.poll(0,s,favorite?Advantage:Shorthanded);
    ++(home==favorite?m.g.homeScore:m.g.awayScore);
    m.poll(10000,Even,favorite?Goal:Against);
    assert(m.engine.strength()==Even && m.engine.held()==None);
    m.at(favorite?21999:14999,favorite?Goal:Against);
    m.at(favorite?22000:15000,None);
  }
  Match major;
  major.poll(0,Power,Advantage);
  ++major.g.homeScore;
  major.poll(10000,Power,Goal);   // A goal does not always end a penalty.
  major.at(22000,Advantage);
  ++major.g.awayScore;
  major.poll(30000,Even,Against); // A short-handed goal cannot confirm expiry.
  major.at(35000,Advantage);
  major.poll(40000,Even,None);
  ++major.g.awayScore;
  ++major.g.homeScore;
  major.poll(50000,Even,None);    // Ambiguous score change.
}

static void delayed() {
  Match m(20);
  m.poll(0,Even,None);
  m.poll(10000,Power,None);
  ++m.g.homeScore;
  m.poll(20000,Power,None);
  assert(m.engine.strength()==Power && m.engine.held()==None && m.engine.pending()==2);
  m.at(29999,None);
  m.at(30000,Advantage);
  m.poll(35000,Kill,Advantage);
  m.at(40000,Goal);
  m.at(52000,Advantage);         // Resume what viewers see, even with a newer feed.
  m.at(55000,Shorthanded);
  ++m.g.homeScore;
  m.poll(60000,Kill,Shorthanded);
  m.poll(61000,Even,Shorthanded);
  m.poll(71000,Even,Shorthanded);
  m.at(80000,Goal);
  m.at(91000,Goal);
  assert(m.engine.held()==None);
  m.at(92000,None);
  assert(!m.engine.pending());
}

static void corrections() {
  Match m(30);
  m.poll(0,Power,None);
  ++m.g.homeScore;
  m.poll(10000,Even,None);
  --m.g.homeScore;
  m.poll(20000,Even,None);
  m.at(30000,Advantage);
  m.at(40000,None);              // Cancel the goal but keep its strength change.
  m.at(52000,None);
  ++m.g.awayScore;
  m.poll(60000,Kill,None);
  --m.g.awayScore;
  m.poll(70000,Kill,None);
  m.at(90000,Shorthanded);
}

static void phases() {
  Match m;
  m.g.phase=Future;
  m.poll(0,Unclear,None);
  m.g.phase=Pregame;
  m.poll(10000,Unclear,Before);
  m.g.phase=Live;
  m.poll(20000,Even,Start);
  m.at(30000,None);
  m.g.period=4;
  m.g.ot=true;
  m.poll(40000,Even,Overtime);
  m.at(55000,None);
  m.poll(60000,Kill,Shorthanded);
  m.g.period=5;
  m.g.ot=false;
  m.g.so=true;
  m.poll(70000,Kill,Shootout);
  ++m.g.awayScore;
  m.poll(80000,Even,Shootout);
  m.at(82000,None);
  m.g.phase=Final;
  m.poll(90000,Even,Loss);
  m.at(100000,None);
  m.poll(110000,Even,None);

  Match suddenDeath(5);
  suddenDeath.g.isHome=false;
  suddenDeath.g.ot=true;
  suddenDeath.g.period=4;
  suddenDeath.poll(0,Power,None);
  ++suddenDeath.g.awayScore;
  suddenDeath.g.phase=Final;
  suddenDeath.poll(10000,Even,Advantage);
  suddenDeath.at(15000,Goal);
  suddenDeath.at(27000,Win);
  suddenDeath.at(52000,None);
}

static void outages() {
  Match m(10);
  m.poll(0,Power,None);
  m.at(10000,Advantage);
  m.at(119999,Advantage);
  m.at(120000,Advantage);
  assert(m.engine.strength()==Even);
  m.at(129999,Advantage);
  m.at(130000,None);
  ++m.g.homeScore;
  m.poll(140000,Kill,None);
  m.at(150000,Shorthanded);      // Reconnect without replaying missed goals.
  ++m.g.awayScore;
  m.poll(260000,Even,Shorthanded);
  m.at(270000,None);

  Match unclear;
  unclear.poll(0,Power,Advantage);
  for(uint32_t t=10000;t<120000;t+=10000)unclear.poll(t,Unclear,Advantage);
  unclear.poll(120000,Unclear,None);

  // A long TV delay leaves old events pending when the outage begins.
  // A new game must never play those events.
  Match replacement(180);
  replacement.poll(0,Power,None);
  ++replacement.g.homeScore;
  replacement.poll(10000,Power,None);
  replacement.at(130000,None);
  ++replacement.g.id;
  replacement.g.homeScore=0;
  replacement.poll(140000,Even,None);
  assert(!replacement.engine.pending());
  replacement.at(180000,None);
  replacement.at(190000,None);

  // After an entire millis() cycle, a stale sample can look fresh by age.
  Match reconnect;
  reconnect.poll(0,Power,Advantage);
  reconnect.at(120000,None);
  ++reconnect.g.homeScore;
  reconnect.poll(10000,Even,None);
}

static void resetAndWrap() {
  Match m(10);
  m.poll(0,Power,None);
  m.at(10000,Advantage);
  ++m.g.homeScore;
  m.poll(11000,Power,Advantage);
  m.engine.reset();
  assert(!m.engine.pending());
  m.at(30000,None);
  m.poll(31000,Kill,None);
  ++m.g.id;
  m.poll(32000,Even,None);
  m.at(60000,None);

  const uint32_t start=UINT32_MAX-15000;
  Match q(10);
  q.poll(start,Power,None);
  q.poll(start+6000,Even,None);
  q.at(start+10000,Advantage);
  q.poll(start+16000,Even,Advantage);
  q.at(start+25999,Advantage);
  q.at(start+26000,None);
  Match p;
  p.poll(start,Power,Advantage);
  ++p.g.homeScore;
  p.poll(start+10000,Power,Goal);
  p.at(start+21999,Goal);
  p.at(start+22000,Advantage);
  p.at(start+130000,None);
}

static void teamColors() {
  Match m(20);
  auto observe=[&](uint32_t t,Strength strength) {
    m.g.strength=strength;
    m.engine.observe(m.g,t,m.delay,true);
  };
  observe(0,Even);
  m.at(19999,None);
  m.at(20000,Matchup);
  observe(20000,Power);
  m.at(40000,Advantage);
  ++m.g.homeScore;
  observe(40000,Power);
  m.at(60000,Goal);
  m.at(72000,Advantage);
  observe(72000,Even);
  observe(82000,Even);
  m.at(102000,Matchup);
  m.g.inter=true;
  observe(102000,Unclear);
  m.at(122000,Break);
  m.g.inter=false;
  m.g.period=2;
  observe(122000,Even);
  m.at(142000,Period);
  m.at(150000,Matchup);
  m.g.phase=Final;
  observe(150000,Unclear);
  m.at(169999,Matchup);
  m.at(170000,Win);
  m.at(195000,None);
  m.g.phase=Live;
  m.g.id++;
  observe(200000,Even);
  m.at(220000,Matchup);
  m.at(320000,Matchup);
  m.at(339999,Matchup);
  m.at(340000,None);
}


// Other sports: per-sport scoring rules and situations from the parser.
struct Sport : Match {
  Kind kind;
  explicit Sport(Kind k) : kind(k) {
    g.phase=Pregame;
    engine.observe(g,0,delay,false,kind);
    g.phase=Live;
  }
  void score(uint32_t now,int home,int away,Effect expected) {
    g.homeScore=int16_t(home); g.awayScore=int16_t(away);
    engine.observe(g,now,delay,false,kind);
    at(now,expected);
  }
};
static void sports() {
  {
    Sport f(Football);
    f.score(1,0,0,Start);
    f.score(20000,7,0,Goal);       // touchdown and extra point in one sample
    f.score(40000,7,3,Against);
    f.score(60000,10,3,Shootout);  // field goal
    f.score(80000,11,3,None);      // a lone extra point is not celebrated
    f.at(100000,None);
    f.g.strength=Power;            // red zone
    f.score(120000,11,3,Advantage);
    f.g.strength=Kill;
    f.score(130000,11,3,Shorthanded);
    f.g.strength=Even;
    f.g.inter=true;                // halftime
    f.score(140000,11,3,Break);
    f.g.inter=false; f.g.period=3;
    f.score(160000,11,3,Period);
    f.g.phase=Final;
    f.score(180000,11,3,Win);
  }
  {
    Sport b(Basketball);
    b.g.isHome=false;
    b.score(1,0,0,Start);
    b.at(20000,None);
    b.score(20000,0,3,Shootout);   // first points take the lead
    b.at(40000,None);
    b.score(40000,0,5,None);       // run of 5
    b.score(50000,0,8,Goal);       // 8-0 run
    b.at(70000,None);
    b.score(70000,0,10,None);      // run continues, no repeat
    b.score(80000,2,10,None);
    b.score(90000,6,10,None);
    b.score(100000,10,10,Against); // opponent 10-0 run
    b.at(120000,None);
    b.score(120000,10,12,Shootout);// take the lead back
    b.g.strength=Power;            // crunch time
    b.at(140000,None);
    b.score(140000,10,12,Advantage);
  }
  {
    Sport y(Baseball);
    y.score(1,0,0,Start);
    y.score(20000,0,1,Against);
    y.at(40000,None);
    y.score(40000,1,1,Goal);       // tying run
    y.at(60000,None);
    y.score(60000,3,1,Shootout);   // go-ahead runs
    y.at(80000,None);
    y.g.period=2;
    y.score(80000,3,1,Period);
    y.at(100000,None);
    y.g.strength=Kill;             // opponent runners in scoring position
    y.score(100000,3,1,Shorthanded);
    y.g.strength=Even; y.g.period=10; y.g.ot=true;
    y.score(120000,3,3,Against);   // a score outranks the extra-innings pulse
    y.at(135000,None);
    y.g.phase=Final;
    y.score(140000,3,4,Against);   // walk-off: the run first, then the result
    y.at(145000,Loss);
  }
}

// Both teams: the other club's events are celebrated too and marked as theirs.
static void bothTeams() {
  Match m;
  auto see=[&](uint32_t t,Kind kind=Hockey){m.engine.observe(m.g,t,0,false,kind,true);m.engine.tick(t,0);};
  m.g.strength=Even;
  see(0);
  m.g.awayScore=1;see(10000);
  assert(m.engine.visible()==Goal && m.engine.theirs());
  m.g.homeScore=1;see(15000);   // an answer replaces it with our own goal
  assert(m.engine.visible()==Goal && !m.engine.theirs());
  m.at(30000,None);
  m.g.strength=Kill;see(30000);
  assert(m.engine.visible()==Advantage && m.engine.theirs());
  m.g.strength=Power;see(40000);
  assert(m.engine.visible()==Advantage && !m.engine.theirs());
  // A new choice drops the running event and anything waiting for the TV delay.
  m.g.homeScore=2;m.engine.observe(m.g,50000,20,false,Hockey,true);
  assert(m.engine.pending());
  m.engine.retarget(false);
  m.at(80000,None);
  m.g.strength=Even;see(90000);
  m.g.phase=Final;m.g.awayScore=5;see(100000);
  assert(m.engine.visible()==Goal && m.engine.theirs());
  m.at(112000,Win);              // the score first, then their win
  assert(m.engine.theirs());

  Match f;
  auto play=[&](uint32_t t,Kind kind){f.engine.observe(f.g,t,0,false,kind,true);f.engine.tick(t,0);};
  f.g.strength=Even;
  play(0,Football);
  f.g.awayScore=3;play(10000,Football);
  assert(f.engine.visible()==Shootout && f.engine.theirs());
  f.g.awayScore=10;play(30000,Football);
  assert(f.engine.visible()==Goal && f.engine.theirs());
}

int main() {
  bothTeams();
  teamColors();
  confirmation();
  gameClock();
  scoring();
  delayed();
  corrections();
  phases();
  outages();
  resetAndWrap();
  sports();
  std::cout<<"GlowDeck engine tests passed\n";
}
