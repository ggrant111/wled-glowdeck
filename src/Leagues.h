#pragma once
#include <stdint.h>
#include <string.h>

namespace gd {
enum Kind : uint8_t { Hockey, Basketball, Football, Baseball };
// League 0 uses the official NHL API. The others use ESPN's public site API.
// Settings store the index, so append new leagues only.
struct League {
  const char* code;   // settings and status JSON
  const char* label;  // feed messages
  const char* path;   // ESPN sport/league
  Kind kind;
  uint8_t regulation; // periods, halves or innings before overtime
  bool college;       // daily scoreboard needs the team's conference filter
};
static const League leagues[] = {
  {"nhl","NHL",nullptr,Hockey,3,false},
  {"nba","NBA","basketball/nba",Basketball,4,false},
  {"mlb","MLB","baseball/mlb",Baseball,9,false},
  {"nfl","NFL","football/nfl",Football,4,false},
  {"ncaaf","College football","football/college-football",Football,4,true},
  {"ncaab","College basketball","basketball/mens-college-basketball",Basketball,2,true},
};
static const uint8_t leagueCount=sizeof(leagues)/sizeof(leagues[0]);
inline int leagueIndex(const char* code) {
  if(!code)return -1;
  for(uint8_t i=0;i<leagueCount;++i)if(!strcmp(code,leagues[i].code))return i;
  return -1;
}
}
