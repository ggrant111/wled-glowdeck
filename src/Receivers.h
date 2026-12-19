#pragma once
#include "wled.h"

namespace gd {

// Stored as plain bytes. No IPAddress or String objects in NVS or FreeRTOS queues.
struct Receiver {
  uint8_t addr[4]={};
  // Keep the saved address/length layout. Zero marks an unused slot.
  static constexpr uint16_t unknown=65535;
  uint16_t leds=0;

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
// a byte-for-byte prefix of Settings. Both the browser and firmware verify identity.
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

// ArduinoJson keeps const char* values by reference. Copy snapshot buffers
// into the document so they survive until WLED sends its response.
inline void copyField(JsonObject o,const char* key,const char* value) {
  o[key]=String(value);
}

struct Receivers {
  static constexpr unsigned maximum=4;
  Receiver list[maximum];

  bool valid() const {
    for(unsigned i=0;i<maximum;++i) {
      auto& r=list[i];
      if(!r.leds)continue;
      if(i && !list[i-1].leds)return false;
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
      r.leds=Receiver::unknown;
      if(item.containsKey("leds") && (!item["leds"].is<uint16_t>() ||
          !(r.leds=item["leds"].as<uint16_t>()) || r.leds==Receiver::unknown))return false;
      if(!r.parse(item["ip"].as<const char*>()) || !r.local())return false;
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
      copyField(entry,"ip",s);
      if(r.leds!=Receiver::unknown)entry["leds"]=r.leds;
      if(ids[i].name[0])copyField(entry,"name",ids[i].name);
      if(ids[i].mac[0])copyField(entry,"mac",ids[i].mac);
    }
  }
};

} // namespace gd
