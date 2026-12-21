#pragma once
// Game sounds through an I2S amplifier such as the NS4168 or MAX98357A.
// The WLED loop owns the configuration and the GPIOs; a small task feeds the I2S DMA so a
// busy loop never makes the audio stutter. Audio Reactive can keep its I2S microphone: the
// speaker takes the second I2S port where the chip has one (ESP32, ESP32-S3).
#include "Engine.h"
#include "Synth.h"
#include "Receivers.h" // copyField
#include <nvs.h>
#ifndef GD_HOST_SPEAKER
#include <driver/i2s_std.h>
#include <freertos/semphr.h>
#endif

namespace gd {

struct SoundConfig {
  // Picks from clipBase on play an uploaded sound from the library: clipBase+n is /gdc-n.wav.
  // Any event can use any built-in or uploaded sound.
  static constexpr uint8_t clipBase=100, maxClips=16;
  static bool isClip(uint8_t pick) { return pick>=clipBase && pick<clipBase+maxClips; }
  // v2.2.1-audio stored one clip per event as /gds-<event>.wav, picked with 255. Saved settings
  // load with it; the first loop moves those clips into the library (Sound::migrate).
  static constexpr uint8_t legacyClip=255;
  uint8_t on=1, volume=50;
  // I2S bit clock, word select (LRCLK), data out; amp is the optional enable pin
  // (NS4168 CTRL, MAX98357A SD). -1: not connected.
  int8_t bclk=-1, ws=-1, dout=-1, amp=-1;
  // One sound per Effect: 0 none, a Synth::Id, or an uploaded sound (isClip).
  uint8_t pick[None]={Synth::Off, Synth::Whistle, Synth::Horn, Synth::Off, Synth::Off, Synth::Off,
                      Synth::Buzzer, Synth::Whistle, Synth::Siren, Synth::Chime, Synth::Fanfare, Synth::Womp};
  // Added after the first release of sound: the loudest any sound may play (10..100). Loud peaks
  // can pull a USB-powered board's 5 V low enough to reset it, so new setups start at 70.
  uint8_t limit=70, spare=0;
  uint8_t loudness(uint8_t v) const { return v<limit?v:limit; }

