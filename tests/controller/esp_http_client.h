#pragma once
#include <algorithm>
struct esp_http_client_config_t {
  const char *url, *user_agent;
  unsigned buffer_size, buffer_size_tx, timeout_ms;
  bool disable_auto_redirect;
  int (*crt_bundle_attach)(void*);
};
struct MockResponse {
  std::string body;
  size_t offset=0;
  int status=200;
} response;
using esp_http_client_handle_t = MockResponse*;
std::vector<std::string> urls;
esp_http_client_handle_t esp_http_client_init(const esp_http_client_config_t* cfg) {
  assert(cfg->crt_bundle_attach && cfg->disable_auto_redirect);
  urls.emplace_back(cfg->url);
  return &response;
}
void esp_http_client_cleanup(MockResponse*) {}
void esp_http_client_set_header(MockResponse*,const char*,const char*) {}
int esp_http_client_open(MockResponse*,int) { return ESP_OK; }
int64_t esp_http_client_fetch_headers(MockResponse* r) { return r->body.size(); }
int esp_http_client_get_status_code(MockResponse* r) { return r->status; }
int esp_http_client_read(MockResponse* r,char* dst,size_t size) {
  const size_t n=std::min({size,size_t(17),r->body.size()-r->offset});
  memcpy(dst,r->body.data()+r->offset,n);
  r->offset+=n;
  return int(n);
}
bool esp_http_client_is_complete_data_received(MockResponse* r) {
  return r->offset==r->body.size();
}
