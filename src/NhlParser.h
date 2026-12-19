#pragma once
#include <stddef.h>
#include <string.h>
#include "Game.h"
#include "JsonStream.h"

namespace gd {

// Consumes the HTTP response body in chunks. Only the current and best game
// survive between chunks. Never buffer the score list or landing summary.
class NhlParser final : public JsonStream {
  enum Scope : uint8_t {
    Skip, Score, Games, Match, Away, Home, Period, Clock, Situation,
    SAway, SHome, AwayLabels, HomeLabels
  };
  enum Key : uint8_t {
    Other, GamesKey, Id, State, AwayTeam, HomeTeam, Abbrev, Goals,
    PeriodDesc, NumberKey, PeriodType, GameClock, Remaining, Seconds,
    Inter, SituationKey, Code, Labels, Skaters, PeriodNum, StartUtc, ScheduleState
  };
  static const char* const* names(){
    static const char* const table[]={
      "", "games", "id", "gameState", "awayTeam", "homeTeam", "abbrev", "score",
      "periodDescriptor", "number", "periodType", "clock", "timeRemaining",
      "secondsRemaining", "inIntermission", "situation", "situationCode",
      "situationDescriptions", "strength", "period", "startTimeUTC", "gameScheduleState"
    };
    static_assert(sizeof(table)/sizeof(table[0])==ScheduleState+1,"One name per key");
    return table;
  }
  bool landing_;
  char team_[4]={};
  Game best_, current_;
  bool gamesSeen_=false, situationSeen_=false, badSituation_=false, withdrawn_=false;
  unsigned labelHome_=0, labelAway_=0;
  int skaters_[2]={-1,-1};

  static bool abbrev(const char* s){
    return strlen(s)==3 && s[0]>='A' && s[0]<='Z' && s[1]>='A' && s[1]<='Z' &&
      s[2]>='A' && s[2]<='Z';
  }
  static bool integer(const char* s,uint32_t cap,uint32_t& out){
    out=0;
    if(!*s)return false;
    for(;*s;++s){
      if(!digit(*s))return false;
      unsigned n=*s-'0';
      if(n>cap || out>(cap-n)/10)return false;
      out=out*10+n;
    }
    return true;
  }
  static int seconds(const char* t){
    if(strlen(t)!=5||!digit(t[0])||!digit(t[1])||t[2]!=':'||!digit(t[3])||!digit(t[4])||t[3]>'5')return -1;
    return ((t[0]-'0')*10+t[1]-'0')*60+(t[3]-'0')*10+t[4]-'0';
  }
  // NHL supplies UTC with second precision. Validate before comparing as text
  // so bad dates cannot sort ahead of a real fixture or roll into another day.
  static unsigned pairAt(const char* s){return (s[0]-'0')*10+s[1]-'0';}
  static bool validStart(const char* s){
    if(strlen(s)!=20)return false;
    const char* pattern="####-##-##T##:##:##Z";
    for(unsigned i=0;i<20;++i)
      if(pattern[i]=='#'?!digit(s[i]):s[i]!=pattern[i])return false;
    const unsigned year=pairAt(s)*100+pairAt(s+2), month=pairAt(s+5), day=pairAt(s+8);
    if(!year||month<1||month>12||day<1)return false;
    static const uint8_t days[]={31,28,31,30,31,30,31,31,30,31,30,31};
    const bool leap=year%4==0&&(year%100!=0||year%400==0);
    return day<=unsigned(days[month-1])+(month==2&&leap)&&
      pairAt(s+11)<24&&pairAt(s+14)<60&&pairAt(s+17)<60;
  }
  static bool withdrawn(const char* s){
    return same(s,"PPD")||same(s,"POSTPONED")||same(s,"SUSP")||same(s,"SUSPENDED")||
      same(s,"CNCL")||same(s,"CANC")||same(s,"CANCELED")||same(s,"CANCELLED");
  }
  static Phase phase(const char* s){
    if(same(s,"LIVE")||same(s,"CRIT"))return Live;
    if(same(s,"FINAL")||same(s,"OFF")||same(s,"OVER"))return Final;
    if(same(s,"PRE"))return Pregame;
    if(same(s,"FUT"))return Future;
    return Unknown;
  }
  static uint8_t priority(Phase p){
    return p==Live?4:p==Pregame?3:p==Future?2:p==Final?1:0;
  }
  void startMatch(){
    current_=Game();
    skaters_[0]=skaters_[1]=-1;
    labelHome_=labelAway_=0;
    badSituation_=situationSeen_=withdrawn_=false;
  }

  Strength strength() const {
    if(current_.inter||current_.so||current_.phase!=Live||current_.seconds<0||badSituation_)return Unclear;
    if(!situationSeen_)return landing_?Even:Unclear;
    bool home=(labelHome_&1)||(labelAway_&2);
    bool away=(labelAway_&1)||(labelHome_&2);
    if(home&&away)return Unclear;
    if(skaters_[0]>=0&&skaters_[1]>=0){
      int diff=skaters_[1]-skaters_[0];
      if((home&&diff<=0)||(away&&diff>=0))return Unclear;
      if(!diff)return Even;
      home=diff>0;
      away=diff<0;
    }
    if(!home&&!away)return Unclear;
    return current_.isHome==home?Power:Kill;
  }

  bool endMatch(){
    if(withdrawn_)return !landing_;
    Game& g=current_;
    if(!g.id||!g.home[0]||!g.away[0]||same(g.home,g.away))return false;
    g.isHome=same(g.home,team_);
    if(!g.isHome&&!same(g.away,team_))return !landing_;
    if(g.phase==Unknown||(g.phase==Live&&!g.period))return false;
    if((g.phase==Live||g.phase==Final)&&(g.awayScore<0||g.homeScore<0))return false;
    g.strength=strength();
    g.inferredEven=g.strength==Even && !situationSeen_;
    const bool earlier=g.phase==Future&&best_.phase==Future&&g.startUTC[0]&&
      (!best_.startUTC[0]||strcmp(g.startUTC,best_.startUTC)<0);
    if(priority(g.phase)>priority(best_.phase)||earlier)best_=g;
    return true;
  }