  bool wired() const { return bclk>=0 && ws>=0 && dout>=0; }
  bool valid() const {
    if(on>1 || volume>100 || limit<10 || limit>100)return false;
    const int8_t p[4]={bclk,ws,dout,amp};
    for(int i=0;i<4;++i) {
      if(p[i]<-1 || p[i]>48)return false;
      for(int k=0;k<i;++k)if(p[i]>=0 && p[i]==p[k])return false;
    }
    // The three signal pins are all set or all unset.
    if((bclk<0)!=(ws<0) || (bclk<0)!=(dout<0) || (amp>=0 && bclk<0))return false;
    for(auto s:pick)if(s>=Synth::count && !isClip(s) && s!=legacyClip)return false;
    return true;
  }
  bool store(bool write) {
    static_assert(sizeof(SoundConfig)==20 && offsetof(SoundConfig,limit)==18,"Append fields only to the sound settings");
    nvs_handle_t h;
    if(nvs_open("glowdeck",write?NVS_READWRITE:NVS_READONLY,&h)!=ESP_OK)return false;
    SoundConfig copy;
    size_t n=sizeof(copy);
    bool ok=write ? nvs_set_blob(h,"sound_v1",this,n)==ESP_OK && nvs_commit(h)==ESP_OK
                  : nvs_get_blob(h,"sound_v1",&copy,&n)==ESP_OK && (n==sizeof(copy) || n==offsetof(SoundConfig,limit)) && copy.valid();
    nvs_close(h);
    if(!write && ok)*this=copy;
    return ok;
  }
  void write(JsonObject o) const {
    o["on"]=bool(on); o["vol"]=volume; o["max"]=limit;
    o["bclk"]=bclk; o["ws"]=ws; o["dout"]=dout; o["amp"]=amp;
    JsonArray a=o.createNestedArray("picks");
    for(auto s:pick)a.add(s);
  }
  bool read(JsonObject o) {
    JsonArray a=o["picks"].as<JsonArray>();
    if(!o["vol"].is<uint8_t>() || a.size()!=None)return false;
    for(const char* k:{"bclk","ws","dout","amp"})if(!o[k].is<int>())return false;
    on=o["on"].as<bool>();
    volume=o["vol"];
    // Pages from before the limit send none: keep full range, as they showed it.
    limit=o["max"].is<uint8_t>()?o["max"].as<uint8_t>():100;
    bclk=int8_t(o["bclk"].as<int>()); ws=int8_t(o["ws"].as<int>());
    dout=int8_t(o["dout"].as<int>()); amp=int8_t(o["amp"].as<int>());
    if(o["bclk"].as<int>()!=bclk || o["ws"].as<int>()!=ws || o["dout"].as<int>()!=dout || o["amp"].as<int>()!=amp)return false;
    for(unsigned i=0;i<None;++i) {
      if(!a[i].is<uint8_t>())return false;
      pick[i]=a[i];
    }
    return valid();
  }
};

// One playback request for the audio task: a built-in sound, or a clip on the filesystem.
struct SoundJob {
  uint8_t sound=0, volume=0;
  char path[24]={};
};

// The library: up to 16 uploaded sounds. The page names each one in the WAV's INFO chunk.
inline void clipPath(char* out, size_t n, uint8_t id) { snprintf(out,n,"/gdc-%u.wav",unsigned(id)); }

#ifndef GD_HOST_SPEAKER
class Speaker {
  i2s_chan_handle_t tx=nullptr;
  TaskHandle_t task=nullptr;
  QueueHandle_t jobs=nullptr;
  SemaphoreHandle_t lock=nullptr;
  volatile bool abort=false, busy=false;
  const char* volatile fault="";
  int8_t pins[4]={-1,-1,-1,-1};
  int8_t unit=-1;
  uint32_t clock=0;
  Synth synth;
  int16_t mono[256];
  int16_t frames[512];
  char why[64];

