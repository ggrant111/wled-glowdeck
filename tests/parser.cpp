// g++ -std=c++11 -Wall -Wextra -Werror tests/parser.cpp -o /tmp/gd-parser
// /tmp/gd-parser [score.json landing.json TEAM]
#include "../src/NhlParser.h"
#include <algorithm>
#include <cassert>
#include <fstream>
#include <iostream>
#include <iterator>
#include <string>

using namespace gd;
using std::string;
static bool decode(const string& input,const char* team,bool landing,Game& game,size_t chunk=1) {
  NhlParser parser(team,landing);
  for(size_t i=0;i<input.size();i+=chunk)
    if(!parser.feed(input.data()+i,std::min(chunk,input.size()-i)))return false;
  return parser.finish(game);
}

static string match(const string& extra="",const string& state="LIVE") {
  return R"({"id":2026020546,"homeTeam":{"score":1,"abbrev":"DAL"},"awayTeam":{"score":0,"abbrev":"WSH"},)"
    R"("periodDescriptor":{"number":2,"periodType":"REG"},"clock":{"timeRemaining":"20:00","inIntermission":false},)"
    R"("gameState":")"+state+"\""+extra+"}";
}

static string load(const char* path) {
  std::ifstream file(path);
  assert(file);
  return string(std::istreambuf_iterator<char>(file),std::istreambuf_iterator<char>());
}

int main(int argc,char** argv) {
  Game g;
  const string pp=R"(,"situation":{"secondsRemaining":99,"homeTeam":{"strength":4},)"
    R"("awayTeam":{"strength":5,"situationDescriptions":["PP"]},"situationCode":"1541"})";
  const string junk=R"(,"goals":[{"homeTeam":{"score":5,"abbrev":"SEA"},"clock":{"secondsRemaining":0},)"
    R"("situation":{"situationCode":"1451"},"periodDescriptor":{"number":8},"summary":"\u00e9, }{ \" \\ []")"
    R"(,"more":[0.25,-3e-4,true,false,123.00e+18,null,{},[]]}],"padding":")"+string(2000,'A')+"\"";
  const string game=match(pp+junk);
  const string score=R"({"games":[)"+match("","OFF")+","+game+","+match("","FUT")+"]}";
  for(const size_t chunk:{1,2,3,7,513,4096}) {
    assert(decode(score,"WSH",false,g,chunk));
    assert(g.id==2026020546 && g.phase==Live && !g.isHome && !g.inter && !g.ot && !g.so);
    assert(g.strength==Power && g.homeScore==1 && g.awayScore==0 && g.ppSeconds==99);
    assert(g.period==2 && g.seconds==1200 && string(g.clock)=="20:00");
    assert(decode(game,"DAL",true,g,chunk));
    assert(g.strength==Kill && g.isHome);
  }
  assert(decode(match(),"DAL",true,g) && g.strength==Even && g.inferredEven);
  assert(decode(match("","CRIT"),"DAL",true,g) && g.phase==Live);
  assert(decode(match("","OVER"),"DAL",true,g) && g.phase==Final);
  assert(decode(match("","PRE"),"DAL",true,g) && g.phase==Pregame);
  assert(decode(score,"NYR",false,g) && g.id==0);
  assert(!decode(game,"NYR",true,g));
  assert(decode(R"({"games":[]})","DAL",false,g)&&g.id==0);
  assert(!decode(R"({"games":[]})","DAL",true,g));
  assert(!decode(game,"DAL",false,g));
  assert(decode(match(R"(,"situation":{"homeTeam":{"situationDescriptions":["PP"]}})"),"DAL",true,g)&&g.strength==Power);
  assert(decode(match(R"(,"situation":{"situationCode":"1351"})"),"DAL",true,g)&&g.strength==Power);
  assert(decode(match(R"(,"situation":{"situationCode":"1\u003451"})"),"DAL",true,g)&&g.strength==Power);
  assert(decode(match(R"(,"situation":{"situationCode":"1441"})"),"DAL",true,g)&&g.strength==Even&&!g.inferredEven);
  assert(decode(match(R"(,"situation":{"situationCode":"0651"})"),"DAL",true,g)&&g.strength==Unclear);
  assert(decode(match(R"(,"situation":{"situationCode":"123"})"),"DAL",true,g)&&g.strength==Unclear);
  assert(decode(match(R"(,"situation":null)"),"DAL",true,g)&&g.strength==Unclear);
  string tmp=game;
  tmp.replace(tmp.find("false"),5,"true");
  assert(decode(tmp,"DAL",true,g)&&g.inter&&g.strength==Unclear);
  tmp=game;tmp.replace(tmp.find("REG"),3,"SO");
  assert(decode(tmp,"DAL",true,g)&&g.so&&g.strength==Unclear);
  tmp=game;tmp.replace(tmp.find("REG"),3,"OT");
  assert(decode(tmp,"DAL",true,g)&&g.ot);
  tmp=game;tmp.replace(tmp.find("20:00"),5,"");
  assert(decode(tmp,"DAL",true,g)&&g.strength==Unclear);
  tmp=game;tmp.replace(tmp.find("2026020546"),10,"4294967296");
  assert(!decode(tmp,"DAL",true,g));
  tmp=game;tmp.replace(tmp.find("score"),5,"bogus");
  assert(!decode(tmp,"DAL",true,g));
  tmp=game;tmp.replace(tmp.find("periodDescriptor"),16,"bogus");
  assert(!decode(tmp,"DAL",true,g));
  for(const auto* malformed:{"",",", "0","{","[]","{}","{\"games\":[]}{\"games\":[]}","{\"games\":[null]}",
        "{\"games\":[,]}","{\"games\":[{}]}","{\"games\":[],}","{\"games\":[] \"a\":false}","{\"games\":{}}"})
    assert(!decode(malformed,"DAL",false,g));
  for(const auto* invalid:{"[,]","[1,]","truee","01","1e","2.","+1","{\"a\":}","\"\\u00qq\"","\"\\a\""}) {
    assert(!decode(match(string(",\"junk\":")+invalid),"DAL",true,g));
  }
  assert(!decode(match(",\"deep\":"+string(30,'[')+string(30,']')),"DAL",true,g));
  for(size_t i=0;i<score.size();++i)assert(!decode(score.substr(0,i),"DAL",false,g,101));
  std::cout<<"NHL parser passed, "<<sizeof(NhlParser)<<" bytes\n";
  if(argc==4){
    for(int i=1;i<=2;++i){
      assert(decode(load(argv[i]),argv[3],i==2,g));
      std::cout<<argv[i]<<" "<<g.id<<" "<<g.away<<" @ "<<g.home<<" "<<g.clock
               <<" strength="<<int(g.strength)<<" ppSeconds="<<g.ppSeconds<<"\n";
    }
  }
}
