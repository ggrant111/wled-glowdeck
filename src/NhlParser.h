#pragma once
#include <stddef.h>
#include <string.h>
#include "Game.h"

namespace gd {

// Consumes the HTTP response body in chunks. Only the current and best game
// survive between chunks. Never buffer the score list or landing summary.
class NhlParser {
  enum Scope : uint8_t {
    Skip, Score, Games, Match, Away, Home, Period, Clock, Situation,
    SAway, SHome, AwayLabels, HomeLabels
  };
  enum Key : uint8_t {
    Other, GamesKey, Id, State, AwayTeam, HomeTeam, Abbrev, Goals,
    PeriodDesc, NumberKey, PeriodType, GameClock, Remaining, Seconds,
    Inter, SituationKey, Code, Labels, Skaters, PeriodNum, StartUtc, ScheduleState
  };
  enum Stage : uint8_t { FirstKey, FirstItem, NeedKey, NeedColon, NeedValue, CommaOrEnd };
  struct Frame {
    uint32_t seen;
    Scope scope;
    Key key;
    Stage stage;
    bool array;
  };
  enum Lex : uint8_t { Idle, Quoted, Escape, Unicode, Literal };
  static const size_t MaxDepth=24;
  Frame stack_[MaxDepth];
  size_t depth_=0, used_=0;
  Lex lex_=Idle;
  bool landing_, failed_=false, complete_=false, key_=false, tooLong_=false;
  char team_[4]={}, token_[32];
  unsigned hex_=0, digits_=0;
  Game best_, current_;
  bool gamesSeen_=false, situationSeen_=false, badSituation_=false, withdrawn_=false;
  unsigned labelHome_=0, labelAway_=0;
  int skaters_[2]={-1,-1};

  static bool same(const char* a,const char* b){return strcmp(a,b)==0;}
  static bool digit(char c){return c>='0' && c<='9';}
  static bool abbrev(const char* s){
    return strlen(s)==3 && s[0]>='A' && s[0]<='Z' && s[1]>='A' && s[1]<='Z' &&
      s[2]>='A' && s[2]<='Z';
  }
  static bool number(const char* s){
    if(*s=='-')++s;
    if(!digit(*s))return false;
    if(*s=='0')++s;
    else while(digit(*s))++s;
    if(*s=='.'){
      ++s;
      if(!digit(*s))return false;
      while(digit(*s))++s;
    }
    if(*s=='e'||*s=='E'){
      ++s;
      if(*s=='+'||*s=='-')++s;
      if(!digit(*s))return false;
      while(digit(*s))++s;
    }
    return !*s;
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
  static Key keyFor(const char* s){
    static const char* const names[]={
      "", "games", "id", "gameState", "awayTeam", "homeTeam", "abbrev", "score",
      "periodDescriptor", "number", "periodType", "clock", "timeRemaining",
      "secondsRemaining", "inIntermission", "situation", "situationCode",
      "situationDescriptions", "strength", "period", "startTimeUTC", "gameScheduleState"
    };
    for(unsigned i=1;i<sizeof(names)/sizeof(names[0]);++i)if(same(names[i],s))return Key(i);
    return Other;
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
  bool scalar(Frame& f,bool quoted){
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

  bool openContainer(bool array){
    if(depth_>=MaxDepth)return false;
    Scope child=Skip;
    if(!depth_){
      if(array)return false;
      child=landing_?Match:Score;
    } else {
      const Frame& f=stack_[depth_-1];
      if(f.scope==Score&&f.key==GamesKey){
        if(!array)return false;
        child=Games;gamesSeen_=true;
      } else if(f.scope==Games){
        if(array)return false;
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
    stack_[depth_++]={0,child,Other,array?FirstItem:FirstKey,array};
    return true;
  }

  void append(char c){
    if(used_+1<sizeof(token_))token_[used_++]=c;
    else tooLong_=true;
  }
  bool endToken(){
    Frame& f=stack_[depth_-1];
    const bool quoted=lex_==Quoted;
    lex_=Idle;
    if(tooLong_&&!quoted)return false;
    token_[used_]=0;
    if(tooLong_)token_[0]=0;
    if(key_){
      f.key=f.scope==Skip?Other:keyFor(token_);
      if(f.key!=Other){
        uint32_t bit=uint32_t(1)<<f.key;
        if(f.seen&bit)return false;
        f.seen|=bit;
      }
      f.stage=NeedColon;
      return true;
    }
    if(!quoted&&!same(token_,"true")&&!same(token_,"false")&&!same(token_,"null")&&!number(token_))return false;
    return scalar(f,quoted);
  }
  bool stringByte(char c){
    if(lex_==Unicode){
      unsigned v;
      if(digit(c))v=c-'0';
      else if(c>='a'&&c<='f')v=c-'a'+10;
      else if(c>='A'&&c<='F')v=c-'A'+10;
      else return false;
      hex_=hex_*16+v;
      if(++digits_==4){
        append(hex_>=32&&hex_<127?char(hex_):'?');
        lex_=Quoted;
      }
    } else if(lex_==Escape){
      if(c=='u'){hex_=digits_=0;lex_=Unicode;}
      else if(c&&strchr("\"\\/bfnrt",c)){append('?');lex_=Quoted;}
      else return false;
    } else if(c=='"')return endToken();
    else if(c=='\\')lex_=Escape;
    else if(static_cast<unsigned char>(c)<32)return false;
    else append(c);
    return true;
  }
  bool consume(char c){
    if(lex_!=Idle&&lex_!=Literal)return stringByte(c);
    const bool space=c==' '||c=='\t'||c=='\r'||c=='\n';
    if(lex_==Literal){
      if(!space&&c!=','&&c!=']'&&c!='}'){
        if(!c)return false;
        append(c);return true;
      }
      if(!endToken())return false;
    }
    if(space)return true;
    if(complete_)return false;
    if(!depth_)return c=='{'&&openContainer(false);
    Frame& f=stack_[depth_-1];
    if(c=='}'||c==']'){
      if(f.array!=(c==']'))return false;
      if(f.stage!=FirstKey&&f.stage!=FirstItem&&f.stage!=CommaOrEnd)return false;
      if(f.scope==Match&&!endMatch())return false;
      complete_=--depth_==0;
      return true;
    }
    if(f.stage==CommaOrEnd){
      if(c!=',')return false;
      f.stage=f.array?NeedValue:NeedKey;
      return true;
    }
    if(f.stage==NeedColon){
      if(c!=':')return false;
      f.stage=NeedValue;return true;
    }
    key_=f.stage==FirstKey||f.stage==NeedKey;
    if(key_&&c!='"')return false;
    f.stage=CommaOrEnd;
    if(c=='{'||c=='[')return openContainer(c=='[');
    used_=0;tooLong_=false;
    if(c=='"')lex_=Quoted;
    else if(digit(c)||c=='-'||c=='n'||c=='t'||c=='f'){append(c);lex_=Literal;}
    else return false;
    return true;
  }
public:
  NhlParser(const char* team,bool landing):landing_(landing) {
    if(!team||!abbrev(team))failed_=true;
    else memcpy(team_,team,4);
  }
  bool feed(const char* bytes,size_t len){
    if(failed_)return false;
    for(size_t i=0;i<len;++i)if(!consume(bytes[i])){failed_=true;return false;}
    return true;
  }
  bool finish(Game& out) const {
    if(failed_||!complete_||(!landing_&&!gamesSeen_))return false;
    out=best_;
    return true;
  }
};

static_assert(sizeof(NhlParser)<=2048,"NHL parser stack budget exceeded");
} // namespace gd
