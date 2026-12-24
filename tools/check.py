"""Run host tests and check that the embedded dashboard matches its source."""
from pathlib import Path
import argparse, gzip, os, re, subprocess, sys, tempfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('wled', nargs='?', type=Path, default=root.parents[1])
parser.add_argument('--store-only', action='store_true', help='Skip common C++ suites on additional Linux release jobs')
args = parser.parse_args()
wled = args.wled.resolve()
if args.store_only and (not sys.platform.startswith('linux') or not (wled/'glowdeck.gdu').is_file()):
    parser.error('--store-only requires Linux and a generated glowdeck.gdu')
assert (wled/'wled00/wled.h').is_file(), 'Pass the WLED checkout as the first argument'
data = (root/'src/Web.h').read_text().split('{',1)[1].split('}',1)[0]
assert gzip.decompress(bytes(map(int,re.findall(r'\d+',data)))) == (root/'web/sports.htm').read_bytes()
web = (root/'web/sports.htm').read_text()
lighting = (root/'src/Lights.h').read_text()
engine = (root/'src/Engine.h').read_text()
page_colors = sorted(re.findall(r"([A-Z]{3}):\['[^']+','(\w{6})','(\w{6})'", web))
firmware_colors = sorted(re.findall(r'\{"([A-Z]{3})",0x(\w{6}),0x(\w{6})\}', lighting))
assert len(page_colors)==32 and page_colors==firmware_colors
assert len({team for team, _, _ in firmware_colors})==32
keys = re.findall(r"([a-z]+):'",web.split('const EVENTS={')[1].split('}')[0])
ids = re.findall(r'"([a-z]+)"',engine.split('keys[] = {')[1].split('}')[0])
assert keys==ids and len(ids)==12
print('Embedded page, 32 team palettes and 12 event mappings verified',flush=True)
subprocess.run([sys.executable,str(root/'tools/tokens.py'),'--check'],check=True)
with tempfile.TemporaryDirectory() as tmp:
    suites = () if args.store_only else ('engine','parser','espn','sound','lights','controller','dns','architectural','architectural_adapter','boom','layered','scenes','scene_store')
    for part in suites:
        exe = Path(tmp)/(part+('.exe' if os.name=='nt' else ''))
        flags=['-std=c++11'] if part in ('engine','parser','espn','sound') else ['-std=c++17']
        src='tests/'+part+'.cpp'
        if part in ('lights','controller','scene_store'):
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
