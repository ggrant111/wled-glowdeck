"""Run host tests and check that the embedded dashboard matches its source."""
from pathlib import Path
import gzip, os, re, subprocess, sys, tempfile

root = Path(__file__).resolve().parents[1]
wled = Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root.parents[1]
assert (wled/'wled00/wled.h').is_file(), 'Pass the WLED checkout as the first argument'
data = (root/'src/Web.h').read_text().split('{',1)[1].split('}',1)[0]
assert gzip.decompress(bytes(map(int,re.findall(r'\d+',data)))) == (root/'web/sports.htm').read_bytes()
web = (root/'web/sports.htm').read_text()
controller = (root/'src/GlowDeck.cpp').read_text()
lighting = (root/'src/Lights.h').read_text()
engine = (root/'src/Engine.h').read_text()
page_colors = sorted(re.findall(r"([A-Z]{3}):\['[^']+','(\w{6})','(\w{6})'", web))
firmware_colors = sorted(re.findall(r'\{"([A-Z]{3})",0x(\w{6}),0x(\w{6})\}', lighting))
teams = re.search(r'teams\[\]="([A-Z]+)"', controller)[1]
assert len(page_colors)==32 and page_colors==firmware_colors
assert sorted(re.findall('[A-Z]{3}', teams))==[t[0] for t in page_colors]
keys = re.findall(r"([a-z]+):'",web.split('const EVENTS={')[1].split('}')[0])
ids = re.findall(r'"([a-z]+)"',engine.split('keys[] = {')[1].split('}')[0])
assert keys==ids and len(ids)==12
print('Embedded page, 32 team palettes and 12 event mappings verified',flush=True)
with tempfile.TemporaryDirectory() as tmp:
    for part in ('engine','parser','espn','lights','controller','dns'):
        exe = Path(tmp)/(part+('.exe' if os.name=='nt' else ''))
        flags=['-std=c++11'] if part in ('engine','parser','espn') else ['-std=c++17']
        src='tests/'+part+'.cpp'
        if part in ('lights','controller'):
            src='tests/'+part+'/test.cpp'
            flags += ['-Itests/'+part, '-I'+str(wled/'wled00/src/dependencies/json')]
        if part == 'dns':
            src='tests/dns/test.cpp'
            flags += ['-Itests/dns', '-I'+str(wled/'wled00')]
        subprocess.run([os.getenv('CXX','g++'),*flags,'-Wall','-Wextra','-Werror',src,'-o',str(exe)],cwd=root,check=True)
        subprocess.run([str(exe)],check=True)
    if sys.platform.startswith('linux') and (wled/'glowdeck.gdu').exists():
        exe=Path(tmp)/'store-test'
        subprocess.run([os.getenv('CXX','g++'),'-std=c++17','-Itests/fsui','-I'+str(wled/'wled00'),
                        'tests/fsui/test.cpp','-lcrypto','-o',str(exe)],cwd=root,check=True)
        subprocess.run([str(exe),str(wled/'glowdeck.gdu')],check=True)
