#define ARDUINO_ARCH_ESP32 1
#define CONFIG_LWIP_TCPIP_CORE_LOCKING 1
#include <iostream>

// Keep host warning exceptions local to the upstream WLED header.
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wignored-qualifiers"
#pragma GCC diagnostic ignored "-Wunused-parameter"
#include <asyncDNS.h>
#pragma GCC diagnostic pop
#include <lwip/tcpip.h>

static err_t reply;
static dns_found_callback pending;
static void* context;
static const ip_addr_t address = {{{0x01020304}}};

err_t dns_gethostbyname(const char*, ip_addr_t* out, dns_found_callback callback, void* arg) {
  assert(locked); // An uncached lookup can trigger the ESP-IDF core lock assertion.
  if (reply == ERR_OK) *out = address;
  if (reply == ERR_INPROGRESS) {
    pending = callback;
    context = arg;
  }
  return reply;
}

int main() {
  using Result = AsyncDNS::result;
  for (bool alreadyHeld : {false, true}) {
    if (alreadyHeld) LOCK_TCPIP_CORE();
    reply = ERR_OK;
    auto cached = AsyncDNS::query("pool.ntp.org");
    assert(locked == alreadyHeld && cached->status() == Result::Success);
    assert(cached->getIP().addr == address.u_addr.ip4.addr);

    reply = ERR_MEM;
    auto failed = AsyncDNS::query("pool.ntp.org");
    assert(locked == alreadyHeld && failed->status() == Result::Error);
    assert(failed->getErrorCount() == 1);

    reply = ERR_INPROGRESS;
    auto lookup = AsyncDNS::query("pool.ntp.org");
    assert(locked == alreadyHeld && lookup->status() == Result::Busy);
    if (alreadyHeld) UNLOCK_TCPIP_CORE();

    // The TCP/IP thread completes the lookup after query() returns.
    LOCK_TCPIP_CORE();
    pending("pool.ntp.org", &address, context);
    UNLOCK_TCPIP_CORE();
    assert(lookup->status() == Result::Success && lookup.use_count() == 1);
    assert(lookup->getIP().addr == address.u_addr.ip4.addr);
  }
  std::cout << "WLED DNS lock tests passed\n";
}
