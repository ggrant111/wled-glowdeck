// Host harness for the real store and route callbacks. Pass the generated .gdu as argv[1].
#include <cassert>
#include <cstring>
#include <map>
#include <functional>
#include <vector>
#include <fstream>
#include <openssl/sha.h>
using String=std::string;
using Bytes=std::vector<uint8_t>;
namespace fs {
struct File {
  Bytes* b=nullptr;
  size_t at=0;
  operator bool()const{return b;}
  void close(){b=nullptr;}
  size_t position(){return at;}
  bool seek(size_t n){at=n;return at<=size();}
  size_t size(){return b->size();}
  int read(){return at<size()?(*b)[at++]:-1;}
  size_t read(uint8_t* p,size_t n){
    n=std::min(n,size()-at);
    memcpy(p,b->data()+at,n);
    at+=n;
    return n;
  }
  size_t write(uint8_t c){return write(&c,1);}
  size_t write(uint8_t* p,size_t n){b->insert(b->end(),p,p+n);at+=n;return n;}
};
}
struct Storage {
  std::map<String,Bytes> data;
  size_t capacity=262144;
  bool exists(String p){return data.count(p);}
  fs::File open(String p,String mode){
    if(mode=="w")data[p].clear();
    return {exists(p)?&data[p]:nullptr};
  }
  bool rename(String a,String b){data[b]=data.at(a);return data.erase(a);}
  void remove(String p){data.erase(p);}
  size_t totalBytes(){return capacity;}
  size_t usedBytes(){size_t n=0;for(auto& p:data)n+=p.second.size();return n;}
} WLED_FS;
struct AsyncWebServerRequest {
  fs::File _tempFile;
  size_t total=0;
  int code=0;
  Bytes body;
  std::function<void()> disconnect;
  String header;
  String host(){return "local";}
  bool hasHeader(String){return true;}
  auto getHeader(String name){header=name=="Origin"?"http://local":"1";return this;}
  String value(){return header;}
  auto client(){return this;}
  int remoteIP(){return 1;}
  size_t contentLength(){return total;}
  void onDisconnect(std::function<void()> cb){disconnect=cb;}
  String mime,payload;
  void send(int n,String type,String data){code=n;mime=type;payload=data;}
  void send(AsyncWebServerRequest*){}
  void addHeader(String,String){}
  auto beginResponse_P(int,String,const uint8_t*,size_t){body.clear();return this;}
  template<class F> auto beginResponse(String,size_t n,F cb){
    body.resize(n);
    for(size_t i=0;i<n;){
      auto k=cb(body.data()+i,317,i);
      assert(k && k<=n-i);
      i+=k;
    }
    return this;
  }
};
struct Server {
  std::map<String,std::function<void(AsyncWebServerRequest*)>> routes;
  std::vector<String> gets;
  template<class F,class...Args> void on(String p,int method,F f,Args...){
    if(method==0)gets.push_back(p);
    routes[p]=f;
  }
  void get(String path,AsyncWebServerRequest* q){
    for(auto& p:gets)if(path==p || path.find(p+"/")==0)return routes.at(p)(q);
    assert(false);
  }
} server;
struct Strip {void waitForBus(){}} strip;
bool correctPIN=true;
bool inLocalSubnet(int){return true;}
bool isTrustedSource(AsyncWebServerRequest*,bool){return true;}
void updateFSInfo(){}
enum {HTTP_GET,HTTP_POST};
#define PROGMEM
#include "../../firmware/ui_store.h"
int main(int argc,char** argv){
  using namespace gdu;
  assert(argc==2);
  std::ifstream input(argv[1],std::ios::binary);
  Bytes a(std::istreambuf_iterator<char>(input),{});
  assert(a.size()>96);
  auto& files=WLED_FS.data;
  files["/presets.json"]=Bytes(4000,42);
  files[staging]=Bytes(90000);
  routes();
  assert(!files.count(staging));
  Header h{};
  Request q;
  server.get("/gd/status",&q);
  assert(q.mime=="application/json" && q.payload.find(GD_BOARD)!=String::npos);
  assert(q.payload.find(R"("version":"")")!=String::npos);
  auto upload=[&](Bytes data,int code){
    q.total=data.size();
    for(size_t i=0;i<data.size();i+=523)
      receive(&q,data.data()+i,std::min(size_t(523),data.size()-i),i,data.size());
    install(&q);
    assert(q.code==code && !writer && !files.count(staging));
  };
  assert(current(h)==-1);
  upload(a,200);
  assert(current(h)==0);
  page(&q,false);
  assert(q.body==Bytes(a.begin()+64,a.begin()+64+h.mainSize));
  page(&q,true);
  assert(q.body==Bytes(a.begin()+64+h.mainSize,a.end()-32));
  // Pages use the result verified at install. A package removed or resized outside
  // the installer, for example in WLED's file manager, is checked again.
  files[bank(0)].pop_back();
  page(&q,false);
  assert(q.body.empty() && current(h)==-1);
  files[bank(0)]=a;
  forget();
  page(&q,true);
  assert(current(h)==0 && q.body==Bytes(a.begin()+64+h.mainSize,a.end()-32));
  files.erase(bank(0));
  page(&q,false);
  assert(q.body.empty() && current(h)==-1);
  files[bank(0)]=a;
  forget();
  assert(current(h)==0);
  receive(&q,a.data(),300,0,a.size());
  q.disconnect();
  assert(!writer && !files.count(staging));
  correctPIN=false;
  upload(a,403);
  correctPIN=true;
  WLED_FS.capacity=WLED_FS.usedBytes()+49152+a.size()-1;
  upload(a,409);
  WLED_FS.capacity=262144;
  Bytes b=a;
  b.back()^=1;
  upload(b,422);
  auto seal=[&](){SHA256(b.data(),b.size()-32,b.data()+b.size()-32);};
  b[8]^=1;
  seal();
  upload(b,422);
  assert(current(h)==0 && files[bank(0)]==a);
  b=a;
  b[32]='7';
  seal();
  auto banks=[&](){return int(files.count(bank(0))+files.count(bank(1)));};
  upload(b,200);
  // Only the new interface is kept.
  assert(current(h)==1 && h.version[0]=='7' && banks()==1 && !files.count(bank(0)));
  assert(!server.routes.count("/gd/rollback"));
  server.get("/gd/status",&q);
  assert(q.payload.find("previous")==String::npos && q.payload.find(R"("version":"7)")!=String::npos);
  upload(a,200);
  assert(current(h)==0 && banks()==1 && files[bank(0)]==a && files["/presets.json"]==Bytes(4000,42));
  // A failed install keeps the working interface.
  upload(Bytes(a.begin(),a.end()-1),422);
  assert(current(h)==0 && banks()==1);

  // Older firmware kept the previous interface. Boot removes it and a corrupt one.
  files[bank(1)]=b;
  routes();
  assert(current(h)==0 && banks()==1);
  files[bank(1)]=b;
  files[bank(0)].back()^=1;
  routes();
  assert(current(h)==1 && banks()==1);
  files[bank(1)].back()^=1;
  routes();
  assert(current(h)==-1 && banks()==0 && !files.count(marker));
  upload(a,200);
  assert(current(h)==0 && banks()==1);

  // 256 KiB filesystem with two legacy packages: the upload prunes the old one first.
  files[bank(1)]=b;
  WLED_FS.capacity=WLED_FS.usedBytes()+49152+a.size()-1;
  upload(b,200);
  assert(current(h)==1 && banks()==1 && files[bank(1)]==b);
  // Without the legacy package there would only be room for one more, as on real 4 MB boards.
  WLED_FS.capacity=WLED_FS.usedBytes()+49152+a.size();
  upload(a,200);
  assert(current(h)==0 && banks()==1);
  puts("Filesystem UI checks passed");
}
