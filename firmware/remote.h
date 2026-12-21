// Updates from GitHub releases, started from /gd and run in one background task.
// Resolve the latest tag through SHA256SUMS.txt, then check its board-specific GDU header.
// Re-read the pinned manifest on install, including after a low-memory restart.
// Write optional firmware into the idle OTA slot before downloading the interface. The interface is
// verified and installed with the same code as an upload. New firmware becomes the boot image
// only once both downloads have passed, and the controller then restarts.
// Only github.com and GitHub's download hosts are contacted, over verified TLS.
#pragma once
#include <esp_http_client.h>
#include <esp_tls_errors.h>
#include <esp_crt_bundle.h>
#include <esp_ota_ops.h>
#include <esp_attr.h>
#include <esp_system.h>
#include <esp_heap_caps.h>
#include <mbedtls/sha256.h>
#include <sys/time.h>
#include <memory>
#include "gd_sums.h"
#ifndef GD_REPO
#define GD_REPO "ggrant111/wled-glowdeck"
#endif
#ifndef GD_VERSION
#define GD_VERSION ""
#endif
// Set by the GlowDeck usermod while Sports, alerts or receivers have a request open.
extern volatile bool gdNetworkBusy;
namespace remote {
using Request=AsyncWebServerRequest;
enum Phase:uint8_t{Idle,Checking,Firmware,Interface,Restarting};
enum Job:uint8_t{Check,Ui,All};
struct State {
  volatile Phase phase=Idle;
  volatile uint32_t done=0,total=0;
  uint32_t size=0;          // interface package size in the latest release
  bool legacy=false;
  bool tight=false;         // the user agreed to use the presets margin for the interface
  volatile bool ok=false;   // outcome of the last job
  volatile bool usb=false;  // the release firmware is larger than this controller's update slot
  char tag[32]="";          // latest release tag from the last successful check
  char msg[200]="";
  Job job=Check;
  bool resumed=false;       // this job continues one that restarted the controller to free memory
} st;
// Set when a download failed for want of memory. On the original ESP32 the heap fragments over
// hours of running, and a TLS connection needs two ~16.7 KiB blocks of internal RAM.
bool memShort=false;
constexpr size_t urlMax=1536;
constexpr char site[]="https://github.com/" GD_REPO "/releases/";

void say(const char* m){strncpy(st.msg,m,sizeof(st.msg)-1);st.msg[sizeof(st.msg)-1]=0;}
bool tagOk(const char* t,size_t n);
// Survives a crash, watchdog or brownout restart (not a power cut), so the controller can say
// afterwards that an update was cut short, or whether new firmware started.
struct Trace { uint32_t magic; uint32_t phase; uint32_t size; char tag[32]; };
constexpr uint32_t traceMagic=0x47445550;
RTC_NOINIT_ATTR Trace trace;
void mark(Phase p){
  st.phase=p;
  trace.phase=p;
  trace.size=st.size;
  memcpy(trace.tag,st.tag,sizeof(trace.tag));
  trace.magic=traceMagic;
}
// A download that restarts the controller to defragment memory, and continues after the restart.
struct Pending { uint32_t magic; uint32_t job; uint32_t tight; uint32_t size; char tag[32]; };
constexpr uint32_t pendingMagic=0x47445052;
RTC_NOINIT_ATTR Pending pending;
const char* resetWhy(){
  switch(esp_reset_reason()){
    case ESP_RST_PANIC: return "crashed";
    case ESP_RST_INT_WDT: case ESP_RST_TASK_WDT: case ESP_RST_WDT: return "stopped responding";
    case ESP_RST_BROWNOUT: return "had a power dip (brownout)";
    default: return "restarted";
  }
}
// After a restart: report an update that a restart cut short, or whether the new firmware runs.
void resume(){
  if(trace.magic!=traceMagic)return;
  trace.magic=0;
  const Phase was=Phase(trace.phase);
  trace.tag[sizeof(trace.tag)-1]=0;
  if(!tagOk(trace.tag,strlen(trace.tag)) || (was!=Firmware && was!=Interface && was!=Restarting))return;
  // Keep the release from before, so the page offers it again without checking GitHub.
  memcpy(st.tag,trace.tag,sizeof(st.tag));
  st.size=trace.size;
  const char* latest=st.tag[0]=='v'?st.tag+1:st.tag;
  if(was==Restarting){
    st.ok=!strcmp(latest,GD_VERSION);
    if(st.ok)snprintf(st.msg,sizeof(st.msg),"Updated to %s",latest);
    else snprintf(st.msg,sizeof(st.msg),"The new firmware did not start, so the controller went back to %s. The interface was installed. Try again, or use Install from files.",GD_VERSION);
    return;
  }
  st.ok=false;
  snprintf(st.msg,sizeof(st.msg),"The controller %s during the %s download, so nothing was installed. Try again%s.",
    resetWhy(),was==Firmware?"firmware":"interface",
    esp_reset_reason()==ESP_RST_BROWNOUT?" with a stronger power supply or the LEDs dimmed":"");
}
bool tagOk(const char* t,size_t n){
  if(!n || n>=sizeof(st.tag))return false;
  for(size_t i=0;i<n;i++){
    char c=t[i];
    if(!isalnum((unsigned char)c) && c!='.' && c!='-' && c!='_')return false;
  }
  return true;
}
// Memory TLS can use: internal and byte-addressable. On the original ESP32, Arduino's free-heap
// figures also count IRAM that only takes 32-bit accesses, which mbedTLS cannot use.
constexpr uint32_t tlsCaps=MALLOC_CAP_INTERNAL|MALLOC_CAP_8BIT;
unsigned tlsFree(){return heap_caps_get_free_size(tlsCaps);}
unsigned tlsBlock(){return heap_caps_get_largest_free_block(tlsCaps);}
// Reports which allocation failed and the memory TLS could use, to tell memory limits apart.
const char* lowMemory(const char* what){
  static char why[192];
  memShort=true;
  snprintf(why,sizeof(why),"Not enough memory %s (%u KiB free, largest block %u KiB). Turn off Audio Reactive or use fewer LEDs, then try again.",
    what,tlsFree()/1024,tlsBlock()/1024);
  return why;
}
bool trusted(const char* url){
  for(const char* host:{"https://github.com/","https://release-assets.githubusercontent.com/",
                        "https://objects.githubusercontent.com/"})
    if(!strncmp(url,host,strlen(host)))return true;
  return false;
}
// Names the host, the ESP-IDF error and the memory left, so a failure can be told apart from
// low memory on boards without PSRAM.
// With the TLS layer's own error (`last`, e.g. a failed handshake or DNS lookup), the mbedTLS code
// behind it (`tls`, stored positive: 0x3000 is MBEDTLS_ERR_X509_FATAL_ERROR, which the certificate
// bundle returns when it cannot verify the chain) and the certificate verification flags.
const char* connectFailed(const char* url,esp_err_t err,esp_err_t last,int tls,int flags){
  static char why[200];
  const char* host=strstr(url,"://");
  host=host?host+3:url;
  const char* end=strchr(host,'/');
  // Failed allocations: setting up the TLS session, mbedTLS out of memory, or a fatal error from
  // the certificate check, which also covers memory running out while it checks the signature.
  if(last==ESP_ERR_MBEDTLS_SSL_SETUP_FAILED || tls==0x7F00 || tls==0x3000 || tlsBlock()<20000)memShort=true;
  const char* name=esp_err_to_name(last>0?last:err);
  if(!strncmp(name,"ESP_ERR_",8))name+=8;
  snprintf(why,sizeof(why),"Could not connect to %.*s (%s",int(end?end-host:strlen(host)),host,name);
  size_t n=strlen(why);
  if(tls)n+=snprintf(why+n,sizeof(why)-n,", mbedTLS -0x%04X",unsigned(tls<0?-tls:tls));
  if(flags)n+=snprintf(why+n,sizeof(why)-n,", flags 0x%X",unsigned(flags));
  snprintf(why+n,sizeof(why)-n,", %u KiB free, largest block %u KiB). Try again.",tlsFree()/1024,tlsBlock()/1024);
  return why;
}
// Sports pauses new requests while an update runs; wait for one already open to finish.
void waitForSports(){
  for(int i=0;i<40 && gdNetworkBusy;i++)vTaskDelay(pdMS_TO_TICKS(500));
}
struct Hop { char* location; bool seen; };
esp_err_t onHeader(esp_http_client_event_t* e){
  if(e->event_id!=HTTP_EVENT_ON_HEADER || !e->header_key || !e->header_value ||
     strcasecmp(e->header_key,"Location"))return ESP_OK;
  auto& hop=*static_cast<Hop*>(e->user_data);
  const size_t n=strlen(e->header_value);
  hop.seen=n<urlMax;
  if(hop.seen)memcpy(hop.location,e->header_value,n+1);
  return ESP_OK;
}
// WLED keeps its own UTC clock. Seed the IDF clock for certificate checks.
bool clockReady(){
  const uint32_t utc=toki.second();
  if(utc>1704067200UL && toki.getTimeSource()>=TOKI_TS_SEC && llabs(int64_t(time(nullptr))-utc)>60){
    timeval now={static_cast<time_t>(utc),0};
    settimeofday(&now,nullptr);
  }
  return time(nullptr)>=1704067200;
}
// A fresh install may have NTP switched off, which leaves the clock unset. Switch NTP on (and keep
// it on: Sports needs the time as well), ask WLED's loop for an immediate sync and wait briefly.
// The pinned SDK does not check certificate dates, so an update goes ahead even without the time.
bool waitForClock(){
  if(clockReady())return true;
  if(!ntpEnabled){
    if(!ntpConnected)ntpConnected=ntpUdp.begin(ntpLocalPort);
    ntpEnabled=true;
    configNeedsWrite=true;
  }
  ntpLastSyncTime=NTP_NEVER;
  say("Setting the clock\u2026");
  for(int i=0;i<30;i++){
    vTaskDelay(pdMS_TO_TICKS(500));
    if(clockReady())return true;
  }
  return false;
}
// One connection allocates two separate ~16.7 KiB TLS buffers plus handshake state. The largest
// free block alone does not show whether a second one fits, so try both.
bool buffersFit(){
  if(tlsFree()<48000)return false;
  void* a=heap_caps_malloc(17408,tlsCaps);
  void* b=a?heap_caps_malloc(17408,tlsCaps):nullptr;
  const bool ok=b!=nullptr;
  heap_caps_free(b);
  heap_caps_free(a);
  return ok;
}
// Wait briefly if the Sports feed is using memory for its own TLS connection.
bool heapReady(){
  for(int i=0;i<30;i++){
    if(buffersFit())return true;
    vTaskDelay(pdMS_TO_TICKS(500));
  }
  return false;
}
struct Get {
  esp_http_client_handle_t h=nullptr;
  int64_t length=-1;
  ~Get(){close();}
  void close(){if(h){esp_http_client_cleanup(h);h=nullptr;}}
  // Read exactly n bytes unless the body ends. Returns the count or -1 on error.
  int read(uint8_t* buf,size_t n){
    size_t got=0;
    while(got<n){
      const int k=esp_http_client_read(h,(char*)buf+got,n-got);
      if(k<0)return -1;
      if(k==0)break;
      got+=k;
    }
    return got;
  }
};
// GET `path` under this repository's releases, following redirects only to GitHub's download
// hosts. `tag` (if given) receives the release tag that /latest/download redirects to.
const char* open(Get& g,const char* path,const char* range=nullptr,char* tag=nullptr){
  std::unique_ptr<char[]> url(new (std::nothrow) char[urlMax]),next(new (std::nothrow) char[urlMax]);
  if(!url || !next)return lowMemory("for the download address");
  snprintf(url.get(),urlMax,"%s%s",site,path);
  for(int hop=0;hop<5;hop++){
    Hop info{next.get(),false};
    // A TLS handshake can fail for a moment on a busy controller: try three times.
    esp_err_t err=ESP_FAIL;
    int tls=0,flags=0;
    esp_err_t last=ESP_OK;
    for(int attempt=0;attempt<3 && err!=ESP_OK;attempt++){
      if(attempt){g.close();vTaskDelay(pdMS_TO_TICKS(2000));waitForSports();}
      if(!heapReady())return lowMemory("for HTTPS");
      info.seen=false;
      esp_http_client_config_t cfg={};
      cfg.url=url.get();
      cfg.buffer_size=2048;
      cfg.buffer_size_tx=urlMax+512;
      cfg.timeout_ms=15000;
      cfg.disable_auto_redirect=true;
      cfg.event_handler=onHeader;
      cfg.user_data=&info;
      cfg.crt_bundle_attach=esp_crt_bundle_attach;
      cfg.user_agent="GlowDeck/2 WLED";
      g.h=esp_http_client_init(&cfg);
      if(!g.h)return lowMemory("for HTTPS");
      esp_http_client_set_header(g.h,"Accept-Encoding","identity");
      if(range)esp_http_client_set_header(g.h,"Range",range);
      err=esp_http_client_open(g.h,0);
      if(err!=ESP_OK)last=esp_http_client_get_and_clear_last_tls_error(g.h,&tls,&flags);
    }
    if(err!=ESP_OK)return connectFailed(url.get(),err,last,tls,flags);
    g.length=esp_http_client_fetch_headers(g.h);
    const int code=esp_http_client_get_status_code(g.h);
    if(code==200 || code==206)return nullptr;
    g.close();
    if(code==404)return "This board's file is not in the release yet";
    if((code!=301 && code!=302 && code!=303 && code!=307 && code!=308) || !info.seen || !trusted(next.get()))
      return "Unexpected response from GitHub";
    if(tag && !hop){
      // https://github.com/<repo>/releases/download/<tag>/<file>
      const char* t=next.get()+strlen(site);
      const char* end=strchr(t,'/');
      if(strncasecmp(next.get(),site,strlen(site)) || strncmp(t,"download/",9) || !end)
        return "Unexpected release address";
      t+=9;
      end=strchr(t,'/');
      if(!end || !tagOk(t,end-t))return "Unexpected release tag";
      memcpy(tag,t,end-t);
      tag[end-t]=0;
    }
    std::swap(url,next);
  }
  return "Too many redirects";
}
bool header(const uint8_t* p,gdu::Header& h){
  memcpy(&h,p,sizeof(h));
  return !memcmp(h.magic,"GDU2501!",8) && !strncmp(h.board,GD_BOARD,sizeof(h.board));
}
// A tag can be 31 bytes and the board profile up to 23. The tag appears twice.
void assetPath(char (&path)[128],const char* tag,bool legacy,const char* suffix){
  snprintf(path,sizeof(path),"download/%s/%s%s%s%s",tag,GD_BOARD,legacy?"":"_v",
           legacy?"":(tag[0]=='v'?tag+1:tag),suffix);
}
// An empty tag requests discovery. Otherwise use exactly the release we checked.
const char* sums(char* tag,bool& legacy,uint8_t fw[32],uint8_t ui[32]){
  char path[64];
  const bool latest=!tag[0];
  snprintf(path,sizeof(path),"download/%s/SHA256SUMS.txt",tag);
  Get g;
  if(const char* e=open(g,latest?"latest/download/SHA256SUMS.txt":path,nullptr,latest?tag:nullptr))return e;
  if(!tag[0])return "Unexpected release address";
  char ota[72],gduName[72];
  const char* version=tag[0]=='v'?tag+1:tag;
  snprintf(ota,sizeof(ota),GD_BOARD "_v%s.ota.bin",version);
  snprintf(gduName,sizeof(gduName),GD_BOARD "_v%s.gdu",version);
  gdsums::Parser current(ota,gduName),old(GD_BOARD ".ota.bin",GD_BOARD ".gdu");
  char buf[256];
  int64_t total=0;
  for(;;){
    const int k=esp_http_client_read(g.h,buf,sizeof(buf));
    if(k<0)return "Could not read the release checksums";
    if(!k)break;
    total+=k;
    if(total>65536)return "The release checksum file is too large";
    current.feed(buf,k);
    old.feed(buf,k);
  }
  current.finish();
  old.finish();
  // Never combine files from different naming formats.
  legacy=!current.found[0] && !current.found[1];
  const auto& parse=legacy?old:current;
  if(!total || (g.length>0 && total!=g.length))return "Could not read the release checksums";
  if(!parse.found[0] || !parse.found[1])return "This board is missing from the release checksums";
  memcpy(fw,parse.digest[0],32);
  memcpy(ui,parse.digest[1],32);
  return nullptr;
}
const char* check(){
  Get g;
  char tag[sizeof(st.tag)]="";
  bool legacy=false;
  uint8_t fw[32],ui[32];
  if(const char* e=sums(tag,legacy,fw,ui))return e;
  char path[128];
  assetPath(path,tag,legacy,".gdu");
  if(const char* e=open(g,path,"bytes=0-63"))return e;
  uint8_t head[64];
  gdu::Header h{};
  if(g.read(head,sizeof(head))!=int(sizeof(head)) || !header(head,h))
    return "The latest release has no interface for this board";
  st.legacy=legacy;
  memcpy(st.tag,tag,sizeof(tag));
  st.size=96+h.mainSize+h.sportsSize;
  return nullptr;
}
struct Sha {
  mbedtls_sha256_context ctx;
  Sha(){mbedtls_sha256_init(&ctx);mbedtls_sha256_starts(&ctx,0);}
  ~Sha(){mbedtls_sha256_free(&ctx);}
  void add(const uint8_t* p,size_t n){mbedtls_sha256_update(&ctx,p,n);}
  bool matches(const uint8_t want[32]){uint8_t d[32];mbedtls_sha256_finish(&ctx,d);return !memcmp(d,want,32);}
};
const esp_partition_t* staged=nullptr;
// Write the firmware to the idle OTA slot without selecting it for boot.
const char* firmware(const uint8_t want[32]){
  char path[128];
  assetPath(path,st.tag,st.legacy,".ota.bin");
  // Reserve the buffer before the HTTPS connection takes its share of memory.
  std::unique_ptr<uint8_t[]> buf(new (std::nothrow) uint8_t[2048]);
  if(!buf)return lowMemory("for the firmware download");
  Get g;
  if(const char* e=open(g,path))return e;
  const esp_partition_t* part=esp_ota_get_next_update_partition(nullptr);
  if(!part)return "No firmware update slot";
  if(g.length<1024)return "The release firmware is damaged";
  if(uint64_t(g.length)>part->size){
    // Common on boards first installed with stock WLED, whose 4 MB layout has smaller app slots.
    // Only a USB install of the .factory.bin changes the layout. Nothing has been written yet.
    static char why[160];
    snprintf(why,sizeof(why),"The firmware (%u KiB) is larger than this controller's update slot (%u KiB). Install %s.factory.bin over USB once to change the layout.",
      unsigned((g.length+1023)/1024),unsigned(part->size/1024),GD_BOARD);
    st.usb=true;
    return why;
  }
#ifndef WLED_DISABLE_OTA
  if(Update.isRunning())return "Another firmware update is running";
#endif
  st.total=g.length;
  esp_ota_handle_t ota=0;
  if(esp_ota_begin(part,g.length,&ota)!=ESP_OK)return "Could not prepare the firmware slot";
  Sha sha;
  const char* error=nullptr;
  bool checked=false;
  const uint32_t began=millis();
  while(st.done<st.total){
    if(millis()-began>600000){error="Firmware download timed out";break;}
    const size_t chunk=std::min<size_t>(2048,st.total-st.done);
    // WLED's metadata sits within the first 768 bytes. Check it in the first block.
    const int n=g.read(buf.get(),chunk);
    if(n<=0 || (!checked && n<int(std::min<size_t>(768,chunk)))){error="Firmware download interrupted";break;}
    if(!checked){
      wled_metadata_t desc;
      char why[128]="";
      if(!findWledMetadata(buf.get(),n,&desc) || !shouldAllowOTA(desc,why,sizeof(why))){
        error="The release firmware is not compatible with this controller";
        break;
      }
      checked=true;
    }
    sha.add(buf.get(),n);
    if(esp_ota_write(ota,buf.get(),n)!=ESP_OK){error="Could not write the firmware";break;}
    st.done+=n;
  }
  if(!error && !sha.matches(want))error="Firmware checksum mismatch";
  if(error){esp_ota_abort(ota);return error;}
  if(esp_ota_end(ota)!=ESP_OK)return "The firmware image is invalid";
  staged=part;
  return nullptr;
}
const char* interface(const uint8_t want[32]){
  char path[128];
  assetPath(path,st.tag,st.legacy,".gdu");
  Get g;
  if(const char* e=open(g,path))return e;
  if(g.length<96 || g.length>int64_t(gdu::maxSize))return "The interface package has an unexpected size";
  uint8_t buf[1024];
  st.total=g.length;
  if(g.read(buf,64)!=64)return "Interface download interrupted";
  gdu::Header h{};
  if(!header(buf,h))return "The release interface is for another board";
  fs::File f;
  if(!gdu::begin(f,buf,64,st.total,st.tight))return "Not enough storage for the interface. Free up space and try again.";
  Sha sha;
  const char* error=nullptr;
  size_t n=64;
  for(;;){
    sha.add(buf,n);
    if(f.write(buf,n)!=n){error="Could not save the interface";break;}
    st.done+=n;
    if(st.done>=st.total)break;
    const int k=g.read(buf,std::min<size_t>(sizeof(buf),st.total-st.done));
    if(k<=0){error="Interface download interrupted";break;}
    n=k;
  }
  f.close();
  if(!error && !sha.matches(want))error="Interface checksum mismatch";
  if(error){
    if(WLED_FS.exists(gdu::staging))WLED_FS.remove(gdu::staging);
    updateFSInfo();
    return error;
  }
  return gdu::commit()?nullptr:"The interface package failed verification";
}
// Download and install. The caller has paused Audio Reactive and the LEDs.
const char* install(){
  uint8_t fwSum[32],uiSum[32];
  mark(st.job==All?Firmware:Interface);
  if(const char* e=sums(st.tag,st.legacy,fwSum,uiSum))return e;
  if(st.job==All)
    if(const char* e=firmware(fwSum))return e;
  mark(Interface);
  st.done=0;st.total=0;
  const char* e=interface(uiSum);
  if(st.job!=All)return e?e:(say("Interface installed"),nullptr);
  if(e){
    // Keep the running firmware: the downloaded one stays unselected.
    staged=nullptr;
    return e;
  }
  if(esp_ota_set_boot_partition(staged)!=ESP_OK)
    return "Could not select the new firmware. The new interface is installed.";
  backupConfig();
  bootloopCheckOTA();
  mark(Restarting);
  say("Update installed. Restarting\u2026");
  doReboot=true;
  return nullptr;
}
const char* run(){
  // After a restart to free memory, give Wi-Fi time to connect.
  for(int i=0;st.resumed && i<120 && !WLED_CONNECTED;i++)vTaskDelay(pdMS_TO_TICKS(500));
  if(!WLED_CONNECTED)return "Connect the controller to the internet first";
  waitForClock();
  waitForSports();
  if(st.job==Check){
    st.phase=Checking;
    if(const char* e=check())return e;
    say("Checked GitHub");
    return nullptr;
  }
  // Stop the audio task and the LEDs for every download: on boards without PSRAM each TLS
  // connection needs two 16 KiB buffers in internal RAM, and the CPU goes to the handshake.
  UsermodManager::onUpdateBegin(true);
  strip.suspend();
  const char* e=install();
  if(st.phase!=Restarting){
    strip.resume();
    UsermodManager::onUpdateBegin(false);
  }
  return e;
}
void worker(void*);
// Restart once, which leaves memory in large pieces, and continue the same download afterwards.
bool restartForMemory(){
  if(st.job==Check || st.resumed || st.phase==Restarting)return false;
  pending.job=st.job;
  pending.tight=st.tight;
  pending.size=st.size;
  memcpy(pending.tag,st.tag,sizeof(pending.tag));
  pending.magic=pendingMagic;
  trace.magic=0;
  st.phase=Restarting;
  say("Memory is too fragmented to download. Restarting to free it; the download then continues on its own\u2026");
  doReboot=true;
  return true;
}
// After a restart to free memory: continue the download, once.
void resumePending(){
  if(pending.magic!=pendingMagic)return;
  pending.magic=0;
  pending.tag[sizeof(pending.tag)-1]=0;
  if((pending.job!=Ui && pending.job!=All) || !tagOk(pending.tag,strlen(pending.tag)))return;
  memcpy(st.tag,pending.tag,sizeof(st.tag));
  st.size=pending.size;
  st.job=Job(pending.job);
  st.tight=pending.tight!=0;
  st.resumed=true;
  st.done=0;st.total=0;
  st.ok=false;
  st.usb=false;
  gdu::fetching=true;
  st.phase=st.job==All?Firmware:Interface;
  say("Restarted to free memory. Continuing the download\u2026");
  if(xTaskCreate(worker,"gdUpdate",12288,nullptr,1,nullptr)!=pdPASS){
    gdu::fetching=false;
    st.phase=Idle;
    say("Not enough memory to continue the download. Try again.");
  }
}
void worker(void*){
  memShort=false;
  const char* e=run();
  if(e && memShort && restartForMemory()){
    // Keep `fetching` set: Sports stays paused until the restart.
    vTaskDelete(nullptr);
    return;
  }
  if(e)say(e);
  st.ok=!e;
  // A finished job, failed or not, leaves nothing to report after a restart.
  if(st.phase!=Restarting){st.phase=Idle;trace.magic=0;}
  gdu::fetching=false;
  vTaskDelete(nullptr);
}
bool firmwareAllowed(Request* q){
#ifdef WLED_DISABLE_OTA
  return false;
#else
  return !otaLock && (!otaSameSubnet || strlen(settingsPIN) || inSameSubnet(q->client()->remoteIP()));
#endif
}
void start(Request* q,Job job,bool tight=false){
  if(!gdu::allowed(q)){q->send(403,"text/plain","Unlock WLED settings and use the local network.");return;}
  if(job!=Check && !st.tag[0]){q->send(409,"text/plain","Check for updates first.");return;}
  if(job==All && !firmwareAllowed(q)){q->send(403,"text/plain","Firmware updates are locked in WLED security settings.");return;}
  if(gdu::fetching || gdu::writer || st.phase!=Idle){q->send(409,"text/plain","Another update is running.");return;}
  gdu::fetching=true;
  st.job=job;
  st.tight=tight;
  st.done=0;st.total=0;
  st.ok=false;
  st.usb=false;
  st.resumed=false;
  st.phase=job==Check?Checking:job==All?Firmware:Interface;
  say(job==Check?"Checking GitHub…":"Downloading…");
  if(xTaskCreate(worker,"gdUpdate",12288,nullptr,1,nullptr)!=pdPASS){
    gdu::fetching=false;
    st.phase=Idle;
    say("Not enough memory to start the download");
    q->send(503,"text/plain",st.msg);
    return;
  }
  q->send(202,"text/plain",st.msg);
}
// The original ESP32 without PSRAM has too little internal RAM left for a TLS connection with
// certificate checks once WLED and GlowDeck run. The /gd page then downloads the release files in
// the browser and installs them through the same uploads as Install from files.
bool viaBrowser(){
#if CONFIG_IDF_TARGET_ESP32
  return !psramFound();
#else
  return false;
#endif
}
// Appends ,"fw":...,"gh":{...}} at `at`, which holds the closing brace of /gd/status.
void status(char* at,size_t size){
  snprintf(at,size,R"(,"fw":"%s","repo":"%s","ota":%s,"gh":{"web":%s,"phase":%u,"done":%u,"total":%u,"tag":"%s","size":%u,"ok":%s,"usb":%s,"legacy":%s,"msg":"%s"}})",
    GD_VERSION,GD_REPO,
#ifdef WLED_DISABLE_OTA
    "false",
#else
    otaLock?"false":"true",
#endif
    viaBrowser()?"true":"false",
    unsigned(st.phase),unsigned(st.done),unsigned(st.total),st.tag,unsigned(st.size),st.ok?"true":"false",st.usb?"true":"false",st.legacy?"true":"false",st.msg);
}
void routes(){
  resume();
  resumePending();
  server.on("/gd/check",HTTP_POST,[](Request* q){start(q,Check);});
  server.on("/gd/fetch",HTTP_POST,[](Request* q){start(q,q->hasParam("fw")?All:Ui,q->hasParam("tight"));});
}
}
