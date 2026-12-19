// Host tests for the ESPN site API parser. Fixtures in tests/espn are real
// responses captured in December 2026; the rest are minimal synthetic events.
#include "../src/EspnParser.h"
#include <cassert>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>

using namespace gd;
using std::string;

static string file(const char* name) {
  std::ifstream in(string("tests/espn/")+name);
  assert(in && "run from the repository root");
  std::stringstream s;
  s<<in.rdbuf();
  return s.str();
}
// Feed in small, uneven chunks so tokens split across reads.
static bool parse(const string& body,const char* team,EspnParser::Mode mode,Kind kind,uint8_t regulation,
                  Game& out,uint32_t* group=nullptr,uint32_t now=1797699600) { // 2026-12-19T17:00Z
  EspnParser p(team,mode,kind,regulation,now);
  for(size_t i=0;i<body.size();) {
    const size_t n=std::min<size_t>(1+i%37,body.size()-i);
    if(!p.feed(body.data()+i,n))return false;
    i+=n;
  }
  if(group)*group=p.group();
  return p.finish(out);
}
static string event(const string& state,const string& name,int period,double clock,const string& detail,
                    int away,int home,const string& situation="",const string& date="2026-12-19T18:00Z") {
  return R"({"id":"401","date":")"+date+R"(","name":"Away at Home","status":{"type":{"state":"skip"}},)"
    R"("competitions":[{"id":"401","competitors":[)"
    R"({"homeAway":"home","score":")"+std::to_string(home)+R"(","team":{"id":"20","abbreviation":"HOME","color":"0a0b0c","alternateColor":"ffffff"},"leaders":[{"team":{"id":"99"}}]},)"
    R"({"homeAway":"away","score":")"+std::to_string(away)+R"(","team":{"id":"10","abbreviation":"AWAY","color":"000000"}}],)"
    R"("status":{"clock":)"+std::to_string(clock)+R"(,"displayClock":"1:23","period":)"+std::to_string(period)+
    R"(,"type":{"name":")"+name+R"(","state":")"+state+R"(","shortDetail":")"+detail+R"("}})"+
    (situation.empty()?"":R"(,"situation":)"+situation)+R"(},{"competitors":[{"team":{"id":"10"}}]}]})";
}

static void fixtures() {
  Game g;
  // Live college football, team on the road.
  assert(parse(file("ncaaf-live.json"),"2294",EspnParser::Single,Football,4,g));
  assert(g.id==401874296 && g.phase==Live && !g.isHome && !strcmp(g.away,"IOWA") && !strcmp(g.home,"TENN"));
  assert(g.awayScore==3 && g.homeScore==0 && g.period==1 && g.seconds==483 && !strcmp(g.clock,"8:03"));
  assert(g.strength==Even && g.color[0]==0x231f20 && g.color[1]==0xff8200 && g.alt[1]==0xffffff);
  // A single event that doesn't include the team is an error.
  assert(!parse(file("ncaaf-live.json"),"99",EspnParser::Single,Football,4,g));
  // Live men's college basketball: halves, so period 2 is regulation's last.
  assert(parse(file("ncaab-live.json"),"2305",EspnParser::Single,Basketball,2,g));
  assert(g.phase==Live && !strcmp(g.away,"KU") && g.awayScore==21 && g.homeScore==12 && !g.ot);
  // Team endpoint: conference and the next scheduled game.
  uint32_t group=0;
  assert(parse(file("ncaab-team.json"),"2305",EspnParser::TeamInfo,Basketball,2,g,&group));
  assert(group==8 && g.id==401909794 && g.phase==Future && g.isHome && !strcmp(g.startUTC,"2026-12-22T23:00:00Z"));
  // Daily NBA scoreboard: pick the team's game; other teams have none.
  assert(parse(file("nba-board.json"),"13",EspnParser::Board,Basketball,4,g));
  assert(g.id==401910148 && g.phase==Future && !strcmp(g.away,"LAL") && !strcmp(g.home,"DEN"));
  assert(parse(file("nba-board.json"),"25",EspnParser::Board,Basketball,4,g) && !g.id);
  // Within 45 minutes of the start time the game is in its pregame window.
  assert(parse(file("nba-board.json"),"30",EspnParser::Board,Basketball,4,g,nullptr,1797721200-40*60));
  assert(g.id==401910145 && g.phase==Pregame);
  // MLB final.
  assert(parse(file("mlb-final.json"),"15",EspnParser::Single,Baseball,9,g));
  assert(g.phase==Final && g.isHome && g.homeScore==6 && g.awayScore==2 && g.period==9 && !g.ot);
}

