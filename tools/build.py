"""Build GlowDeck in its own pinned WLED checkout. Never uploads to a device."""
from ui_package import main_page, pack, prepare, recovery
import argparse, re, shutil, subprocess, sys
from verify import verify, ROOT, compact_page

REVISION='c9fca5cb4be5200188babacb08d675ba0ff18340'
profiles=re.findall(r'\[env:(gd_[a-z0-9_]+)\]',(ROOT/'platformio_override.ini').read_text())
parser=argparse.ArgumentParser(description=__doc__)
target=parser.add_mutually_exclusive_group(required=True)
target.add_argument('profile',nargs='?',choices=profiles)
target.add_argument('--ui-only',action='store_true',help='Build all compatible .gdu packages without PlatformIO')
parser.add_argument('--jobs',type=int,default=2)
args=parser.parse_args()

required=['git','node','npm']
if not args.ui_only:
    required.append('pio')
if not all(shutil.which(t) for t in required):
    sys.exit('Missing build tools. Required: '+', '.join(required)+'. See BUILD.md.')
work=ROOT/'.build'
work.mkdir(exist_ok=True)
checkout=work/'WLED'
def run(*cmd,cwd=checkout):
    subprocess.run(cmd,cwd=cwd,check=True)
if not checkout.exists():
    run('git','init','WLED',cwd=work)
    run('git','fetch','--depth','1','https://github.com/wled/WLED.git',REVISION)
    run('git','checkout','--detach','FETCH_HEAD')
if subprocess.check_output(['git','rev-parse','HEAD'],cwd=checkout,text=True).strip()!=REVISION:
    sys.exit('Unexpected revision in .build/WLED. Move that directory aside before rebuilding.')
# Apply once in the disposable dependency checkout. Stop if WLED no longer matches.
for filename in ('wled-lwip-dns.patch',):
    patch = str(ROOT / 'patches' / filename)
    if subprocess.run(['git', 'apply', '--reverse', '--check', patch], cwd=checkout,
                      stderr=subprocess.DEVNULL).returncode:
        run('git', 'apply', patch)
run(sys.executable, str(ROOT/'tools/embed.py'),cwd=ROOT)
run('node', str(ROOT/'tests/preview.cjs'),cwd=ROOT)

def compact_ui(profile):
    return profile=='gd_c3_4m'

def stage_web(compact):
    # WLED's bundler checks input mtimes. Leave unchanged inputs alone.
    for name in ('index.htm','index.css','index.js','common.js','style.css'):
        data=(ROOT/'web/glowdeck'/name).read_bytes()
        if name=='index.js' and compact:
            # Keep the existing C3 variant without the optional upgrade survey.
            begin=data.index(b'// Version reporting feature')
            end=data.index(b'\nsize();',begin)
            data=data[:begin].replace(b'checkVersionUpgrade(i);',b'')+data[end:]
            if b'checkVersionUpgrade(' in data:
                sys.exit('Unexpected upgrade reporting call')
        path=checkout/'wled00/data'/name
        if not path.exists() or path.read_bytes()!=data:
            # Force regeneration even on filesystems with coarse timestamps.
            (checkout/'wled00/html_ui.h').unlink(missing_ok=True)
            path.write_bytes(data)

out=ROOT/'dist'
if args.ui_only:
    run('npm','ci')
    sport=compact_page(checkout)
    # Build the shared main screen once and the C3 variant once.
    (out/'ui').mkdir(parents=True,exist_ok=True)
    groups = {}
    for profile in profiles:
        groups.setdefault(compact_ui(profile), []).append(profile)
    for compact, group in groups.items():
        stage_web(compact)
        run('npm','run','build')
        main=main_page(checkout)
        for profile in group:
            data=pack(profile,main,sport)
            (out/'ui'/(profile+'.gdu')).write_bytes(data)
            print(profile, len(data), 'bytes')
    sys.exit(0)

dest=checkout/'usermods/GlowDeck'
dest.mkdir(exist_ok=True)
shutil.copytree(ROOT/'src',dest/'src',dirs_exist_ok=True)
shutil.copy2(ROOT/'library.json',dest)
shutil.copy2(ROOT/'platformio_override.ini',checkout)
module=dest/'src/GlowDeck.cpp'
module.write_text('#define GD_FILESYSTEM_UI 1\n'+module.read_text())
stage_web(compact_ui(args.profile))
prepare(checkout,args.profile)
# The pinned WLED pre-build hook runs npm ci and npm run build.
run('pio','run','-e',args.profile,'-j',str(args.jobs))
print('Final OTA bytes:', (checkout / '.pio' / 'build' / args.profile / 'firmware.bin').stat().st_size, flush=True)
sport=compact_page(checkout)
data=pack(args.profile,main_page(checkout),sport)
(checkout/'glowdeck.gdu').write_bytes(data)
print('UI package:',len(data),'bytes; recovery:',len(recovery()),'bytes')
app, factory = verify(checkout, args.profile, expected_sport=sport)
out.mkdir(exist_ok=True)
shutil.copy2(checkout/'glowdeck.gdu',out/(args.profile+'.gdu'))
for kind, data in [('ota', app), ('factory', factory)]:
    artifact = out / (args.profile + '.' + kind + '.bin')
    artifact.write_bytes(data)
    print('Verified image:', artifact)
