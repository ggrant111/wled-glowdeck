#pragma once
#include <cassert>

inline bool locked = false;
enum LockQuery { LWIP_CORE_LOCK_QUERY_HOLDER };
inline bool sys_thread_tcpip(LockQuery) { return locked; }
inline void LOCK_TCPIP_CORE() { assert(!locked); locked = true; }
inline void UNLOCK_TCPIP_CORE() { assert(locked); locked = false; }
