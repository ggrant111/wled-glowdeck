#pragma once
#include "wled.h"

namespace gd {

// Stored as plain bytes. No IPAddress or String objects in NVS or FreeRTOS queues.
struct Receiver {
  uint8_t addr[4]={};
  uint16_t leds=0;
  IPAddress ip() const { return IPAddress(addr[0],addr[1],addr[2],addr[3]); }

  bool parse(const char* s) {
    if(!s)return false;
    for(unsigned i=0;i<4;++i) {
      unsigned value=0, digits=0;
      while(*s>='0' && *s<='9') {
        if(++digits>3 || (digits>1 && !value))return false;
        value=value*10+(*s++-'0');
      }
      if(!digits || value>255 || *s!=(i==3?'\0':'.'))return false;
      addr[i]=uint8_t(value);
      if(i!=3)++s;
    }
    return true;
  }
  bool local() const {
    if(!WLED_CONNECTED || addr[0]==0 || addr[0]==127 || addr[0]>=224)return false;
    const IPAddress host=WLEDNetwork.localIP(), mask=WLEDNetwork.subnetMask(), router=WLEDNetwork.gatewayIP();
    bool self=true, gateway=true, network=true, broadcast=true;
    if(!host[0] || !mask[0])return false;
    for(unsigned i=0;i<4;++i) {
      if((host[i]^addr[i]) & mask[i])return false;
      self &= host[i]==addr[i];
      gateway &= router[i]==addr[i];
      network &= (addr[i] & ~mask[i])==0;
      broadcast &= (addr[i] | mask[i])==255;
    }
    return !self && !gateway && !network && !broadcast;
  }
};

// Kept outside Receiver so 2.0.1's four packed address/length pairs remain
// a byte-for-byte prefix of Settings. Identity is checked by the dashboard.
struct Identity {
  char name[32]={}, mac[13]={};
  bool valid() const {
    if(name[31] || mac[12])return false;
    if(!mac[0])return true;
    for(unsigned i=0;i<12;i++) {
      const char c=mac[i];
      if(!(c>='0'&&c<='9') && !(c>='a'&&c<='f') && !(c>='A'&&c<='F'))return false;
    }
    return true;
  }
  bool read(JsonVariant item) {
    const char* n=item["name"]|"";
    const char* m=item["mac"]|"";
    if(strlen(n)>=sizeof(name) || strlen(m)>=sizeof(mac))return false;
    strcpy(name,n);
    strcpy(mac,m);
    return valid();
  }
};

struct Receivers {
  static constexpr unsigned maximum=4;
  Receiver list[maximum];

  bool valid() const {
    for(unsigned i=0;i<maximum;++i) {
      auto& r=list[i];
      if(!r.leds)continue;
      if(r.leds>1440 || (i && !list[i-1].leds))return false;
      for(unsigned j=0;j<i;++j)if(!memcmp(list[j].addr,r.addr,4))return false;
    }
    return true;
  }
  bool read(JsonObject obj,Identity* ids=nullptr) {
    if(!obj.containsKey("nodes"))return true;
    JsonArray nodes=obj["nodes"].as<JsonArray>();
    if(nodes.isNull() || nodes.size()>maximum)return false;
    unsigned i=0;
    for(JsonVariant item:nodes) {
      if(ids && !ids[i].read(item))return false;
      auto& r=list[i++];
      if(!item["leds"].is<uint16_t>() || !(r.leds=item["leds"].as<uint16_t>()) ||
         !r.parse(item["ip"].as<const char*>()) || !r.local())return false;
    }
    return valid();
  }
  void write(JsonObject o,const Identity* ids) const {
    JsonArray nodes=o.createNestedArray("nodes");
    for(unsigned i=0;i<maximum;i++) {
      const auto& r=list[i];
      if(!r.leds)break;
      JsonObject entry=nodes.createNestedObject();
      char s[16];
      snprintf(s,sizeof(s),"%u.%u.%u.%u",r.addr[0],r.addr[1],r.addr[2],r.addr[3]);
      entry["ip"]=String(s);
      entry["leds"]=r.leds;
      if(ids[i].name[0])entry["name"]=String(ids[i].name);
      if(ids[i].mac[0])entry["mac"]=String(ids[i].mac);
    }
  }
};

// WLED DNRGB realtime. One short-lived UDP socket, no frame buffer or receiver
// scene copies. A lost sender automatically releases receivers after 2 seconds.
class Mirror {
  WiFiUDP udp;
  uint32_t began=0;
  uint16_t offset=0;
  uint8_t index=0, sent=0;
  bool running=false, waiting=false, failed=false;
  const char* message="";
  static uint8_t channel(uint8_t rgb,uint8_t white,uint8_t level) {
    unsigned value=unsigned(rgb)+white;
    return uint8_t(((value>255?255:value)*unsigned(level)+127)/255);
  }
  void stop(const Receivers& targets) {
    if(!running)return;
    for(unsigned i=0;i<Receivers::maximum;++i) {
      const auto& dest=targets.list[i];
      if((sent&(1U<<i)) && dest.local() && udp.beginPacket(dest.ip(),udpPort)) {
        udp.write(uint8_t(4)); udp.write(uint8_t(0));
        udp.endPacket();
      }
    }
    udp.stop();
    running=waiting=failed=false;
    index=offset=sent=0;
    message="";
  }
public:
  const char* error() const { return message; }
  bool streaming() const { return sent!=0 && !message[0]; }
  void loop(const Receivers& targets,bool active,uint32_t now,uint8_t identify=0) {
    if(!active || !targets.list[0].leds || (!identify && (realtimeMode || !strip.getLengthTotal()))) {
      stop(targets);
      return;
    }
    // Send at most one datagram per WLED loop and start at most 12 frames/s.
    if(waiting && uint32_t(now-began)<84)return;
    if(!index && !offset){began=now; failed=false;}
    waiting=false;
    running=true;
    const auto& dest=targets.list[index];
    if(!dest.local() || !udpPort || !udp.beginPacket(dest.ip(),udpPort)) {
      failed=true;
      offset=dest.leds;
    } else {
      // WLED 16 ignores a single-pixel DNRGB datagram. Use DRGB for
      // a one-pixel device, and avoid a one-pixel trailing fragment.
      udp.write(uint8_t(dest.leds==1?2:4)); udp.write(uint8_t(2));
      if(dest.leds!=1) {
        udp.write(uint8_t(offset>>8)); udp.write(uint8_t(offset));
      }
      const unsigned remain=dest.leds-offset;
      const unsigned end=remain>480 ? offset+(remain==481?479:480) : dest.leds;
      const unsigned length=strip.getLengthTotal();
      const uint8_t level=strip.getBrightness();
      for(;offset<end;++offset) {
        // Steady cyan on just the selected receiver, independent of local
        // pixels, power state, saved settings and other receivers.
        if(identify) {
          udp.write(uint8_t(0)); udp.write(identify); udp.write(identify);
          continue;
        }
        const uint32_t color=strip.getPixelColor(uint32_t(offset)*length/dest.leds);
        const uint8_t white=color>>24;
        udp.write(channel(color>>16,white,level));
        udp.write(channel(color>>8,white,level));
        udp.write(channel(color,white,level));
      }
      if(udp.endPacket())sent|=1U<<index;
      else failed=true;
    }
    if(offset==dest.leds) {
      offset=0;
      if(++index==Receivers::maximum || !targets.list[index].leds) {
        index=0;
        waiting=true;
        message=failed?"Check WLED node addresses and Wi-Fi":"";
      }
    }
  }
};
} // namespace gd
