#pragma once
#include <stddef.h>
#include <stdlib.h>
#include <string.h>
#include "Game.h"
#include "Leagues.h"
#include "JsonStream.h"

namespace gd {

// Streams ESPN site API responses: a scoreboard ({"events":[...]}), a single
// scoreboard event ({...}) or a team ({"team":{"groups":..,"nextEvent":[..]}}).
// Only the current event and the best match for the user's team survive
// between chunks. Odds, leaders, broadcasts and play text are skipped.
class EspnParser final : public JsonStream {
public:
  enum Mode : uint8_t { Board, Single, TeamInfo };
private:
  enum Scope : uint8_t {
    Skip, Root, Events, Event, Comps, Comp, Competitors, Competitor, CTeam,
    Status, SType, Situation, TeamRoot, Groups
  };
  enum Key : uint8_t {
    Other, EventsKey, Id, Date, Competitions, CompetitorsKey, StatusKey, SituationKey,
    HomeAway, Score, TeamKey, Abbreviation, Color, AltColor, Clock, DisplayClock,
    PeriodKey, Type, State, Name, ShortDetail, Possession, RedZone, OnSecond, OnThird,
    NextEvent, GroupsKey
  };
  struct Side { int16_t score; uint32_t color, alt; char id[8], abbr[7]; };

  Mode mode_;
  Kind kind_;
  uint8_t regulation_;
  bool eventsSeen_=false;
  char team_[8]={};
  uint32_t now_, group_=0;
  Game best_, current_;
  // Current event scratch
  Side sides_[2], side_;
  int8_t sideIndex_=-1;
  char state_=0, possession_[8]={}, detail_[12]={};
  bool withdrawn_=false, breakStatus_=false, redZone_=false, scoring_=false;
  float clock_=-1;

