"""Create and validate GlowDeck filesystem bundles and the embedded recovery page."""
from pathlib import Path
import gzip,hashlib,json,re,struct
ROOT=Path(__file__).resolve().parents[1]
HEADER=struct.Struct('<8s24s24sII')
MAGIC=b'GDU2501!'
VERSION=json.loads((ROOT/'library.json').read_text())['version']

def pack(board,main,sport):
    assert len(board)<24 and len(VERSION)<24
    data=HEADER.pack(MAGIC,board.encode(),VERSION.encode(),len(main),len(sport))+main+sport
    return data+hashlib.sha256(data).digest()

def unpack(data,board):
    if not 96<=len(data)<=163840 or hashlib.sha256(data[:-32]).digest()!=data[-32:]:
        raise ValueError('Invalid size or digest')
    magic,target,version,a,b=HEADER.unpack_from(data)
    if magic!=MAGIC or target.rstrip(b'\0')!=board.encode() or version.rstrip(b'\0')!=VERSION.encode() or a+b+96!=len(data):
        raise ValueError('Incompatible UI')
    pages=data[64:64+a],data[64+a:-32]
    for page,key in zip(pages,(b'gdGrid',b'GlowDeck Sports')):
        if key not in gzip.decompress(page):raise ValueError('Missing UI component')
    return pages

def recovery():
    return gzip.compress((ROOT/'web/recovery.htm').read_bytes(),compresslevel=9,mtime=0)

def prepare(wled,board,sport):
    src=wled/'wled00'
    header=(src/'html_ui.h').read_text().split('PAGE_index[]',1)[1].split('}',1)[0]
    main=bytes(int(n,16) for n in re.findall(r'0x([0-9a-fA-F]{2})',header))
    data=pack(board,main,sport)
    unpack(data,board)
    (wled/'glowdeck.gdu').write_bytes(data)
    (src/'gd_recovery.h').write_text('#define GD_BOARD "'+board+'"\nstatic const uint8_t gdRecovery[] PROGMEM={'+','.join(map(str,recovery()))+'};\n')
    (src/'gd_store.h').write_bytes((ROOT/'firmware/ui_store.h').read_bytes())
    path=src/'wled_server.cpp'
    s=path.read_text()
    if '#include "gd_store.h"' not in s:
        init='void initServer()\n{'
        serve='handleStaticContent(request, F("/index.htm"), 200, FPSTR(CONTENT_TYPE_HTML), PAGE_index, PAGE_index_length);'
        if s.count(init)!=1 or s.count(serve)!=1:raise ValueError('Unexpected WLED routes')
        s=s.replace(init,'#include "gd_store.h"\n'+init+'\n  gdu::routes();').replace(serve,'gdu::page(request,false);')
        path.write_text(s)
    print('UI package:',len(data),'bytes; recovery:',len(recovery()),'bytes')
