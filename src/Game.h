#pragma once
#include <stdint.h>

namespace gd {
enum Phase : uint8_t { Unknown, Future, Pregame, Live, Final };
enum Strength : uint8_t { Unclear, Even, Power, Kill };
struct Game {
  uint32_t id = 0;
  Phase phase = Unknown;  // CRIT maps to Live, OVER/OFF map to Final
  char away[4] = {}, home[4] = {}, clock[9] = {};
  char startUTC[21] = {}; // YYYY-MM-DDTHH:MM:SSZ, empty when missing or malformed
  int8_t awayScore = -1, homeScore = -1;
  uint8_t period = 0;
  bool inter = false, ot = false, so = false, isHome = false;
  Strength strength = Unclear; // relative to user's selected team
  bool inferredEven = false;  // Landing usually omits situation at even strength
  int16_t seconds = -1;   // remaining on period clock
  int16_t ppSeconds = -1; // NHL situation.secondsRemaining when provided
};
}
