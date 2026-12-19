#include <openssl/evp.h>
using mbedtls_md_context_t=EVP_MD_CTX*;
#define MBEDTLS_MD_SHA256 1
void mbedtls_md_init(EVP_MD_CTX** c){*c=EVP_MD_CTX_new();}
auto mbedtls_md_info_from_type(int){return EVP_sha256();}
int mbedtls_md_setup(EVP_MD_CTX** c,const EVP_MD* m,int){return !EVP_DigestInit_ex(*c,m,nullptr);}
int mbedtls_md_starts(EVP_MD_CTX**){return 0;}
int mbedtls_md_update(EVP_MD_CTX** c,uint8_t* b,size_t n){return !EVP_DigestUpdate(*c,b,n);}
int mbedtls_md_finish(EVP_MD_CTX** c,uint8_t* b){return !EVP_DigestFinal_ex(*c,b,nullptr);}
void mbedtls_md_free(EVP_MD_CTX** c){EVP_MD_CTX_free(*c);}