  static bool digits(const char* s,size_t max){
    size_t n=strlen(s);
    if(!n||n>max)return false;
    for(;*s;++s)if(!digit(*s))return false;
    return true;
  }
  static uint32_t hex(const char* s){
    if(strlen(s)!=6)return 0;
    for(const char* p=s;*p;++p)if(!strchr("0123456789abcdefABCDEF",*p))return 0;
    uint32_t v=strtoul(s,nullptr,16);
    return v?v:0x111111; // keep black distinct from unknown
  }
  // ESPN dates are "YYYY-MM-DDTHH:MMZ" or include seconds. Store with seconds.
  static bool start(const char* s,char out[21]){
    const size_t n=strlen(s);
    if(n!=17&&n!=20)return false;
    const char* pattern=n==17?"####-##-##T##:##Z":"####-##-##T##:##:##Z";
    for(size_t i=0;i<n;++i)if(pattern[i]=='#'?!digit(s[i]):s[i]!=pattern[i])return false;
    memcpy(out,s,16);
    memcpy(out+16,n==17?":00Z":s+16,4);
    out[20]=0;
    return true;
  }
  static uint32_t unixTime(const char* s){
    auto num=[](const char* p,int n){int v=0;while(n--)v=v*10+(*p++-'0');return v;};
    int y=num(s,4),m=num(s+5,2),d=num(s+8,2);
    if(m<1||m>12||d<1||d>31||y<2000)return 0;
    // days from civil (Howard Hinnant)
    y-=m<=2;
    const int era=y/400, yoe=y-era*400, doy=(153*(m+(m>2?-3:9))+2)/5+d-1;
    const long days=long(era)*146097+long(yoe)*365+yoe/4-yoe/100+doy-719468;
    return uint32_t(days*86400L+num(s+11,2)*3600L+num(s+14,2)*60L+num(s+17,2));
  }
  static uint8_t priority(Phase p){
    return p==Live?4:p==Pregame?3:p==Future?2:p==Final?1:0;
  }
  static const char* const* names(){
    static const char* const table[]={
      "","events","id","date","competitions","competitors","status","situation",
      "homeAway","score","team","abbreviation","color","alternateColor","clock",
      "displayClock","period","type","state","name","shortDetail","possession",
      "isRedZone","onSecond","onThird","nextEvent","groups"
    };
    static_assert(sizeof(table)/sizeof(table[0])==GroupsKey+1,"One name per key");
    return table;
  }
  void startEvent(){
    current_=Game();
    memset(sides_,0,sizeof(sides_));
    sides_[0].score=sides_[1].score=-1;
    state_=0;possession_[0]=detail_[0]=0;
    withdrawn_=breakStatus_=redZone_=scoring_=false;
    clock_=-1;
  }
  bool endEvent(){
    Game& g=current_;
    if(withdrawn_)return true;
    for(int i=0;i<2;++i)if(!sides_[i].id[0]||!sides_[i].abbr[0])return mode_!=Single;
    g.isHome=same(sides_[1].id,team_);
    if(!g.isHome&&!same(sides_[0].id,team_))return mode_!=Single;
    if(!g.id||same(sides_[0].id,sides_[1].id))return false;
    for(int i=0;i<2;++i){
      memcpy(i?g.home:g.away,sides_[i].abbr,7);
      g.color[i]=sides_[i].color;g.alt[i]=sides_[i].alt;
    }
    g.awayScore=sides_[0].score;g.homeScore=sides_[1].score;
    if(state_=='i')g.phase=Live;
    else if(state_=='p'&&g.startUTC[0]){
      const uint32_t at=unixTime(g.startUTC);
      g.phase=now_&&at&&at<=now_+45*60?Pregame:Future;
    }
    else if(state_=='f')g.phase=Final;
    else return mode_!=Single;
    if((g.phase==Live||g.phase==Final)&&(g.awayScore<0||g.homeScore<0))return false;
    if(g.phase==Live||g.phase==Final){
      g.ot=g.period>regulation_;
      g.seconds=clock_>=0&&clock_<32767?int16_t(clock_):-1;
    }
    if(g.phase==Live){
      const bool top=!strncmp(detail_,"Top",3),bottom=!strncmp(detail_,"Bot",3);
      g.inter=breakStatus_||(kind_==Baseball&&!top&&!bottom);
      if(kind_==Baseball&&detail_[0])memcpy(g.clock,detail_,8);
      g.strength=Even;
      if(g.inter){}
      else if(kind_==Football){
        if(redZone_&&(same(possession_,sides_[0].id)||same(possession_,sides_[1].id)))
          g.strength=same(possession_,team_)?Power:Kill;
      } else if(kind_==Baseball){
        if(scoring_&&(top||bottom))g.strength=(bottom==g.isHome)?Power:Kill;
      } else if(kind_==Basketball){
        const int diff=g.homeScore-g.awayScore;
        if(g.period>=regulation_&&g.seconds>=0&&g.seconds<=120&&diff<=5&&diff>=-5)g.strength=Power;
      }
    }
    const bool earlier=g.phase==Future&&best_.phase==Future&&strcmp(g.startUTC,best_.startUTC)<0;
    if(priority(g.phase)>priority(best_.phase)||earlier)best_=g;
    return true;
  }

