"""Validate the chip, flash layout and dashboard in a GlowDeck PlatformIO build."""
import argparse, base64, os, subprocess
import gzip
import hashlib
import re
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def check_image(image, chip, flash):
    if len(image) < 56 or image[0] != 0xe9 or struct.unpack_from('<H', image, 12)[0] != chip:
        raise ValueError('Wrong chip ID or image magic')
    if (1 << (image[3] >> 4)) != flash:
        raise ValueError('Unexpected flash size in image header')
    if image[23] != 1 or hashlib.sha256(image[:-32]).digest() != image[-32:]:
        raise ValueError('Invalid ESP image digest')


def check_table(parts, flash, length):
    expected = {4: 0x1D0000, 8: 0x200000, 16: 0x300000}[flash]
    apps = {}
    end = 0x9000
    for pos in range(0, len(parts)-31, 32):
        magic, kind, subtype, start, size = struct.unpack_from('<HBBII', parts, pos)
        if magic == 0xebeb:
            if hashlib.md5(parts[:pos]).digest() != parts[pos+16:pos+32]:
                raise ValueError('Bad partition table checksum')
            break
        if magic != 0x50aa or start < end or not size:
            raise ValueError('Unexpected or overlapping partition')
        end = start + size
        if end > flash * 1024 * 1024:
            raise ValueError('Partition exceeds flash')
        if kind == 0:
            apps[subtype] = start, size
    else:
        raise ValueError('Missing partition table checksum')
    if apps != {16: (0x10000, expected), 17: (0x10000+expected, expected)}:
        raise ValueError(f'Unexpected OTA partition layout: {apps}')
    if length > expected:
        raise ValueError('OTA slot too small')
    return expected


def compact_page(wled):
    encoded = subprocess.check_output(['node', str(ROOT/'tools/pack.cjs')], cwd=wled)
    return base64.b64decode(encoded, validate=True)


def verify(wled, target, *, expected_sport=None):
    out = wled / '.pio/build' / target
    app = (out / 'firmware.bin').read_bytes()
    parts = (out / 'partitions.bin').read_bytes()
    factory = (out / 'firmware.factory.bin').read_bytes()
    chip = 9 if '_s3_' in target else 5 if '_c3_' in target else 0
    flash = 16 if 'n16' in target else 4 if target.endswith('_4m') else 8
    check_image(app, chip, flash)
    size = check_table(parts, flash, len(app))
    boot_at = 0x1000 if chip == 0 else 0
    boot_len = (out / 'bootloader.bin').stat().st_size
    check_image(factory[boot_at:boot_at + boot_len], chip, flash)
    if factory[0x8000:0x8000+len(parts)] != parts or factory[0x10000:] != app:
        raise ValueError('Merged image does not contain the verified table and application')
    if factory[0xe000:0x10000] == b'\xff' * 8192:
        raise ValueError('Missing OTA selection data')
    data = (ROOT / 'src/Web.h').read_text().split('{', 1)[1].split('}', 1)[0]
    page = bytes(map(int, re.findall(r'\d+', data)))
    if gzip.decompress(page) != (ROOT / 'web/sports.htm').read_bytes():
        raise ValueError('Stale sports header')
    from ui_package import unpack,recovery,main_page
    main,sport=unpack((wled/'glowdeck.gdu').read_bytes(),target)
    if expected_sport is None:
        expected_sport = compact_page(wled)
    if main != main_page(wled) or sport != expected_sport or any(x in app for x in (page,sport,main)):
        raise ValueError('Incorrect bundle or UI still in application')
    if any(x not in app for x in (recovery(),b'/gd/install',b'/sports',b'https://api-web.nhle.com')):
        raise ValueError('Missing recovery, routes or game engine')
    usage = f'{target}  {len(app):,} bytes of {size:,}, {size-len(app):,} spare'
    print(usage)
    if summary := os.getenv('GITHUB_STEP_SUMMARY'):
        with open(summary, 'a', encoding='utf-8') as report:
            print(f'- OTA `{target}` uses **{len(app):,}** of {size:,} bytes ({len(app)/size:.2%}). '
                  f'**{size-len(app):,} bytes free**.', file=report)
    print(hashlib.sha256(app).hexdigest(), target+'.ota.bin')
    print(hashlib.sha256(factory).hexdigest(), target+'.factory.bin')
    return app, factory


if __name__ == '__main__':
    args = argparse.ArgumentParser()
    args.add_argument('wled', type=Path)
    args.add_argument('target')
    opt = args.parse_args()
    verify(opt.wled, opt.target)
