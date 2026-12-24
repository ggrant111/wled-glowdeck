"""Create and validate GlowDeck filesystem bundles and the embedded recovery page."""
from pathlib import Path
import gzip,hashlib,json,os,re,struct,subprocess
ROOT=Path(__file__).resolve().parents[1]
HEADER=struct.Struct('<8s24s24sII')
MAGIC=b'GDU2501!'
# Release builds pass the release tag in GD_VERSION, so the firmware, the .gdu header and the
# GitHub update check all name the same release. Otherwise use library.json.
VERSION=os.environ.get('GD_VERSION','').strip().removeprefix('v') or json.loads((ROOT/'library.json').read_text())['version']
if not 0<len(VERSION)<24 or not re.fullmatch(r'[A-Za-z0-9.-]+',VERSION):
    raise SystemExit('GD_VERSION must be 1-23 letters, digits, dots or hyphens')
# Repository whose releases the controller checks for updates.
REPO=os.environ.get('GD_REPO') or os.environ.get('GITHUB_REPOSITORY') or 'ggrant111/wled-glowdeck'
if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+',REPO):
    raise SystemExit('GD_REPO must look like owner/name')

# Firmware takes up to 160 KB, but a full 4 MB controller has room for about 148 KB beside its
# scenes and the 48 KB kept for presets. A larger package can't be installed there.
LIMIT=37*4096

def pack(board,main,sport):
    assert len(board)<24 and len(VERSION)<24
    data=HEADER.pack(MAGIC,board.encode(),VERSION.encode(),len(main),len(sport))+main+sport
    data+=hashlib.sha256(data).digest()
    if len(data)>LIMIT:
        raise ValueError(f'UI package is {len(data)} bytes; full 4 MB controllers only have room for {LIMIT}')
    if unpack(data,board)!=(main,sport):
        raise ValueError('UI package does not match generated pages')
    return data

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

def main_page(wled):
    src=wled/'wled00'
    header=(src/'html_ui.h').read_text().split('PAGE_index[]',1)[1].split('}',1)[0]
    page=bytes(int(n,16) for n in re.findall(r'0x([0-9a-fA-F]{2})',header))
    # Both pages share a 148 KB package, so shorten the script further than WLED's bundler does.
    return subprocess.run(['node',str(ROOT/'tools/pack_main.cjs')],cwd=wled,input=page,check=True,capture_output=True).stdout

def prepare(wled,board):
    src=wled/'wled00'
    (src/'gd_recovery.h').write_text('#define GD_BOARD "'+board+'"\n#define GD_VERSION "'+VERSION+'"\n#define GD_REPO "'+REPO+'"\n'
        'static const uint8_t gdRecovery[] PROGMEM={'+','.join(map(str,recovery()))+'};\n')
    (src/'gd_store.h').write_bytes((ROOT/'firmware/ui_store.h').read_bytes())
    (src/'gd_remote.h').write_bytes((ROOT/'firmware/remote.h').read_bytes())
    (src/'gd_sums.h').write_bytes((ROOT/'firmware/sums.h').read_bytes())
    path=src/'wled_server.cpp'
    s=path.read_text()
    if '#include "gd_store.h"' not in s:
        init='void initServer()\n{'
        serve='handleStaticContent(request, F("/index.htm"), 200, FPSTR(CONTENT_TYPE_HTML), PAGE_index, PAGE_index_length);'
        if s.count(init)!=1 or s.count(serve)!=1:raise ValueError('Unexpected WLED routes')
        s=s.replace(init,'#include "gd_store.h"\n'+init+'\n  gdu::routes();').replace(serve,'gdu::page(request,false);')
        path.write_text(s)
    brand(src)

# WLED text a GlowDeck controller shows before it joins WiFi or after a reset.
# Each entry must match exactly once (or already be applied) so WLED updates fail loudly.
BRAND=(
    ('const.h','#define DEFAULT_AP_SSID     WLED_BRAND "-AP"','#define DEFAULT_AP_SSID     "GlowDeck-AP"'),
    ('const.h','#define DEFAULT_AP_PASS     "wled1234"','#define DEFAULT_AP_PASS     "glowdeck"'),
    ('set.cpp','F("Connect to WLED-AP to setup again")','F("Connect to the GlowDeck-AP WiFi network to set up again")'),
)

def brand(src):
    for name,old,new in BRAND:
        path=src/name
        s=path.read_text()
        if new in s:continue
        if s.count(old)!=1:raise ValueError('Unexpected WLED text in '+name)
        path.write_text(s.replace(old,new))