static void rules() {
  Game g;
  // Red zone belongs to whoever has the ball.
  const string zone=R"({"possession":"20","isRedZone":true,"down":1})";
  assert(parse(event("in","STATUS_IN_PROGRESS",2,300,"5:00 - 2nd",7,3,zone),"20",EspnParser::Single,Football,4,g));
  assert(g.strength==Power && g.isHome && g.color[0]==0x111111);
  assert(parse(event("in","STATUS_IN_PROGRESS",2,300,"5:00 - 2nd",7,3,zone),"10",EspnParser::Single,Football,4,g));
  assert(g.strength==Kill && g.color[0]==0x111111 && !g.alt[0]);
  assert(parse(event("in","STATUS_IN_PROGRESS",5,300,"OT",7,7),"10",EspnParser::Single,Football,4,g) && g.ot);
  // Halftime and quarter breaks.
  assert(parse(event("in","STATUS_HALFTIME",2,0,"Halftime",7,3,zone),"20",EspnParser::Single,Football,4,g));
  assert(g.inter && g.strength==Even);
  assert(parse(event("in","STATUS_END_PERIOD",1,0,"End of 1st",20,22),"20",EspnParser::Single,Basketball,4,g) && g.inter);
  // Baseball: runners on second or third for the batting team.
  const string risp=R"({"onFirst":false,"onSecond":true,"onThird":false,"outs":1})";
  assert(parse(event("in","STATUS_IN_PROGRESS",5,0,"Bot 5th",1,2,risp),"20",EspnParser::Single,Baseball,9,g));
  assert(g.strength==Power && !g.inter && !strcmp(g.clock,"Bot 5th"));
  assert(parse(event("in","STATUS_IN_PROGRESS",5,0,"Top 5th",1,2,risp),"20",EspnParser::Single,Baseball,9,g));
  assert(g.strength==Kill);
  assert(parse(event("in","STATUS_IN_PROGRESS",5,0,"Mid 5th",1,2,risp),"20",EspnParser::Single,Baseball,9,g));
  assert(g.inter && g.strength==Even);
  assert(parse(event("in","STATUS_IN_PROGRESS",10,0,"Top 10th",3,3),"20",EspnParser::Single,Baseball,9,g) && g.ot);
  // Basketball crunch time: last two minutes of regulation or overtime, within five.
  assert(parse(event("in","STATUS_IN_PROGRESS",4,95.5,"1:35 - 4th",98,101),"10",EspnParser::Single,Basketball,4,g));
  assert(g.strength==Power && g.seconds==95);
  assert(parse(event("in","STATUS_IN_PROGRESS",4,95,"1:35 - 4th",90,101),"10",EspnParser::Single,Basketball,4,g));
  assert(g.strength==Even);
  assert(parse(event("in","STATUS_IN_PROGRESS",3,95,"1:35 - 3rd",98,101),"10",EspnParser::Single,Basketball,4,g));
  assert(g.strength==Even);
  // Postponed games are ignored on a scoreboard and rejected as a single event.
  const string board=R"({"leagues":[],"events":[)"+event("post","STATUS_POSTPONED",0,0,"Postponed",0,0)+"]}";
  assert(parse(board,"20",EspnParser::Board,Football,4,g) && !g.id);
  assert(!parse(event("post","STATUS_POSTPONED",0,0,"Postponed",0,0),"20",EspnParser::Single,Football,4,g));
  // A live board game beats a later scheduled one.
  const string two=R"({"events":[)"+event("pre","STATUS_SCHEDULED",0,0,"",0,0,"","2026-12-20T18:00Z")+","+
    event("in","STATUS_IN_PROGRESS",1,600,"10:00 - 1st",0,2)+"]}";
  assert(parse(two,"20",EspnParser::Board,Basketball,4,g) && g.phase==Live);
  // Malformed input.
  assert(!parse(R"({"events":[})","20",EspnParser::Board,Football,4,g));
  assert(!parse(R"({"events":[]}x)","20",EspnParser::Board,Football,4,g));
  assert(!parse(R"({"teams":[]})","20",EspnParser::Board,Football,4,g));
  assert(!parse(event("in","STATUS_IN_PROGRESS",1,0,"",1,1),"abc",EspnParser::Single,Football,4,g));
}

int main() {
  fixtures();
  rules();
  std::cout<<"ESPN parser passed, "<<sizeof(EspnParser)<<" bytes\n";
}