  void setSkaters(unsigned side,int n){
    if(n<3||n>5||(skaters_[side]>=0&&skaters_[side]!=n))badSituation_=true;
    else skaters_[side]=n;
  }

  // Read only exact paths. Goals, penalties and TV listings often contain
  // their own id, clock, team and period objects.
  bool scalar(Frame& f,bool quoted) override {
    const char* s=token_;
    const bool numeric=!quoted&&digit(*s);
    uint32_t n;
    if(f.scope==Games || (f.scope==Score&&f.key==GamesKey))return false;
    if(f.scope==Match){
      switch(f.key){
        case Id:
          if(!numeric||!integer(s,UINT32_MAX,n))return false;
          current_.id=n;break;
        case State:
          if(!quoted)return false;
          if(withdrawn(s))withdrawn_=true;
          current_.phase=phase(s);break;
        case ScheduleState:
          if(quoted&&withdrawn(s))withdrawn_=true;
          break;
        case StartUtc:
          if(quoted&&validStart(s))memcpy(current_.startUTC,s,sizeof(current_.startUTC));
          break;
        case PeriodNum:
          if(!current_.period&&numeric&&integer(s,255,n))current_.period=uint8_t(n);
          break;
        case SituationKey:
          situationSeen_=badSituation_=true;
          break;
        default:break;
      }
    } else if(f.scope==Away||f.scope==Home){
      if(f.key==Abbrev){
        if(!quoted||!abbrev(s))return false;
        memcpy(f.scope==Away?current_.away:current_.home,s,4);
      } else if(f.key==Goals){
        if(same(s,"null")&&!quoted)return true;
        if(!numeric||!integer(s,127,n))return false;
        (f.scope==Away?current_.awayScore:current_.homeScore)=int8_t(n);
      }
    } else if(f.scope==Period){
      if(f.key==NumberKey){
        if(!numeric||!integer(s,255,n))return false;
        current_.period=uint8_t(n);
      } else if(f.key==PeriodType&&quoted){
        current_.ot=same(s,"OT");
        current_.so=same(s,"SO");
      }
    } else if(f.scope==Clock){
      if(f.key==Inter){
        if(quoted||(!same(s,"true")&&!same(s,"false")))return false;
        current_.inter=same(s,"true");
      } else if(f.key==Remaining&&quoted&&seconds(s)>=0){
        memcpy(current_.clock,s,6);
        if(current_.seconds<0)current_.seconds=int16_t(seconds(s));
      } else if(f.key==Seconds&&numeric&&integer(s,32767,n)){
        current_.seconds=int16_t(n);
      }
    } else if(f.scope==Situation){
      if(f.key==Code){
        if(!quoted||strlen(s)!=4||s[0]!='1'||s[3]!='1')badSituation_=true;
        else{setSkaters(0,s[1]-'0');setSkaters(1,s[2]-'0');}
      } else if(f.key==Seconds&&numeric&&integer(s,32767,n)){
        current_.ppSeconds=int16_t(n);
      }
    } else if(f.scope==SAway||f.scope==SHome){
      if(f.key==Skaters){
        if(!numeric||!integer(s,6,n))badSituation_=true;
        else setSkaters(f.scope==SHome?1:0,n);
      }
    } else if(f.scope==AwayLabels||f.scope==HomeLabels){
      if(!quoted)badSituation_=true;
      unsigned& flags=f.scope==HomeLabels?labelHome_:labelAway_;
      if(same(s,"PP"))flags|=1;
      if(same(s,"SH"))flags|=2;
      if(same(s,"EN"))badSituation_=true;
    }
    return true;
  }

  int open(const Frame* parent,bool array) override {
    Scope child=Skip;
    if(!parent){
      child=landing_?Match:Score;
    } else {
      const Frame& f=*parent;
      if(f.scope==Score&&f.key==GamesKey){
        if(!array)return -1;
        child=Games;gamesSeen_=true;
      } else if(f.scope==Games){
        if(array)return -1;
        child=Match;
      } else if(f.scope==Match){
        if(f.key==SituationKey){
          situationSeen_=true;
          if(array)badSituation_=true;
          else child=Situation;
        } else if(!array){
          if(f.key==AwayTeam)child=Away;
          if(f.key==HomeTeam)child=Home;
          if(f.key==PeriodDesc)child=Period;
          if(f.key==GameClock)child=Clock;
        }
      } else if(f.scope==Situation&&!array){
        if(f.key==AwayTeam)child=SAway;
        if(f.key==HomeTeam)child=SHome;
      } else if(f.key==Labels&&array){
        if(f.scope==SAway)child=AwayLabels;
        if(f.scope==SHome)child=HomeLabels;
      }
    }
    if(child==Match)startMatch();
    return child;
  }
  bool close(const Frame& f) override {
    return f.scope!=Match||endMatch();
  }
public:
  // NHL objects never repeat a key and numbers never have leading zeros.
  NhlParser(const char* team,bool landing)
    :JsonStream(names(),ScheduleState+1,true,true),landing_(landing) {
    if(!team||!abbrev(team))failed_=true;
    else memcpy(team_,team,4);
  }
  bool finish(Game& out) const {
    if(failed_||!complete_||(!landing_&&!gamesSeen_))return false;
    out=best_;
    return true;
  }
};

static_assert(sizeof(NhlParser)<=2048,"NHL parser stack budget exceeded");
} // namespace gd
