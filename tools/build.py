"""Build GlowDeck in its own pinned WLED checkout. Never uploads to a device."""
from ui_package import prepare
import argparse, os, re, shutil, subprocess, sys
from verify import verify, ROOT, compact_page

REVISION='c9fca5cb4be5200188babacb08d675ba0ff18340'
profiles=re.findall(r'\[env:(gd_[a-z0-9_]+)\]',(ROOT/'platformio_override.ini').read_text())
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('profile',choices=profiles)
parser.add_argument('--jobs',type=int,default=os.cpu_count() or 2,
                    help='parallel compile jobs (default: all CPU cores)')
parser.add_argument('--reinstall',action='store_true',
                    help='run npm ci even if node_modules is already up to date')
args=parser.parse_args()

if not all(shutil.which(t) for t in ('git','pio','node','npm')):
    sys.exit('Install Git, Node with npm, and PlatformIO Core. See README.md.')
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
dest=checkout/'usermods/GlowDeck'
dest.mkdir(exist_ok=True)
shutil.copytree(ROOT/'src',dest/'src',dirs_exist_ok=True)
shutil.copy2(ROOT/'library.json',dest)
shutil.copy2(ROOT/'platformio_override.ini',checkout)
module=dest/'src/GlowDeck.cpp'
module.write_text('#define GD_FILESYSTEM_UI 1\n'+module.read_text())
# Keep supporting assets from the pinned WLED checkout.
for name in ('index.htm', 'index.css', 'index.js', 'common.js', 'style.css'):
    shutil.copyfile(ROOT / 'web' / 'glowdeck' / name, checkout / 'wled00' / 'data' / name)
if args.profile == 'gd_c3_4m':
    # Trim the optional upstream upgrade survey only in the disposable C3 copy.
    ui = checkout / 'wled00/data/index.js'
    js = ui.read_text()
    begin = js.index('// Version reporting feature')
    end = js.index('\nsize();', begin)
    js = js[:begin].replace('checkVersionUpgrade(i);', '') + js[end:]
    if 'checkVersionUpgrade(' in js:
        sys.exit('Unexpected upgrade reporting call')
    ui.write_text(js)
# npm ci deletes and reinstalls node_modules. npm writes its hidden lockfile last, so a
# newer one means the previous install of this pinned checkout completed.
installed = checkout / 'node_modules' / '.package-lock.json'
lock = checkout / 'package-lock.json'
if args.reinstall or not installed.exists() or installed.stat().st_mtime < lock.stat().st_mtime:
    run('npm', 'ci')
else:
    print('node_modules is up to date; skipping npm ci (use --reinstall to force)', flush=True)
run('node', str(ROOT/'tests/preview.cjs'),cwd=ROOT)
run('npm', 'run', 'build', '--', '--force')
prepare(checkout,args.profile,compact_page(checkout))
run('pio','run','-e',args.profile,'-j',str(args.jobs))
print('Final OTA bytes:', (checkout / '.pio' / 'build' / args.profile / 'firmware.bin').stat().st_size, flush=True)
app, factory = verify(checkout, args.profile)
out = ROOT / 'dist'
out.mkdir(exist_ok=True)
shutil.copy2(checkout/'glowdeck.gdu',out/(args.profile+'.gdu'))
for kind, data in [('ota', app), ('factory', factory)]:
    artifact = out / (args.profile + '.' + kind + '.bin')
    artifact.write_bytes(data)
    print('Verified image:', artifact)
