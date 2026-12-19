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
}