  bool scalar(Frame& f,bool quoted) override {
    const char* s=token_;
    switch(f.scope){
      case Event:
        if(f.key==Id){
          if(!quoted||!digits(s,10))return false;
          const unsigned long v=strtoul(s,nullptr,10);
          if(v>0xFFFFFFFFUL)return false;
          current_.id=uint32_t(v);
        } else if(f.key==Date&&quoted&&!start(s,current_.startUTC))current_.startUTC[0]=0;
        break;
      case Competitor:
        if(f.key==HomeAway&&quoted)sideIndex_=same(s,"home")?1:same(s,"away")?0:-1;
        else if(f.key==Score&&digits(s,4))side_.score=int16_t(atoi(s));
        break;
      case CTeam:
        if(f.key==Id&&quoted&&digits(s,7))memcpy(side_.id,s,strlen(s)+1);
        else if(f.key==Abbreviation&&quoted&&*s&&strlen(s)<7)memcpy(side_.abbr,s,strlen(s)+1);
        else if(f.key==Color&&quoted)side_.color=hex(s);
        else if(f.key==AltColor&&quoted)side_.alt=hex(s);
        break;
      case Status:
        if(f.key==Clock&&!quoted&&number(s))clock_=strtof(s,nullptr);
        else if(f.key==DisplayClock&&quoted&&strlen(s)<9&&kind_!=Baseball)memcpy(current_.clock,s,strlen(s)+1);
        else if(f.key==PeriodKey&&!quoted&&digits(s,3))current_.period=uint8_t(atoi(s)>255?255:atoi(s));
        break;
      case SType:
        if(f.key==State&&quoted)state_=same(s,"in")?'i':same(s,"pre")?'p':same(s,"post")?'f':0;
        else if(f.key==Name&&quoted){
          withdrawn_=same(s,"STATUS_POSTPONED")||same(s,"STATUS_CANCELED")||same(s,"STATUS_SUSPENDED")||
            same(s,"STATUS_FORFEIT")||same(s,"STATUS_ABANDONED");
          breakStatus_=same(s,"STATUS_HALFTIME")||same(s,"STATUS_END_PERIOD")||
            same(s,"STATUS_DELAYED")||same(s,"STATUS_RAIN_DELAY");
        } else if(f.key==ShortDetail&&quoted){
          strncpy(detail_,s,sizeof(detail_)-1);detail_[sizeof(detail_)-1]=0;
        }
        break;
      case Situation:
        if(f.key==Possession&&quoted&&digits(s,7))memcpy(possession_,s,strlen(s)+1);
        else if(f.key==RedZone&&!quoted)redZone_=same(s,"true");
        else if((f.key==OnSecond||f.key==OnThird)&&!quoted&&same(s,"true"))scoring_=true;
        break;
      case Groups:
        if(f.key==Id&&quoted&&digits(s,6))group_=uint32_t(atol(s));
        break;
      default:break;
    }
    return true;
  }

  int open(const Frame* parent,bool array) override {
    Scope child=Skip;
    if(!parent){
      child=mode_==Single?Event:Root;
    } else {
      const Frame& f=*parent;
      const uint32_t item=f.used;
      switch(f.scope){
        case Root:
          if(mode_==Board&&f.key==EventsKey&&array){child=Events;eventsSeen_=true;}
          if(mode_==TeamInfo&&f.key==TeamKey&&!array)child=TeamRoot;
          break;
        case TeamRoot:
          if(f.key==GroupsKey&&!array)child=Groups;
          if(f.key==NextEvent&&array)child=Events;
          break;
        case Events: if(!array)child=Event; break;
        case Event:
          if(f.key==Competitions&&array)child=Comps;
          break;
        case Comps: if(!array&&item==0)child=Comp; break;
        case Comp:
          if(f.key==CompetitorsKey&&array)child=Competitors;
          else if(f.key==StatusKey&&!array)child=Status;
          else if(f.key==SituationKey&&!array)child=Situation;
          break;
        case Competitors:
          if(!array&&item<2){child=Competitor;memset(&side_,0,sizeof(side_));side_.score=-1;sideIndex_=-1;}
          break;
        case Competitor: if(f.key==TeamKey&&!array)child=CTeam; break;
        case Status: if(f.key==Type&&!array)child=SType; break;
        default:break;
      }
    }
    if(child==Event)startEvent();
    return child;
  }
  bool close(const Frame& f) override {
    if(f.scope==Event)return endEvent();
    if(f.scope==Competitor&&sideIndex_>=0)sides_[sideIndex_]=side_;
    return true;
  }
public:
  // teamId: ESPN team id as decimal text. now: Unix UTC seconds, 0 if unknown.
  EspnParser(const char* teamId,Mode mode,Kind kind,uint8_t regulation,uint32_t now)
    :JsonStream(names(),GroupsKey+1,false,false),mode_(mode),kind_(kind),regulation_(regulation),now_(now) {
    if(!teamId||!digits(teamId,7))failed_=true;
    else memcpy(team_,teamId,strlen(teamId)+1);
  }
  // Single needs the event to include the team. Team info may have no next event.
  bool finish(Game& out) const {
    if(failed_||!complete_||(mode_==Board&&!eventsSeen_)||(mode_==Single&&!best_.id))return false;
    out=best_;
    return true;
  }
  uint32_t group() const { return group_; }
};

static_assert(sizeof(EspnParser)<=2048,"ESPN parser stack budget exceeded");
} // namespace gd
