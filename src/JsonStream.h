#pragma once
#include <stddef.h>
#include <stdint.h>
#include <string.h>

namespace gd {

// Byte-at-a-time JSON tokenizer shared by the NHL and ESPN parsers, so the
// firmware carries one copy. It validates the syntax, tracks the container
// stack and hands each key, container and scalar to the parser's hooks.
// Strings longer than the token buffer are kept as empty strings.
class JsonStream {
 public:
  bool feed(const char* bytes,size_t len){
    if(failed_)return false;
    for(size_t i=0;i<len;++i)if(!consume(bytes[i])){failed_=true;return false;}
    return true;
  }

 protected:
  enum Stage : uint8_t { FirstKey, FirstItem, NeedKey, NeedColon, NeedValue, CommaOrEnd };
  // scope and key are the parser's own enums. Scope 0 skips a subtree, key 0
  // is any key not in the parser's table.
  struct Frame {
    // With uniqueKeys, one bit per key already read in this object.
    // Otherwise the number of child containers opened so far.
    uint32_t used;
    uint8_t scope, key;
    Stage stage;
    bool array;
  };
  static const size_t MaxDepth=24;

  // keys: the parser's key names, indexed by key and starting with "".
  // uniqueKeys: reject an object repeating one of those keys.
  // strictZero: reject numbers with a leading zero, such as 07.
  JsonStream(const char* const* keys,uint8_t keyCount,bool uniqueKeys,bool strictZero)
    :keys_(keys),keyCount_(keyCount),uniqueKeys_(uniqueKeys),strictZero_(strictZero){}
  ~JsonStream()=default;

  // Scope of a new container. parent is null for the root object. Without
  // uniqueKeys, parent->used is the new container's index among its siblings.
  // A negative result rejects the document.
  virtual int open(const Frame* parent,bool array)=0;
  virtual bool close(const Frame& f)=0;
  // Called for scalars outside skipped scopes. token_ holds the text.
  virtual bool scalar(Frame& f,bool quoted)=0;

  static bool same(const char* a,const char* b){return strcmp(a,b)==0;}
  static bool digit(char c){return c>='0'&&c<='9';}

  // JSON number syntax, with leading zeros allowed unless strictZero.
  bool number(const char* s) const {
    if(*s=='-')++s;
    if(!digit(*s))return false;
    if(strictZero_&&*s=='0')++s;
    else while(digit(*s))++s;
    if(*s=='.'){++s;if(!digit(*s))return false;while(digit(*s))++s;}
    if(*s=='e'||*s=='E'){++s;if(*s=='+'||*s=='-')++s;if(!digit(*s))return false;while(digit(*s))++s;}
    return !*s;
  }

  bool failed_=false, complete_=false;
  char token_[32];

 private:
  enum Lex : uint8_t { Idle, Quoted, Escape, Unicode, Literal };
  Frame stack_[MaxDepth];
  size_t depth_=0, used_=0;
  const char* const* keys_;
  uint8_t keyCount_;
  Lex lex_=Idle;
  bool key_=false, tooLong_=false;
  const bool uniqueKeys_, strictZero_;
  unsigned hex_=0, digits_=0;

  uint8_t keyFor(const char* s) const {
    for(uint8_t i=1;i<keyCount_;++i)if(same(keys_[i],s))return i;
    return 0;
  }
  bool openContainer(bool array){
    if(depth_>=MaxDepth)return false;
    Frame* parent=depth_?&stack_[depth_-1]:nullptr;
    if(!parent&&array)return false;
    const int child=open(parent,array);
    if(child<0)return false;
    if(parent&&!uniqueKeys_)++parent->used;
    stack_[depth_++]={0,uint8_t(child),0,array?FirstItem:FirstKey,array};
    return true;
  }
  void append(char c){
    if(used_+1<sizeof(token_))token_[used_++]=c;
    else tooLong_=true;
  }
  bool endToken(){
    Frame& f=stack_[depth_-1];
    const bool quoted=lex_==Quoted;
    lex_=Idle;
    if(tooLong_&&!quoted)return false;
    token_[used_]=0;
    if(tooLong_)token_[0]=0;
    if(key_){
      f.key=f.scope?keyFor(token_):0;
      if(uniqueKeys_&&f.key){
        const uint32_t bit=uint32_t(1)<<f.key;
        if(f.used&bit)return false;
        f.used|=bit;
      }
      f.stage=NeedColon;
      return true;
    }
    if(!quoted&&!same(token_,"true")&&!same(token_,"false")&&!same(token_,"null")&&!number(token_))return false;
    return !f.scope||scalar(f,quoted);
  }
  bool stringByte(char c){
    if(lex_==Unicode){
      unsigned v;
      if(digit(c))v=c-'0';
      else if(c>='a'&&c<='f')v=c-'a'+10;
      else if(c>='A'&&c<='F')v=c-'A'+10;
      else return false;
      hex_=hex_*16+v;
      if(++digits_==4){append(hex_>=32&&hex_<127?char(hex_):'?');lex_=Quoted;}
    } else if(lex_==Escape){
      if(c=='u'){hex_=digits_=0;lex_=Unicode;}
      else if(c&&strchr("\"\\/bfnrt",c)){append('?');lex_=Quoted;}
      else return false;
    } else if(c=='"')return endToken();
    else if(c=='\\')lex_=Escape;
    else if(static_cast<unsigned char>(c)<32)return false;
    else append(c);
    return true;
  }
  bool consume(char c){
    if(lex_!=Idle&&lex_!=Literal)return stringByte(c);
    const bool space=c==' '||c=='\t'||c=='\r'||c=='\n';
    if(lex_==Literal){
      if(!space&&c!=','&&c!=']'&&c!='}'){
        if(!c)return false;
        append(c);return true;
      }
      if(!endToken())return false;
    }
    if(space)return true;
    if(complete_)return false;
    if(!depth_)return c=='{'&&openContainer(false);
    Frame& f=stack_[depth_-1];
    if(c=='}'||c==']'){
      if(f.array!=(c==']'))return false;
      if(f.stage!=FirstKey&&f.stage!=FirstItem&&f.stage!=CommaOrEnd)return false;
      if(!close(f))return false;
      complete_=--depth_==0;
      return true;
    }
    if(f.stage==CommaOrEnd){
      if(c!=',')return false;
      f.stage=f.array?NeedValue:NeedKey;
      return true;
    }
    if(f.stage==NeedColon){
      if(c!=':')return false;
      f.stage=NeedValue;return true;
    }
    key_=f.stage==FirstKey||f.stage==NeedKey;
    if(key_&&c!='"')return false;
    f.stage=CommaOrEnd;
    if(c=='{'||c=='[')return openContainer(c=='[');
    used_=0;tooLong_=false;
    if(c=='"')lex_=Quoted;
    else if(digit(c)||c=='-'||c=='n'||c=='t'||c=='f'){append(c);lex_=Literal;}
    else return false;
    return true;
  }
};

} // namespace gd
