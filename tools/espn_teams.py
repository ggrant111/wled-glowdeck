"""Refresh the ESPN team lists embedded in web/sports.htm.

Pro leagues come from ESPN's teams endpoint, college teams from its standings
(FBS football, Division I men's basketball). Each team is stored as
id,ABBR,Display name,primary,alternate with colors as 6-digit hex.
Run: python3 tools/espn_teams.py
"""
from pathlib import Path
import json, re, urllib.request

ROOT = Path(__file__).resolve().parents[1]
SITE = 'https://site.api.espn.com/apis/'
LEAGUES = {
    'nba': ('basketball/nba', None),
    'mlb': ('baseball/mlb', None),
    'nfl': ('football/nfl', None),
    'ncaaf': ('football/college-football', 80),
    'ncaab': ('basketball/mens-college-basketball', 50),
}

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'GlowDeck'}), timeout=60) as r:
        return json.load(r)

def colors(path):
    """Team colors by id. The college list endpoint is the only source of colors."""
    data = get(f'{SITE}site/v2/sports/{path}/teams?limit=1000')
    out = {}
    for t in data['sports'][0]['leagues'][0]['teams']:
        t = t['team']
        out[t['id']] = (t.get('color') or '', t.get('alternateColor') or '')
    return out

def entries(node):
    yield from node.get('standings', {}).get('entries', [])
    for child in node.get('children', []) or []:
        yield from entries(child)

def teams(path, group):
    palette = colors(path)
    if group:
        data = get(f'{SITE}v2/sports/{path}/standings?group={group}')
        found = {e['team']['id']: e['team'] for e in entries(data)}.values()
    else:
        data = get(f'{SITE}site/v2/sports/{path}/teams')
        found = [t['team'] for t in data['sports'][0]['leagues'][0]['teams']]
    rows = []
    for t in found:
        primary, alt = palette.get(t['id'], ('', ''))
        hexok = lambda c: c.lower() if re.fullmatch(r'[0-9a-fA-F]{6}', c or '') else ''
        name = t['displayName'].replace(',', ' ').replace(';', ' ').replace('|', ' ')
        rows.append(','.join([t['id'], t['abbreviation'], name, hexok(primary) or '516176', hexok(alt) or 'ffffff']))
    rows.sort(key=lambda r: r.split(',')[2].lower())
    assert len(rows) >= 28, (path, len(rows))
    return ';'.join(rows)

def main():
    lists = {code: teams(path, group) for code, (path, group) in LEAGUES.items()}
    block = 'const ESPN=' + json.dumps(lists, separators=(',', ':')) + ';'
    page = ROOT / 'web/sports.htm'
    html = page.read_text()
    html, n = re.subn(r'const ESPN=\{.*?\};', lambda m: block, html, count=1, flags=re.S)
    assert n == 1, 'Add a "const ESPN={};" line to web/sports.htm first'
    page.write_text(html)
    for code, rows in lists.items():
        print(code, rows.count(';') + 1, 'teams')

if __name__ == '__main__':
    main()