  static void entry(void* self) { static_cast<Speaker*>(self)->run(); }
  void run() {
    SoundJob j;
    for(;;) {
      if(xQueueReceive(jobs,&j,portMAX_DELAY)!=pdTRUE)continue;
      xSemaphoreTake(lock,portMAX_DELAY);
      if(tx)perform(j);
      xSemaphoreGive(lock);
    }
  }
  void perform(const SoundJob& j) {
    busy=true; abort=false; fault="";
    File f;
    Wav w;
    uint32_t left=0, rate=Synth::rate;
    const int32_t gain=Synth::gain(j.volume);
    if(j.path[0]) {
      f=WLED_FS.open(j.path,"r");
      uint8_t head[96];
      const size_t got=f?f.read(head,sizeof(head)):0;
      if(!got || !w.parse(head,got) || w.offset>=f.size()) { fault="The clip is not a 16-bit WAV"; busy=false; return; }
      rate=w.rate;
      left=min(w.bytes,uint32_t(f.size()-w.offset));
      f.seek(w.offset);
    } else if(!synth.start(j.sound,j.volume)) { busy=false; return; }
    if(rate!=clock) {
      i2s_std_clk_config_t c=I2S_STD_CLK_DEFAULT_CONFIG(rate);
      if(i2s_channel_reconfig_std_clock(tx,&c)!=ESP_OK){fault="Unsupported sample rate";busy=false;return;}
      clock=rate;
    }
    if(i2s_channel_enable(tx)!=ESP_OK){fault="Could not start I2S";busy=false;return;}
    size_t sent;
    while(!abort) {
      size_t n=0;
      if(j.path[0]) {
        const uint32_t frame=uint32_t(w.channels)*2;
        uint32_t want=min(left,uint32_t(sizeof(mono)/2*frame))/frame*frame; // at most 256 frames
        if(!want)break;
        const size_t got=f.read(reinterpret_cast<uint8_t*>(frames),want)/frame*frame;
        if(!got)break;
        left-=got;
        n=got/frame;
        for(size_t i=0;i<n;++i) {
          int32_t v=w.channels==2 ? (int32_t(frames[2*i])+frames[2*i+1])/2 : frames[i];
          mono[i]=int16_t(v*gain>>15);
        }
      } else {
        n=synth.render(mono,256);
        if(!n)break;
      }
      // Both slots carry the sample, so the amplifier's left/right strap doesn't matter.
      for(size_t i=n;i-->0;)frames[2*i]=frames[2*i+1]=mono[i];
      i2s_channel_write(tx,frames,n*4,&sent,500);
    }
    synth.stop();
    // Push silence through every DMA buffer so the tail plays before the channel stops.
    memset(frames,0,sizeof(frames));
    for(int i=0;i<5;++i)i2s_channel_write(tx,frames,sizeof(frames),&sent,100);
    i2s_channel_disable(tx);
    busy=false;
  }
  void release() {
    managed_pin_type list[4]; uint8_t n=0;
    for(auto p:pins)if(p>=0)list[n++]={p,true};
    if(n)PinManager::deallocateMultiplePins(list,n,PinOwner::UM_Unspecified);
    for(auto& p:pins)p=-1;
  }

public:
  // Runs in the WLED loop. Returns an error message, or "" when the speaker is ready or unset.
  const char* open(const SoundConfig& c) {
    close();
    if(!c.wired())return "";
    const int8_t want[4]={c.bclk,c.ws,c.dout,c.amp};
    managed_pin_type list[4]; uint8_t n=0;
    for(auto p:want) {
      if(p<0)continue;
      if(!PinManager::isPinOk(p,true)) { snprintf(why,sizeof(why),"GPIO %d can't drive the amplifier",p); return why; }
      if(PinManager::isPinAllocated(p)) { snprintf(why,sizeof(why),"GPIO %d is used by %s",p,PinManager::getPinOwnerName(p)); return why; }
      list[n++]={p,true};
    }
    if(!PinManager::allocateMultiplePins(list,n,PinOwner::UM_Unspecified))return "Speaker pins are in use";
    memcpy(pins,want,sizeof(pins));
    if(c.amp>=0){pinMode(c.amp,OUTPUT);digitalWrite(c.amp,HIGH);}
    // Prefer the second port: Audio Reactive's microphone (PDM needs port 0) keeps the first.
    i2s_chan_config_t cc=I2S_CHANNEL_DEFAULT_CONFIG(i2s_port_t(SOC_I2S_NUM>1?1:0),I2S_ROLE_MASTER);
    cc.dma_desc_num=4;
    cc.dma_frame_num=256;
    cc.auto_clear=true;
    if(i2s_new_channel(&cc,&tx,nullptr)!=ESP_OK) {
      cc.id=I2S_NUM_AUTO;
      if(i2s_new_channel(&cc,&tx,nullptr)!=ESP_OK) {
        tx=nullptr; release();
        return SOC_I2S_NUM>1?"No free I2S port":"The I2S port is in use (Audio Reactive?)";
      }
    }
    i2s_chan_info_t info;
    unit=i2s_channel_get_info(tx,&info)==ESP_OK?int8_t(info.id):-1;
    i2s_std_config_t sc={
      .clk_cfg=I2S_STD_CLK_DEFAULT_CONFIG(Synth::rate),
      .slot_cfg=I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT,I2S_SLOT_MODE_STEREO),
      .gpio_cfg={.mclk=I2S_GPIO_UNUSED,.bclk=gpio_num_t(c.bclk),.ws=gpio_num_t(c.ws),
                 .dout=gpio_num_t(c.dout),.din=I2S_GPIO_UNUSED,.invert_flags={}}};
    if(i2s_channel_init_std_mode(tx,&sc)!=ESP_OK) {
      i2s_del_channel(tx); tx=nullptr; unit=-1; release();
      return "Could not set up I2S on these pins";
    }
    clock=Synth::rate;
    if(!lock)lock=xSemaphoreCreateMutex();
    if(!jobs)jobs=xQueueCreate(1,sizeof(SoundJob));
    if(lock && jobs && !task)xTaskCreate(entry,"gdSound",4096,this,2,&task);
    if(!task) { close(); return "Not enough memory for sound"; }
    return "";
  }
  void close() {
    if(tx) {
      abort=true;
      if(lock)xSemaphoreTake(lock,portMAX_DELAY);
      i2s_del_channel(tx);
      tx=nullptr; unit=-1;
      if(lock)xSemaphoreGive(lock);
    }
    if(pins[3]>=0)digitalWrite(pins[3],LOW);
    release();
  }
  bool ready() const { return tx!=nullptr; }
  void play(const SoundJob& j) { if(!jobs)return; abort=true; xQueueOverwrite(jobs,&j); }
  void stop() { abort=true; if(jobs)xQueueReset(jobs); }
  bool playing() const { return busy; }
  const char* error() const { return fault; }
  int8_t port() const { return unit; }
  static bool exists(const char* path) { return WLED_FS.exists(path); }
  static bool rename(const char* from, const char* to) { return WLED_FS.rename(from,to); }
  // Reads the first bytes of a file (for the sound's header and name). Returns the count.
  static size_t head(const char* path, uint8_t* out, size_t n) {
    File f=WLED_FS.open(path,"r");
    return f ? f.read(out,n) : 0;
  }
  // The last restart came from low supply voltage (the brownout detector).
  static bool brownout() { return esp_reset_reason()==ESP_RST_BROWNOUT; }
};
#endif

