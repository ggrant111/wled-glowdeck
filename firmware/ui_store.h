// GlowDeck UI ABI 1: 64-byte header, two gzip streams and a SHA-256 trailer.
// All filesystem operations are serialized by the AsyncTCP server callbacks.
// One interface is kept. Uploads alternate between two file names so the active package
// stays usable until its replacement is verified, then the replaced file is deleted.
#pragma once
#include <mbedtls/md.h>
#include "gd_recovery.h"
namespace gdu {
using Request = AsyncWebServerRequest;
struct Header {
  char magic[8], board[24], version[24];
  uint32_t mainSize, sportsSize;
};
static_assert(sizeof(Header)==64, "UI header layout");
constexpr size_t maxSize=160*1024;
constexpr char staging[]="/gd-next.gdu";
constexpr char marker[]="/gd-active";
constexpr char temp[]="/gd-switch";
const char* bank(int n){return n?"/gd-b.gdu":"/gd-a.gdu";}
Request* writer=nullptr;
bool failed=false;
bool valid(fs::File &f, Header &h){
  if(!f || f.size()<96 || f.size()>maxSize || !f.seek(0) ||
     f.read((uint8_t*)&h,sizeof(h))!=sizeof(h) || memcmp(h.magic,"GDU2501!",8) ||
     strncmp(h.board,GD_BOARD,sizeof(h.board)) || !h.version[0] || h.version[23] ||
     h.mainSize<20 || h.sportsSize<20 || h.mainSize>maxSize || h.sportsSize>maxSize ||
     f.size()!=96+h.mainSize+h.sportsSize) return false;
  for(char c:h.version) if(c && !isalnum((unsigned char)c) && c!='.' && c!='-') return false;
  for(size_t start:{size_t(64),size_t(64+h.mainSize)})
    if(!f.seek(start) || f.read()!=31 || f.read()!=139 || f.read()!=8) return false;
  if(!f.seek(0)) return false;
  mbedtls_md_context_t ctx;
  mbedtls_md_init(&ctx);
  auto info=mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
  bool ok=info && !mbedtls_md_setup(&ctx,info,0) && !mbedtls_md_starts(&ctx);
  uint8_t buf[512],digest[32];
  size_t left=f.size()-32;
  while(ok && left){
    size_t n=left>sizeof(buf)?sizeof(buf):left;
    ok=f.read(buf,n)==n && !mbedtls_md_update(&ctx,buf,n);
    left-=n;
  }
  ok=ok && !mbedtls_md_finish(&ctx,digest) && f.read(buf,32)==32 && !memcmp(buf,digest,32);
  mbedtls_md_free(&ctx);
  return ok;
}
bool readBank(int n,Header &h){
  if(!WLED_FS.exists(bank(n)))return false;
  auto f=WLED_FS.open(bank(n),"r");
  return valid(f,h);
}
int scan(Header &h){
  int n=0;
  if(WLED_FS.exists(marker)){
    auto f=WLED_FS.open(marker,"r");
    if(f && f.read()=='B')n=1;
  }
  if(readBank(n,h))return n;
  return readBank(1-n,h)?1-n:-1;
}
// The full SHA-256 check reads the whole package from flash. Run it at boot, after an
// install and when a served file no longer matches, not on every page request.
constexpr int unknown=-2;
int active=unknown;
Header activeHeader{};
void forget(){active=unknown;}
int current(Header &h){
  if(active==unknown)active=scan(activeHeader);
  if(active>=0)h=activeHeader;
  return active;
}
// Open the active package. If it was changed outside the installer, for example through
// WLED's file manager, verify the files again once.
int openActive(Header &h,fs::File &f){
  for(int pass=0;pass<2;pass++){
    int n=current(h);
    if(n<0)return n;
    f=WLED_FS.open(bank(n),"r");
    if(f && f.size()==96+h.mainSize+h.sportsSize)return n;
    if(f)f.close();
    forget();
  }
  return -1;
}
bool selectBank(int n){
  auto f=WLED_FS.open(temp,"w");
  if(!f || f.write(uint8_t('A'+n))!=1)return false;
  f.close();
  return WLED_FS.rename(temp,marker);
}
// Delete every package except the active one, including leftovers from older firmware that
// kept a previous interface for rollback, from an interrupted install or from corruption.
void prune(){
  Header h{};
  int n=current(h);
  for(int i=0;i<2;i++)
    if(i!=n && WLED_FS.exists(bank(i)))WLED_FS.remove(bank(i));
  if(n<0 && WLED_FS.exists(marker))WLED_FS.remove(marker);
}
void recovery(Request* q){
  auto res=q->beginResponse_P(200,"text/html; charset=utf-8",gdRecovery,sizeof(gdRecovery));
  res->addHeader("Cache-Control","no-store");
  res->addHeader("Content-Encoding","gzip");
  q->send(res);
}
void page(Request* q,bool sports){
  strip.waitForBus();
  Header h{};
  fs::File f;
  if(openActive(h,f)<0)return recovery(q);
  const size_t start=64+(sports?h.mainSize:0);
  const size_t size=sports?h.sportsSize:h.mainSize;
  if(!f.seek(start)){forget();return recovery(q);}
  auto res=q->beginResponse("text/html; charset=utf-8",size,
    [f,start,size](uint8_t *buf,size_t len,size_t at) mutable -> size_t {
      if(at>=size || (f.position()!=start+at && !f.seek(start+at)))return 0;
      return f.read(buf,len<size-at?len:size-at);
    });
  res->addHeader("Content-Encoding","gzip");
  res->addHeader("Cache-Control","no-store");
  q->send(res);
}
size_t room(){
  size_t reserve=49152;
  if(WLED_FS.exists("/presets.json")){
    auto f=WLED_FS.open("/presets.json","r");
    if(f && f.size()+16384>reserve)reserve=f.size()+16384;
  }
  size_t used=WLED_FS.usedBytes()+reserve,total=WLED_FS.totalBytes();
  return total>used?total-used:0;
}
bool allowed(Request* q){
  if(!q->hasHeader("Origin") || q->getHeader("Origin")->value()!=String("http://")+q->host())return false;
  return correctPIN && inLocalSubnet(q->client()->remoteIP()) && isTrustedSource(q,true)
    && q->hasHeader("X-GlowDeck") && q->getHeader("X-GlowDeck")->value()=="1";
}
void finish(Request* q){
  if(writer!=q)return;
  q->_tempFile.close();
  if(WLED_FS.exists(staging))WLED_FS.remove(staging);
  writer=nullptr;
  updateFSInfo();
}
void receive(Request* q,uint8_t* data,size_t len,size_t index,size_t total){
  if(!index){
    if(writer || !allowed(q) || total<96 || total>maxSize)return;
    prune();
    if(total>room())return;
    writer=q;
    q->onDisconnect([q](){finish(q);});
    q->_tempFile=WLED_FS.open(staging,"w");
    failed=!q->_tempFile;
  }
  if(writer!=q || failed)return;
  if(index+len>total || q->_tempFile.position()!=index || q->_tempFile.write(data,len)!=len)failed=true;
}
void install(Request* q){
  if(!allowed(q)){finish(q);q->send(403,"text/plain","Unlock WLED settings and use the local network.");return;}
  if(writer!=q){q->send(409,"text/plain","Storage low, invalid size or upload busy.");return;}
  bool ok=!failed && q->_tempFile.position()==q->contentLength();
  q->_tempFile.close();
  Header h{};
  auto f=WLED_FS.open(staging,"r");
  ok=ok && valid(f,h);
  f.close();
  if(ok){
    int dst=current(h)==0?1:0;
    ok=WLED_FS.rename(staging,bank(dst)) && readBank(dst,h) && selectBank(dst);
  }
  forget();
  prune();
  finish(q);
  q->send(ok?200:422,"text/plain",ok?"Interface installed.":"Check package, board and free space.");
}
void routes(){
  forget();
  // Reclaim partial uploads after a reset, before the first free-space check.
  if(WLED_FS.exists(staging))WLED_FS.remove(staging);
  if(WLED_FS.exists(temp))WLED_FS.remove(temp);
  prune();
  server.on("/sports",HTTP_GET,[](Request* q){page(q,true);});
  server.on("/gd/status",HTTP_GET,[](Request* q){
    Header h{};
    int n=current(h);
    char out[160];
    snprintf(out,sizeof(out),"{\"board\":\"%s\",\"version\":\"%s\",\"room\":%u}",
      GD_BOARD,n<0?"":h.version,unsigned(room()));
    q->send(200,"application/json",out);
  });
  server.on("/gd/install",HTTP_POST,install,nullptr,receive);
  // ESPAsyncWebServer matches subpaths too. Keep this after /gd/status.
  server.on("/gd",HTTP_GET,recovery);
}
}
