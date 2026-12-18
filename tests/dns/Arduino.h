#pragma once
#include <cstdint>

struct IPAddress {
  uint32_t addr;
  explicit IPAddress(uint32_t value) : addr(value) {}
  IPAddress(uint8_t, uint8_t, uint8_t, uint8_t) : addr(0) {}
};