struct SoundStatus {
  SoundConfig cfg;
  bool ready=false, playing=false, brownout=false;
  int8_t port=-1;
  struct Clip { uint8_t id; uint32_t ms; char name[Wav::nameSize]; };
  Clip library[SoundConfig::maxClips];
  uint8_t sounds=0; // entries in library, by id
  const char* error="";
  void serialize(JsonObject root) const {
    JsonObject o=root.createNestedObject("sound");
    cfg.write(o);
    o["ready"]=ready; o["playing"]=playing; o["port"]=port;
    o["error"]=error; o["brownout"]=brownout;
    JsonArray l=o.createNestedArray("library");
    for(uint8_t i=0;i<sounds;++i) {
      JsonObject c=l.createNestedObject();
      c["id"]=library[i].id; c["ms"]=library[i].ms;
      copyField(c,"name",library[i].name); // the status copy is gone before WLED sends the JSON
    }
  }
};

class Sound {
  struct Change { SoundConfig cfg; const char* reject=nullptr; };
  struct Preview { uint8_t event=None, pick=0, volume=0; };
  SoundConfig cfg;
  Speaker speaker;
  QueueHandle_t changes=nullptr, previews=nullptr;
  const char* problem="";
  SoundStatus::Clip library[SoundConfig::maxClips];
  uint8_t sounds=0;
  volatile bool rescan=true, hushed=false;
  bool opened=false, lowPower=false;

  // asked: a preview from the page, which reports a missing speaker. Game events stay quiet.
  void start(uint8_t fx, uint8_t pick, uint8_t volume, bool asked) {
    if(!pick || fx>=None)return;
    if(!speaker.ready()) { if(asked && !*problem)problem="Set the speaker pins first"; return; }
    SoundJob j;
    j.volume=cfg.loudness(volume);
    if(SoundConfig::isClip(pick)) {
      clipPath(j.path,sizeof(j.path),pick-SoundConfig::clipBase);
      if(!Speaker::exists(j.path)) { problem="That uploaded sound is gone. Choose another for this event."; return; }
    } else if(pick<Synth::count) j.sound=pick;
    else return;
    problem="";
    speaker.play(j);
  }

