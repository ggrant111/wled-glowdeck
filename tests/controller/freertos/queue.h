#pragma once
#include <deque>
struct Slot {
  std::vector<uint8_t> bytes;
  bool full=false;
};
using QueueHandle_t=Slot*;
QueueHandle_t xQueueCreate(unsigned capacity,size_t size) {
  assert(capacity==1);
  static std::deque<Slot> queues;
  queues.emplace_back();
  queues.back().bytes.resize(size);
  return &queues.back();
}
int xQueueOverwrite(QueueHandle_t q,const void* item) {
  memcpy(q->bytes.data(),item,q->bytes.size());
  q->full=true;
  return pdTRUE;
}
int xQueueSend(QueueHandle_t q,const void* item,int) {
  return q->full ? 0 : xQueueOverwrite(q,item);
}
int xQueuePeek(QueueHandle_t q,void* item,int) {
  if(!q->full)return 0;
  memcpy(item,q->bytes.data(),q->bytes.size());
  return pdTRUE;
}
int xQueueReceive(QueueHandle_t q,void* item,int wait) {
  const int got=xQueuePeek(q,item,wait);
  q->full=false;
  return got;
}
