#pragma once
#include <algorithm>
#include <deque>

using esp_err_t=int;
constexpr int HTTP_EVENT_ON_HEADER=4;
struct esp_http_client_event_t {
  int event_id;
  void* user_data;
  char *header_key, *header_value;
};
struct esp_http_client_config_t {
  const char *url, *user_agent;
  unsigned buffer_size, buffer_size_tx, timeout_ms;
  bool disable_auto_redirect;
  esp_err_t (*event_handler)(esp_http_client_event_t*);
  void* user_data;
  int (*crt_bundle_attach)(void*);
};
struct MockResponse {
  std::string url,body;
  int status=200;
  std::vector<std::string> locations{};
  bool chunked=false;
  size_t offset=0;
};
std::deque<MockResponse> responses;
esp_http_client_config_t client{};
using esp_http_client_handle_t = MockResponse*;
std::vector<std::string> urls;
esp_http_client_handle_t esp_http_client_init(const esp_http_client_config_t* cfg) {
  assert(cfg->crt_bundle_attach && cfg->disable_auto_redirect);
  assert(!client.url && !responses.empty() && responses.front().url==cfg->url);
  client=*cfg;
  urls.emplace_back(cfg->url);
  return &responses.front();
}
void esp_http_client_cleanup(MockResponse* r) {
  assert(client.url && r==&responses.front());
  client={};
  responses.pop_front();
}
void esp_http_client_set_header(MockResponse*,const char*,const char*) {}
int esp_http_client_open(MockResponse*,int) { return ESP_OK; }
int64_t esp_http_client_fetch_headers(MockResponse* r) {
  // The SDK only guarantees the header strings during the event callback.
  for(auto value:r->locations) {
    char key[]="location";
    esp_http_client_event_t e{HTTP_EVENT_ON_HEADER,client.user_data,key,value.data()};
    assert(client.event_handler(&e)==ESP_OK);
  }
  return r->chunked ? 0 : r->body.size();
}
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
