// Reads a release's SHA256SUMS.txt as it arrives, a few bytes at a time, and keeps the digests
// of two file names. It needs no heap: the controller reads it while an HTTPS connection holds
// most of the free memory, and on boards without PSRAM an 8 KB buffer can fail at that point.
#pragma once
#include <cstdint>
#include <cstring>
#include <cctype>
namespace gdsums {
inline bool hex(const char* s,uint8_t* out){
  for(int i=0;i<64;i++){
    const char c=tolower((unsigned char)s[i]);
    const int v=c>='0'&&c<='9'?c-'0':c>='a'&&c<='f'?c-'a'+10:-1;
    if(v<0)return false;
    out[i/2]=i%2?out[i/2]|v:v<<4;
  }
  return true;
}
// Lines: <64 hex digits><space><space or asterisk><file name>, as sha256sum writes them.
class Parser {
  const char* names[2];
  char line[160];
  size_t n=0;
  bool overflow=false;
  void end(){
    line[n]=0;
    if(n && line[n-1]=='\r')line[--n]=0;
    if(!overflow && n>66 && line[64]==' ' && (line[65]==' ' || line[65]=='*'))
      for(int i=0;i<2;i++)
        if(!strcmp(line+66,names[i]))found[i]=hex(line,digest[i]);
    n=0;
    overflow=false;
  }
public:
  uint8_t digest[2][32]={};
  bool found[2]={false,false};
  Parser(const char* first,const char* second):names{first,second}{}
  void feed(const char* p,size_t len){
    for(size_t i=0;i<len;i++){
      if(p[i]=='\n'){end();continue;}
      if(n<sizeof(line)-1)line[n++]=p[i];
      else overflow=true;
    }
  }
  // Call once after the last byte, for a final line without a newline.
  void finish(){if(n || overflow)end();}
};
}
