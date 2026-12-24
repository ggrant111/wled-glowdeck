"""Build GlowDeck in its own pinned WLED checkout. Never uploads to a device."""
from ui_package import main_page, pack, prepare, recovery, VERSION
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
def patch_applied(filename):
    return subprocess.run(['git', 'apply', '--reverse', '--check',
                           str(ROOT/'patches'/filename)], cwd=checkout,
                          stderr=subprocess.DEVNULL).returncode == 0

def apply_once(filename):
    if not patch_applied(filename):
        run('git', 'apply', str(ROOT/'patches'/filename))

apply_once('wled-lwip-dns.patch')
# The layered patch extends the architectural patch's registration and count.
# On a reused checkout its successful reverse check also confirms that the
# overlapping phase-one hunks are no longer independently reversible.
if not patch_applied('wled-roofline-fx.patch'):
    if not patch_applied('wled-scene-fx.patch'):
        if not patch_applied('wled-layered-fx.patch'):
            apply_once('wled-architectural-fx.patch')
            apply_once('wled-layered-fx.patch')
        apply_once('wled-scene-fx.patch')
    apply_once('wled-roofline-fx.patch')
apply_once('wled-preset-scene.patch')
run(sys.executable, str(ROOT/'tools/embed.py'),cwd=ROOT)
run('node', str(ROOT/'tests/preview.cjs'),cwd=ROOT)

# WLED pages that keep upstream content but show GlowDeck names. The credits, license and
# WLED version on settings_sec.htm stay as they are: the EUPL requires the notices.
# Names of other WLED lights and of WLED's sync protocol stay too. Applied to the pinned
# upstream file, so each change must match exactly once.
WLED_TEXT={
    'settings.htm':(('<title>WLED Settings</title>','<title>GlowDeck Settings</title>'),
        ("""<button type="submit" onclick="window.location=getURL('/settings/sec')">Security & Updates</button>""",
         """<button type="submit" onclick="window.location=getURL('/settings/sec')">Security & Updates</button>\n<button type="submit" onclick="window.location=getURL('/gd')">GlowDeck Updates</button>""")),
    'msg.htm':(('<title>WLED Message</title>','<title>GlowDeck</title>'),),
    'update.htm':(('<title>WLED Update</title>','<title>Firmware update</title>'),
        ('<h2>WLED Software Update</h2>','<h2>Firmware update</h2>\n\t\t<p>For GlowDeck releases, use <a href="/gd">GlowDeck Updates</a>. It installs the firmware and the interface together.</p>')),
    'edit.htm':(('<title>WLED File Editor</title>','<title>GlowDeck Files</title>'),
        ('centerDiv.innerHTML = "WLED File Editor";','centerDiv.innerHTML = "GlowDeck Files";')),
    'liveview.htm':(('<title>WLED Live Preview</title>','<title>GlowDeck Live View</title>'),),
    'liveviewws2D.htm':(('<title>WLED Live Preview</title>','<title>GlowDeck Live View</title>'),),
    'cpal/cpal.htm':(('<title>WLED Palette Editor</title>','<title>GlowDeck Palettes</title>'),
        ('<h1>WLED Palette Editor</h1>','<h1>Palette editor</h1>'),("lbl:'WLED Palettes'","lbl:'Built-in palettes'")),
    'settings_leds.htm':(('</a> WLED configuration and presets first!','</a> your configuration and presets first!'),),
    'settings_sync.htm':(('This may impact the responsiveness of WLED.','This may slow the controller down.'),),
    'settings_ui.htm':(('unique both to the WLED device and this browser','unique both to this controller and this browser'),
        ('browser, device or WLED IP address','browser, device or IP address')),
    'settings_sec.htm':(('<button type="button" onclick="U()">Update WLED</button>','<button type="button" onclick="U()">Firmware update</button>'),),
}

def wled_pages():
    pages={name:(ROOT/'web/wled'/name).read_bytes() for name in ('welcome.htm','404.htm')}
    for name,changes in WLED_TEXT.items():
        text=subprocess.run(['git','show','HEAD:wled00/data/'+name],cwd=checkout,check=True,
                            capture_output=True,text=True).stdout
        for old,new in changes:
            if text.count(old)!=1:sys.exit('Unexpected WLED text in '+name)
            text=text.replace(old,new)
        pages[name]=text.encode()
    return pages

def stage_web():
    # WLED's bundler checks input mtimes. Leave unchanged inputs alone.
    pages={name:(ROOT/'web/glowdeck'/name).read_bytes()
           for name in ('index.htm','index.css','index.js','easy.css','easy.js','common.js','style.css')}
    # The settings pages' header shows the same version as the firmware and .gdu.
    stamp=b"var GD_VER = 'dev';"
    if pages['common.js'].count(stamp)!=1:sys.exit('Version line missing from common.js')
    pages['common.js']=pages['common.js'].replace(stamp,("var GD_VER = '"+VERSION+"';").encode())
    pages.update(wled_pages())
    # GlowDeck stripes replace WLED's /favicon.ico (settings, Sports and /gd use it).
    pages['favicon.ico']=(ROOT/'web/favicon.ico').read_bytes()
    for name,data in pages.items():
        path=checkout/'wled00/data'/name
        if not path.exists() or path.read_bytes()!=data:
            # Force regeneration even on filesystems with coarse timestamps.
            (checkout/'wled00'/('html_other.h' if name=='favicon.ico' else 'html_ui.h')).unlink(missing_ok=True)
            path.write_bytes(data)

out=ROOT/'dist'
if args.ui_only:
    run('npm','ci')
    sport=compact_page(checkout)
    # Every board shares one main screen and one Sports page.
    (out/'ui').mkdir(parents=True,exist_ok=True)
    stage_web()
    run('npm','run','build')
    main=main_page(checkout)
    for profile in profiles:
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
stage_web()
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
