// GlowDeck UI ABI 1: 64-byte header, two gzip streams and a SHA-256 trailer.
// Uploads run in the AsyncTCP server callbacks. A GitHub download (gd_remote.h) runs in its own
// task and holds `fetching`, so only one of them uses the staging file at a time.
// One interface is kept. Uploads alternate between two file names so the active package
// stays usable until its replacement is verified, then the replaced file is deleted.
// When storage cannot hold both, an upload whose header matches this board deletes the
// active package first. If that upload then fails, the embedded recovery page is served.
#pragma once
#include <mbedtls/md.h>
#ifdef GD_HOST_TEST
#include <mutex>
#endif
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
// Header checks that need no file access: magic, board, version and sizes against the total.
bool headerOk(const Header &h, size_t total){
  if(total<96 || total>maxSize || memcmp(h.magic,"GDU2501!",8) ||
     strncmp(h.board,GD_BOARD,sizeof(h.board)) || !h.version[0] || h.version[23] ||
     h.mainSize<20 || h.sportsSize<20 || h.mainSize>maxSize || h.sportsSize>maxSize ||
     total!=96+h.mainSize+h.sportsSize) return false;
  for(char c:h.version) if(c && !isalnum((unsigned char)c) && c!='.' && c!='-') return false;
  return true;
}
bool valid(fs::File &f, Header &h){
  if(!f || f.size()<96 || f.size()>maxSize || !f.seek(0) ||
     f.read((uint8_t*)&h,sizeof(h))!=sizeof(h) || !headerOk(h,f.size())) return false;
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
// The last package that passed valid(), by bank and size. /gd/status and every page load look up
// the active package; hashing 100 KB each time is slow, above all while a GitHub download writes
// to the same filesystem. Any change made here forgets it, and so does a restart. A file replaced
// from outside (/edit) with a different size is verified again.
struct Verified { int bank=-1; size_t size=0; Header h{}; };
Verified verified;
// The download task and the web server both read it. On the controller a FreeRTOS critical
// section guards the few bytes; std::mutex costs about 48 KB of flash on the original ESP32.
#ifdef GD_HOST_TEST
std::mutex verifiedMutex;
struct Guard { std::lock_guard<std::mutex> g{verifiedMutex}; };
#else
portMUX_TYPE verifiedMux=portMUX_INITIALIZER_UNLOCKED;
struct Guard { Guard(){taskENTER_CRITICAL(&verifiedMux);} ~Guard(){taskEXIT_CRITICAL(&verifiedMux);} };
#endif
void forget(){Guard g;verified.bank=-1;}
bool readBank(int n,Header &h){
  if(!WLED_FS.exists(bank(n)))return false;
  auto f=WLED_FS.open(bank(n),"r");
  if(!f)return false;
  const size_t size=f.size();
  {
    Guard g;
    if(verified.bank==n && verified.size==size){h=verified.h;return true;}
  }
  if(!valid(f,h))return false;
  Guard g;
  verified.bank=n;
  verified.size=size;
  verified.h=h;
  return true;
}
int current(Header &h){
  int n=0;
  if(WLED_FS.exists(marker)){
    auto f=WLED_FS.open(marker,"r");
    if(f && f.read()=='B')n=1;
  }
  if(readBank(n,h))return n;
  return readBank(1-n,h)?1-n:-1;
}
bool selectBank(int n){
  forget();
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
    if(i!=n && WLED_FS.exists(bank(i))){forget();WLED_FS.remove(bank(i));}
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
  int n=current(h);
  if(n<0)return recovery(q);
  auto f=WLED_FS.open(bank(n),"r");
  const size_t start=64+(sports?h.mainSize:0);
  const size_t size=sports?h.sportsSize:h.mainSize;
  // The package's own digest names this version. The browser keeps the page and asks each time
  // whether it changed; an unchanged page costs a few bytes instead of the whole download.
  uint8_t digest[8];
  if(!f || !f.seek(f.size()-32) || f.read(digest,8)!=8 || !f.seek(start))return recovery(q);
  char tag[24];
  snprintf(tag,sizeof(tag),"\"%02x%02x%02x%02x%02x%02x%02x%02x-%c\"",digest[0],digest[1],digest[2],digest[3],
    digest[4],digest[5],digest[6],digest[7],sports?'s':'m');
  auto known=q->hasHeader("If-None-Match")?q->getHeader("If-None-Match"):nullptr;
  if(known && known->value()==tag){
    auto same=q->beginResponse(304);
    same->addHeader("ETag",tag);
    same->addHeader("Cache-Control","no-cache");
    q->send(same);
    return;
  }
  auto res=q->beginResponse("text/html; charset=utf-8",size,
    [f,start,size](uint8_t *buf,size_t len,size_t at) mutable -> size_t {
      if(at>=size || (f.position()!=start+at && !f.seek(start+at)))return 0;
      return f.read(buf,len<size-at?len:size-at);
    });
  res->addHeader("Content-Encoding","gzip");
  res->addHeader("ETag",tag);
  res->addHeader("Cache-Control","no-cache");
  q->send(res);
}
// LittleFS allocates whole blocks, so deleting a file frees its size rounded up.
#ifdef GD_HOST_TEST
constexpr size_t blockSize=1;
#else
constexpr size_t blockSize=4096;
#endif
size_t presetsSize(){
  if(!WLED_FS.exists("/presets.json"))return 0;
  auto f=WLED_FS.open("/presets.json","r");
  return f?f.size():0;
}
size_t freeBytes(){
  const size_t used=WLED_FS.usedBytes(),total=WLED_FS.totalBytes();
  return total>used?total-used:0;
}
// Space a package may use. Normally 48 KiB or the presets size plus 16 KiB stay free, so WLED
// can rewrite presets.json. With `tight` (the user agreed on /gd) only the 48 KiB floor stays.
size_t reserve(bool tight){
  return tight || presetsSize()+16384<49152?49152:presetsSize()+16384;
}
size_t room(bool tight=false){
  const size_t free=freeBytes(),r=reserve(tight);
  return free>r?free-r:0;
}
// Bytes the active package occupies, which an upload may reclaim.
size_t installed(){
  Header h{};
  int n=current(h);
  if(n<0)return 0;
  auto f=WLED_FS.open(bank(n),"r");
  return f?(f.size()+blockSize-1)/blockSize*blockSize:0;
}
// Largest package that installs once the active one is deleted. Not room()+installed(): room()
// stops at zero, and with a large presets file that sum would promise space that is not there.
size_t capacity(bool tight=false){
  const size_t have=freeBytes()+installed(),r=reserve(tight);
  return have>r?have-r:0;
}
// Delete the active package and its marker; afterwards page() serves recovery.
void dropActive(){
  forget();
  for(int i=0;i<2;i++)if(WLED_FS.exists(bank(i)))WLED_FS.remove(bank(i));
  if(WLED_FS.exists(marker))WLED_FS.remove(marker);
  updateFSInfo();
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
// Make room for a package of `total` bytes and open the staging file. `head` holds the first
// `len` bytes. Without room for both, the active interface is deleted first, but only for a
// package whose header matches this board and that fits once the old one is gone.
bool begin(fs::File &file,const uint8_t* head,size_t len,size_t total,bool tight=false){
  if(total<96 || total>maxSize)return false;
  prune();
  if(total>room(tight)){
    Header h{};
    if(len<sizeof(h))return false;
    memcpy(&h,head,sizeof(h));
    if(!headerOk(h,total) || total>capacity(tight))return false;
    dropActive();
    if(total>room(tight))return false;
  }
  file=WLED_FS.open(staging,"w");
  return bool(file);
}
// Verify the staged package, make it the active interface and delete every other copy.
bool commit(){
  forget();
  Header h{};
  auto f=WLED_FS.open(staging,"r");
  bool ok=valid(f,h);
  f.close();
  if(ok){
    int dst=current(h)==0?1:0;
    ok=WLED_FS.rename(staging,bank(dst)) && readBank(dst,h) && selectBank(dst);
  }
  prune();
  if(WLED_FS.exists(staging))WLED_FS.remove(staging);
  updateFSInfo();
  return ok;
}
// Set while a GitHub download owns the staging file (see gd_remote.h).
volatile bool fetching=false;
void receive(Request* q,uint8_t* data,size_t len,size_t index,size_t total){
  if(!index){
    if(writer || fetching || !allowed(q) || !begin(q->_tempFile,data,len,total,q->hasParam("tight")))return;
    writer=q;
    q->onDisconnect([q](){finish(q);});
    failed=false;
  }
  if(writer!=q || failed)return;
  if(index+len>total || q->_tempFile.position()!=index || q->_tempFile.write(data,len)!=len)failed=true;
}
void install(Request* q){
  if(!allowed(q)){finish(q);q->send(403,"text/plain","Unlock settings and use the local network.");return;}
  if(writer!=q){q->send(409,"text/plain","Storage low, invalid size or upload busy.");return;}
  bool ok=!failed && q->_tempFile.position()==q->contentLength();
  q->_tempFile.close();
  ok=ok && commit();
  finish(q);
  q->send(ok?200:422,"text/plain",ok?"Interface installed.":"Check package, board and free space.");
}
// presets.json compaction. WLED never shrinks presets.json: it blanks replaced or deleted
// presets with spaces and appends the new version. Copying the file without whitespace outside
// strings keeps every preset byte for byte. The copy is written next to the original and then
// renamed over it, so a failure at any point leaves the original in place.
constexpr char presetsTemp[]="/gd-presets.tmp";
// Size of presets.json without whitespace, or -1 if its brackets or strings are unbalanced.
// Writes the compact text to `out` when it is given.
long minify(fs::File &in,fs::File* out){
  uint8_t buf[256],o[256];
  size_t on=0;
  long total=0;
  int depth=0;
  bool str=false,esc=false;
  if(!in.seek(0))return -1;
  for(size_t n;(n=in.read(buf,sizeof(buf)))>0;){
    for(size_t i=0;i<n;i++){
      const uint8_t c=buf[i];
      if(str){
        if(esc)esc=false;
        else if(c=='\\')esc=true;
        else if(c=='"')str=false;
      }
      else if(c==' ' || c=='\n' || c=='\r' || c=='\t')continue;
      else if(c=='"')str=true;
      else if(c=='{' || c=='[')depth++;
      else if((c=='}' || c==']') && --depth<0)return -1;
      else if(!c)return -1;
      total++;
      if(out){
        o[on++]=c;
        if(on==sizeof(o)){if(out->write(o,on)!=on)return -1;on=0;}
      }
    }
  }
  if(str || depth)return -1;
  if(out && on && out->write(o,on)!=on)return -1;
  return total;
}
// Compact presets.json. Returns nullptr on success or the reason it was left unchanged.
const char* compactPresets(){
  // Preset saves and deletions hold the JSON buffer lock; hold it so none can run meanwhile.
  JSONBufferGuard lock(24);
  if(!lock)return "The controller is busy. Try again.";
  if(!WLED_FS.exists("/presets.json"))return "There is no presets file.";
  auto in=WLED_FS.open("/presets.json","r");
  const long size=minify(in,nullptr);
  if(size<0)return "presets.json is not valid JSON. It was left unchanged.";
  if(size_t(size)+16384>freeBytes())return "Not enough free space to write the compact copy. Remove a file and try again.";
  auto out=WLED_FS.open(presetsTemp,"w");
  bool ok=out && minify(in,&out)==size;
  in.close();
  out.close();
  if(ok){
    // Read the copy back: it must already be compact, the same size and balanced.
    auto check=WLED_FS.open(presetsTemp,"r");
    ok=check && check.size()==size_t(size) && minify(check,nullptr)==size;
    check.close();
  }
  ok=ok && WLED_FS.rename(presetsTemp,"/presets.json");
  if(WLED_FS.exists(presetsTemp))WLED_FS.remove(presetsTemp);
  if(ok){
    presetsModifiedTime=toki.second();
    cacheInvalidate++;
  }
  updateFSInfo();
  return ok?nullptr:"Could not write the compact copy. presets.json is unchanged.";
}
} // namespace gdu
#ifndef GD_HOST_TEST
#include "gd_remote.h"
#endif
namespace gdu {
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
    // room: largest package an update can install (the active one may be replaced).
    // keep: largest package that installs while the active interface stays in place.
    const size_t keep=room();
    // tight: largest package that installs when the user lets it use the presets margin.
    char out[640];
    snprintf(out,sizeof(out),"{\"board\":\"%s\",\"version\":\"%s\",\"room\":%u,\"keep\":%u,\"tight\":%u,\"free\":%u,\"presets\":%u}",
      GD_BOARD,n<0?"":h.version,unsigned(capacity()),unsigned(keep),unsigned(capacity(true)),
      unsigned(freeBytes()),unsigned(presetsSize()));
#ifndef GD_HOST_TEST
    // Firmware version and the GitHub download state, appended before the closing brace.
    remote::status(out+strlen(out)-1,sizeof(out)-strlen(out)+1);
#endif
    q->send(200,"application/json",out);
  });
  server.on("/gd/install",HTTP_POST,install,nullptr,receive);
  // Size of presets.json now and after compacting.
  server.on("/gd/presets",HTTP_GET,[](Request* q){
    long compact=-1;
    if(WLED_FS.exists("/presets.json")){auto f=WLED_FS.open("/presets.json","r");compact=minify(f,nullptr);}
    char out[96];
    snprintf(out,sizeof(out),"{\"size\":%u,\"compact\":%ld,\"free\":%u}",unsigned(presetsSize()),compact,unsigned(freeBytes()));
    q->send(200,"application/json",out);
  });
  server.on("/gd/presets",HTTP_POST,[](Request* q){
    if(!allowed(q)){q->send(403,"text/plain","Unlock settings and use the local network.");return;}
    if(writer || fetching){q->send(409,"text/plain","An interface update is running. Try again afterwards.");return;}
    const char* e=compactPresets();
    q->send(e?422:200,"text/plain",e?e:"Presets compacted.");
  });
#ifndef GD_HOST_TEST
  remote::routes();
#endif
  // ESPAsyncWebServer matches subpaths too. Keep this after /gd/status.
  server.on("/gd",HTTP_GET,recovery);
}
}
