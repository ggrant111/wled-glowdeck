#pragma once
#include <stdint.h>

namespace gd {
enum Phase : uint8_t { Unknown, Future, Pregame, Live, Final };
// Relative to the user's team. Hockey: power play / penalty kill. Football:
// own / opponent red zone. Baseball: own / opponent runners in scoring
// position. Basketball: Power marks crunch time.
enum Strength : uint8_t { Unclear, Even, Power, Kill };
struct Game {
  uint32_t id = 0;
  Phase phase = Unknown;  // CRIT maps to Live, OVER/OFF map to Final
  char away[7] = {}, home[7] = {}, clock[9] = {};
  char startUTC[21] = {}; // YYYY-MM-DDTHH:MM:SSZ, empty when missing or malformed
  int16_t awayScore = -1, homeScore = -1;
  uint8_t period = 0;
  bool inter = false, ot = false, so = false, isHome = false;
  Strength strength = Unclear; // relative to user's selected team
  bool inferredEven = false;  // Landing usually omits situation at even strength
  int16_t seconds = -1;   // remaining on period clock
  int16_t ppSeconds = -1; // NHL situation.secondsRemaining when provided
  uint32_t color[2] = {}, alt[2] = {}; // ESPN team colors, away then home; 0 when unknown
};
// "YYYY-MM-DDTHH:MM:SSZ" (already validated, as in Game::startUTC) to Unix UTC
// seconds. 0 when the date is out of range.
inline uint32_t unixTime(const char* s) {
  auto num=[](const char* p,int n){int v=0;while(n--)v=v*10+(*p++-'0');return v;};
  int y=num(s,4),m=num(s+5,2),d=num(s+8,2);
  if(m<1||m>12||d<1||d>31||y<2000)return 0;
  // days from civil (Howard Hinnant)
  y-=m<=2;
  const int era=y/400, yoe=y-era*400, doy=(153*(m+(m>2?-3:9))+2)/5+d-1;
  const long days=long(era)*146097+long(yoe)*365+yoe/4-yoe/100+doy-719468;
  return uint32_t(days*86400L+num(s+11,2)*3600L+num(s+14,2)*60L+num(s+17,2));
}
}
