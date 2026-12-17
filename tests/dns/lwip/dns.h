#pragma once
#include <cstdint>
#include <lwip/err.h>

struct ip_addr_t {
  struct { struct { uint32_t addr; } ip4; } u_addr;
};
using dns_found_callback = void (*)(const char*, const ip_addr_t*, void*);
err_t dns_gethostbyname(const char*, ip_addr_t*, dns_found_callback, void*);
