"""Build experimental GlowDeck UI packages without changing the stable UI."""
from ui_package import ROOT, pack
import gzip, re
profiles = re.findall(r'\[env:(gd_[a-z0-9_]+)\]', (ROOT/'platformio_override.ini').read_text())
main = gzip.compress((ROOT/'web/glowdeck/next.htm').read_bytes(), compresslevel=9, mtime=0)
sport = gzip.compress((ROOT/'web/sports.htm').read_bytes(), compresslevel=9, mtime=0)
out = ROOT/'dist'/'next-ui'
out.mkdir(parents=True, exist_ok=True)
for profile in profiles:
    data = pack(profile, main, sport)
    (out/(profile+'.gdu')).write_bytes(data)
    print(profile, len(data), 'bytes')
