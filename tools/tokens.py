"""Copy the shared design tokens in web/tokens.css into every page that uses them.

The main screen, the Sports page and the WLED settings pages are each bundled as a
single file, so they cannot load one stylesheet at runtime. Each holds a copy of
web/tokens.css between gd-tokens markers. Edit web/tokens.css, then run this script.
With --check it only reports copies that differ (tools/check.py runs that).
After changing web/sports.htm, run tools/embed.py too.
"""
from pathlib import Path
import re, sys

root = Path(__file__).resolve().parents[1]
targets = ['web/glowdeck/index.css', 'web/glowdeck/style.css', 'web/sports.htm', 'web/wled/edit.htm', 'web/wled/cpal.htm']
START, END = '/* gd-tokens:start (generated from web/tokens.css by tools/tokens.py) */', '/* gd-tokens:end */'
block = START + '\n' + (root / 'web/tokens.css').read_text().strip() + '\n' + END
check = '--check' in sys.argv
stale = []
for name in targets:
    path = root / name
    text = path.read_text()
    pattern = re.compile(re.escape(START) + r'.*?' + re.escape(END), re.S)
    if len(pattern.findall(text)) != 1:
        sys.exit(name + ' needs exactly one gd-tokens block')
    updated = pattern.sub(lambda _: block, text)
    if updated != text:
        stale.append(name)
        if not check:
            path.write_text(updated)
if check and stale:
    sys.exit('Design tokens out of date in ' + ', '.join(stale) + '. Run python tools/tokens.py')
print('Design tokens', 'checked' if check else 'written', 'in', len(targets), 'files')
