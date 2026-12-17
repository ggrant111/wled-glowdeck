#pragma once
using nvs_handle_t = int;
constexpr int NVS_READONLY=1, NVS_READWRITE=2;
std::vector<uint8_t> blob, staged;
unsigned commits=0;
int nvs_open(const char* name, int mode, nvs_handle_t* h) {
  assert(!strcmp(name,"glowdeck"));
  *h=mode;
  return ESP_OK;
}
int nvs_set_blob(nvs_handle_t h,const char* key,const void* in,size_t n) {
  assert(h==NVS_READWRITE && !strcmp(key,"sports_v2"));
  auto p=static_cast<const uint8_t*>(in);
  staged.assign(p,p+n);
  return ESP_OK;
}
int nvs_commit(nvs_handle_t h) {
  assert(h==NVS_READWRITE);
  blob=staged;
  ++commits;
  return ESP_OK;
}
int nvs_get_blob(nvs_handle_t h,const char* key,void* out,size_t* n) {
  assert(h==NVS_READONLY && !strcmp(key,"sports_v2"));
  if(blob.empty() || blob.size()>*n) return -1;
  *n=blob.size();
  memcpy(out,blob.data(),*n);
  return ESP_OK;
}
void nvs_close(nvs_handle_t) { staged.clear(); }