  // Moves v2.2.1-audio's per-event clips into the library, keeping each event on its clip.
  void migrate() {
    bool moved=false;
    char from[32], to[24];
    for(uint8_t i=0;i<None;++i) {
      snprintf(from,sizeof(from),"/gds-%s.wav",nameOf(Effect(i)));
      uint8_t id=SoundConfig::maxClips;
      if(Speaker::exists(from)) {
        for(uint8_t k=0;k<SoundConfig::maxClips;++k) {
          clipPath(to,sizeof(to),k);
          if(!Speaker::exists(to)){id=k;break;}
        }
        if(id<SoundConfig::maxClips && !Speaker::rename(from,to))id=SoundConfig::maxClips;
      }
      if(cfg.pick[i]==SoundConfig::legacyClip) {
        cfg.pick[i]=id<SoundConfig::maxClips?uint8_t(SoundConfig::clipBase+id):0;
        moved=true;
      }
    }
    if(moved)cfg.store(true);
    rescan=true;
  }

public:
  static constexpr uint8_t saved=254; // preview: use the saved pick or volume
  void setup() {
    cfg.store(false);
    lowPower=Speaker::brownout();
    changes=xQueueCreate(1,sizeof(Change));
    previews=xQueueCreate(1,sizeof(Preview));
  }
  // From the web server: queue for the WLED loop, which owns the pins.
  // reject: why the request can't be applied (locked settings, invalid values), or null.
  bool configure(const SoundConfig& c, const char* reject) {
    if(!changes)return false;
    Change m; m.cfg=c; m.reject=reject;
    return xQueueSend(changes,&m,0)==pdTRUE;
  }
  // pick and volume: saved (or any value over 100 for the volume) to use the saved settings.
  void preview(Effect fx, uint8_t pick, uint8_t volume) {
    if(!previews)return;
    Preview p; p.event=fx; p.pick=pick; p.volume=volume;
    xQueueOverwrite(previews,&p);
  }
  void hush() { hushed=true; }
  void refresh() { rescan=true; }

  // A game event (or a lights test) started.
  void event(Effect fx) {
    if(fx<None && cfg.on)start(fx,cfg.pick[fx],cfg.volume,false);
  }
  // Returns true when the status changed.
  bool loop() {
    if(!changes || !previews)return false;
    bool changed=false;
    if(!opened) { opened=changed=true; migrate(); problem=speaker.open(cfg); } // after every usermod's setup
    Change m;
    if(xQueueReceive(changes,&m,0)==pdTRUE) {
      changed=true;
      if(m.reject) problem=m.reject;
      else if(!m.cfg.store(true)) problem="Could not save to NVS";
      else {
        const bool pins=m.cfg.bclk!=cfg.bclk || m.cfg.ws!=cfg.ws || m.cfg.dout!=cfg.dout ||
                        m.cfg.amp!=cfg.amp || !speaker.ready();
        cfg=m.cfg;
        problem="";
        lowPower=false; // acknowledged: the settings changed after the warning
        if(pins)problem=speaker.open(cfg);
      }
    }
    if(hushed) { hushed=false; speaker.stop(); }
    Preview p;
    if(xQueueReceive(previews,&p,0)==pdTRUE && p.event<None && (changed=true))
      start(p.event,p.pick==saved?cfg.pick[p.event]:p.pick,p.volume>100?cfg.volume:p.volume,true);
    if(rescan) {
      rescan=false;
      changed=true;
      sounds=0;
      char path[24];
      uint8_t buf[160];
      for(uint8_t id=0;id<SoundConfig::maxClips;++id) {
        clipPath(path,sizeof(path),id);
        if(!Speaker::exists(path))continue;
        Wav w;
        const size_t got=Speaker::head(path,buf,sizeof(buf));
        SoundStatus::Clip& c=library[sounds++];
        c.id=id;
        c.ms=got && w.parse(buf,got) ? w.ms() : 0;
        if(w.name[0]) memcpy(c.name,w.name,sizeof(c.name));
        else snprintf(c.name,sizeof(c.name),"Sound %u",unsigned(id+1));
      }
    }
    return changed;
  }
  void stop() { speaker.stop(); }
  void status(SoundStatus& s) const {
    s.cfg=cfg;
    s.ready=speaker.ready();
    s.playing=speaker.playing();
    s.port=speaker.port();
    s.sounds=sounds;
    memcpy(s.library,library,sizeof(library));
    s.brownout=lowPower && cfg.wired();
    s.error=*problem?problem:speaker.error();
  }
};

} // namespace gd
