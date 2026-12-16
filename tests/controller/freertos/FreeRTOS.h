#pragma once
constexpr int pdTRUE=1, pdPASS=1;
// Defer the task until the test provides a reply, just as a network read
// can finish after Stop, a team change or a new Start.
std::function<void()> workerTask;
int xTaskCreate(void (*fn)(void*),const char*,unsigned,void* arg,int,void*) {
  assert(!workerTask);
  workerTask=[=]{fn(arg);};
  return pdPASS;
}
void vTaskDelete(void*) {}
