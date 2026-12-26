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
  bool tight=false;
  bool hasParam(String){return tight;}
  String host(){return "local";}
  String match,etag,cache; // If-None-Match from the browser, then the reply's headers
  bool hasHeader(String name){return name!="If-None-Match"||match.length();}
  auto getHeader(String name){header=name=="Origin"?"http://local":name=="If-None-Match"?match:"1";return this;}
  String value(){return header;}
  auto client(){return this;}
  int remoteIP(){return 1;}
  size_t contentLength(){return total;}
  void onDisconnect(std::function<void()> cb){disconnect=cb;}
  String mime,payload;
  void send(int n,String type,String data){code=n;mime=type;payload=data;}
  void send(AsyncWebServerRequest*){}
  void addHeader(String name,String v){if(name=="ETag")etag=v;if(name=="Cache-Control")cache=v;}
  auto beginResponse(int n){code=n;body.clear();return this;}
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
    routes[(method?"POST ":"")+p]=f;
  }
  void post(String path,AsyncWebServerRequest* q){routes.at("POST "+path)(q);}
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
bool jsonLocked=false;
struct JSONBufferGuard {
  bool held;
  JSONBufferGuard(int){held=!jsonLocked;}
  explicit operator bool()const{return held;}
};
unsigned long presetsModifiedTime=0;
int cacheInvalidate=0;
struct Toki {unsigned long second(){return 1234;}} toki;
enum {HTTP_GET,HTTP_POST};
#define PROGMEM
#define GD_HOST_TEST
#include "../../firmware/ui_store.h"
#include "../../firmware/sums.h"
int main(int argc,char** argv){
  using namespace gdu;
  assert(argc==2);
  std::ifstream input(argv[1],std::ios::binary);
  Bytes a(std::istreambuf_iterator<char>(input),{});
  assert(a.size()>96);
  auto& files=WLED_FS.data;
  files["/presets.json"]=Bytes(4000,42);
  // The first checks assume room for two interfaces beside presets and the 48 KiB reserve.
  // Later checks set tighter sizes themselves.
  WLED_FS.capacity=std::max<size_t>(WLED_FS.capacity,4000+49152+2*a.size()+4096);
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
  // The browser keeps both pages and only asks whether they changed.
  assert(q.cache=="no-cache" && q.etag.length()==20);
  const String sportsTag=q.etag;
  q.match=sportsTag;q.code=200;
  page(&q,true);
  assert(q.code==304 && q.body.empty() && q.etag==sportsTag && q.cache=="no-cache");
  page(&q,false); // the other page has its own tag
  assert(!q.body.empty() && q.etag!=sportsTag);
  q.match="";
  receive(&q,a.data(),300,0,a.size());
  q.disconnect();
  assert(!writer && !files.count(staging));
  correctPIN=false;
  upload(a,403);
  correctPIN=true;
  auto sealed=[](Bytes x){SHA256(x.data(),x.size()-32,x.data()+x.size()-32);return x;};
  auto banks=[&](){return int(files.count(bank(0))+files.count(bank(1)));};
  // A valid package grown by n bytes at the end of the Sports stream.
  auto grow=[&](size_t n){
    Bytes x=a;
    x.insert(x.end()-32,n,0);
    uint32_t sports;memcpy(&sports,x.data()+60,4);sports+=n;memcpy(x.data()+60,&sports,4);
    return sealed(x);
  };
  // Room for one interface only: a package for this board replaces the active one.
  WLED_FS.capacity=WLED_FS.usedBytes()+49152+a.size()-1;
  upload(a,200);
  assert(current(h)==0 && banks()==1 && files[bank(0)]==a && files["/presets.json"]==Bytes(4000,42));
  server.get("/gd/status",&q);
  assert(q.payload.find(R"("keep":)"+std::to_string(a.size()-1)+",")!=String::npos);
  assert(q.payload.find(R"("room":)"+std::to_string(2*a.size()-1)+",")!=String::npos);
  // Too big even without the active interface, or built for another board: nothing is removed.
  WLED_FS.capacity=WLED_FS.usedBytes()+49152;
  upload(grow(4096),409);
  assert(current(h)==0 && files[bank(0)]==a);
  Bytes other=a;
  other[8]^=1;
  upload(sealed(other),409);
  assert(current(h)==0 && files[bank(0)]==a);
  // A replacement that fails verification leaves the embedded recovery page.
  WLED_FS.capacity=WLED_FS.usedBytes()+49152+a.size()-1;
  Bytes bad=a;
  bad.back()^=1;
  upload(bad,422);
  assert(current(h)==-1 && banks()==0 && !files.count(marker) && files["/presets.json"]==Bytes(4000,42));
  page(&q,false);
  assert(q.body.empty());
  upload(a,200);
  assert(current(h)==0 && banks()==1);
  // With room for both, the active interface stays until the new one is verified.
  WLED_FS.capacity=std::max<size_t>(262144,WLED_FS.usedBytes()+49152+a.size()+4096);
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
  // The verified package is remembered, but a package removed or replaced with another size from
  // outside is noticed without a restart.
  assert(current(h)==0 && current(h)==0);
  Bytes kept=files[bank(0)];
  files.erase(bank(0));
  assert(current(h)==-1);
  files[bank(0)]=Bytes(kept.begin(),kept.end()-1);
  assert(current(h)==-1);
  files[bank(0)]=kept;
  assert(current(h)==0);

  // 256 KiB filesystem with two legacy packages: the upload prunes the old one first.
  files[bank(1)]=b;
  WLED_FS.capacity=WLED_FS.usedBytes()+49152+a.size()-1;
  upload(b,200);
  assert(current(h)==1 && banks()==1 && files[bank(1)]==b);
  // Without the legacy package there would only be room for one more, as on real 4 MB boards.
  WLED_FS.capacity=WLED_FS.usedBytes()+49152+a.size();
  upload(a,200);
  assert(current(h)==0 && banks()==1);

  // A large presets file: with 60,000 bytes free the package fits only within the presets margin.
  // room() stops at zero, but the old room()+installed() check would have deleted the interface.
  files["/presets.json"]=Bytes(60000,'1');
  WLED_FS.capacity=WLED_FS.usedBytes()+60000;
  server.get("/gd/status",&q);
  assert(q.payload.find(R"("room":)"+std::to_string(a.size()-16384)+",")!=String::npos);
  assert(q.payload.find(R"("keep":0,)")!=String::npos);
  assert(q.payload.find(R"("tight":)"+std::to_string(a.size()+10848)+",")!=String::npos);
  upload(a,409);
  assert(current(h)==0 && banks()==1 && files[bank(0)]==a);
  q.tight=true;
  upload(b,200);
  q.tight=false;
  assert(current(h)>=0 && banks()==1 && files[bank(current(h))]==b && files["/presets.json"]==Bytes(60000,'1'));

  // A full 4 MB board in use: 2.10-era interface, all eight scenes, 26 KB of presets, 217 of 262 KB
  // taken. The next interface must still install over the old one without touching anything else.
  {
    auto saved=files;
    files.clear();
    Bytes old=grow(0);
    assert(old.size()<=154697);
    old=grow(154697-old.size());
    files["/presets.json"]=Bytes(26900,'1');
    WLED_FS.capacity=1<<20;
    upload(old,200);
    files["/other"]=Bytes(217088-WLED_FS.usedBytes(),'2');
    WLED_FS.capacity=262144;
    upload(old,409);
    upload(a,200);
    assert(files[bank(current(h))]==a && files["/presets.json"]==Bytes(26900,'1'));
    files=saved;
  }

  // presets.json compaction removes whitespace outside strings and nothing else.
  auto text=[](const char* t){return Bytes(t,t+strlen(t));};
  const char* padded="{\"0\":{},   \n\"1\":{\"n\":\"a b\",\"x\":[1, 2]}        ,\t\"2\":{\"n\":\"q\\\"  r\\\\\"}}   \r\n";
  const char* compact="{\"0\":{},\"1\":{\"n\":\"a b\",\"x\":[1,2]},\"2\":{\"n\":\"q\\\"  r\\\\\"}}";
  files["/presets.json"]=text(padded);
  WLED_FS.capacity=262144;
  server.get("/gd/presets",&q);
  assert(q.payload.find(R"("size":)"+std::to_string(strlen(padded))+R"(,"compact":)"+std::to_string(strlen(compact))+",")!=String::npos);
  server.post("/gd/presets",&q);
  assert(q.code==200 && files["/presets.json"]==text(compact) && !files.count(presetsTemp) && presetsModifiedTime==1234);
  server.post("/gd/presets",&q);
  assert(q.code==200 && files["/presets.json"]==text(compact));
  // Unbalanced text, a busy WLED or no room for the copy: the original stays as it was.
  for(const char* bad:{"{\"0\":{\"n\":\"x}  ","{\"0\":{}}}  ","{\"0\":[{}   "}){
    files["/presets.json"]=text(bad);
    server.post("/gd/presets",&q);
    assert(q.code==422 && files["/presets.json"]==text(bad) && !files.count(presetsTemp));
  }
  files["/presets.json"]=text(padded);
  jsonLocked=true;
  server.post("/gd/presets",&q);
  jsonLocked=false;
  assert(q.code==422 && files["/presets.json"]==text(padded));
  WLED_FS.capacity=WLED_FS.usedBytes()+strlen(compact)+16383;
  server.post("/gd/presets",&q);
  assert(q.code==422 && files["/presets.json"]==text(padded) && !files.count(presetsTemp));
  correctPIN=false;
  WLED_FS.capacity=262144;
  server.post("/gd/presets",&q);
  correctPIN=true;
  assert(q.code==403 && files["/presets.json"]==text(padded));
  // Release checksums are read in pieces of any size, without a buffer for the whole file.
  {
    const char* text=
      "2b04011b453f8d8f8c7d5d673b63f61ca4f5377242c53c8c18fdbe6ee674a6ca  gd_c3_4m.factory.bin\n"
      "ce79cab4aca0f3b1a34a84fb5e6aeef1b846f5424633cb034087e9f32d1c2771  gd_c3_4m.ota.bin\r\n"
      "0000000000000000000000000000000000000000000000000000000000000000  gd_c3_4m.ota.bin.old\n"
      "FAA0B05E28003F4CB1AFCCBC800ABFCA45B9DDDCC054C89A6B0EEBE1EB6AACA0 *gd_c3_4m.gdu";
    for(size_t step:{size_t(1),size_t(7),size_t(64),size_t(4096)}){
      gdsums::Parser p("gd_c3_4m.ota.bin","gd_c3_4m.gdu");
      for(size_t i=0;i<strlen(text);i+=step)p.feed(text+i,std::min(step,strlen(text)-i));
      p.finish();
      assert(p.found[0] && p.found[1]);
      assert(p.digest[0][0]==0xce && p.digest[0][31]==0x71 && p.digest[1][0]==0xfa && p.digest[1][31]==0xa0);
    }
    gdsums::Parser p("gd_c3_4m.ota.bin","gd_c3_4m.gdu");
    const char* odd="zz04011b453f8d8f8c7d5d673b63f61ca4f5377242c53c8c18fdbe6ee674a6ca  gd_c3_4m.ota.bin\n"
      "ce79cab4aca0f3b1a34a84fb5e6aeef1b846f5424633cb034087e9f32d1c2771 gd_c3_4m.gdu\n";
    p.feed(odd,strlen(odd));
    p.finish();
    assert(!p.found[0] && !p.found[1]);
    std::string longLine(400,'a');
    longLine+="  gd_c3_4m.gdu\n";
    p.feed(longLine.data(),longLine.size());
    p.finish();
    assert(!p.found[1]);
  }
  puts("Filesystem UI checks passed");
}
