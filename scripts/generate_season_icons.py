"""Generate PNG PWA icons matching season/public/icon.svg using only the Python stdlib."""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path
from typing import List, Tuple

RGB = Tuple[float, float, float]
Point = Tuple[float, float]


def hex_rgb(value: str) -> RGB:
    v = value.lstrip('#')
    return (int(v[0:2], 16) / 255.0, int(v[2:4], 16) / 255.0, int(v[4:6], 16) / 255.0)


def lerp_rgb(a: RGB, b: RGB, t: float) -> RGB:
    t = max(0.0, min(1.0, t))
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def sample_cubic(p0: Point, p1: Point, p2: Point, p3: Point, steps: int = 48) -> List[Point]:
    pts: List[Point] = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1.0 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def dist_seg(px: float, py: float, a: Point, b: Point) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    l2 = dx * dx + dy * dy
    if l2 <= 1e-12:
        return math.hypot(px - a[0], py - a[1])
    t = max(0.0, min(1.0, ((px - a[0]) * dx + (py - a[1]) * dy) / l2))
    return math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))


def write_png(path: Path, size: int, rgba: bytearray) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', crc)

    raw = bytearray()
    stride = size * 4
    for y in range(size):
        raw.append(0)
        raw.extend(rgba[y * stride : (y + 1) * stride])
    ihdr = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b'')
    path.write_bytes(png)


def render(size: int, maskable: bool = False) -> bytearray:
    bg0, bg1 = hex_rgb('#0f172a'), hex_rgb('#1e3a5f')
    c_blue, c_amber, c_orange = hex_rgb('#38bdf8'), hex_rgb('#fbbf24'), hex_rgb('#f97316')
    c_dash = hex_rgb('#cbd5e1')

    wave = sample_cubic((88.0, 308.0), (144.0, 378.0), (200.0, 378.0), (256.0, 256.0), 40)
    wave.extend(sample_cubic((256.0, 256.0), (312.0, 134.0), (368.0, 134.0), (424.0, 204.0), 40)[1:])
    dots = [(156.0, 348.0, c_blue), (256.0, 256.0, c_amber), (356.0, 164.0, c_orange)]

    scale = 0.8 if maskable else 1.0
    offset = 512.0 * (1.0 - scale) * 0.5
    radius = 0.0 if maskable else 112.0
    out = bytearray(size * size * 4)

    for py in range(size):
        for px in range(size):
            u = (px + 0.5) * 512.0 / size
            v = (py + 0.5) * 512.0 / size

            # Rounded-rect alpha
            alpha = 1.0
            if radius > 0.0:
                qx = max(0.0, abs(u - 256.0) - (256.0 - radius))
                qy = max(0.0, abs(v - 256.0) - (256.0 - radius))
                sd = math.hypot(qx, qy) - radius
                if sd > 1.5:
                    continue
                alpha = max(0.0, min(1.0, 0.5 - sd * size / 512.0))

            r, g, b = lerp_rgb(bg0, bg1, (u + v) / 1024.0)

            # Map into art coordinates
            x = (u - offset) / scale
            y = (v - offset) / scale

            # Dashed baseline
            if 92.0 <= x <= 420.0 and abs(y - 256.0) <= 6.0:
                if ((x - 92.0) % 32.0) <= 14.0:
                    da = max(0.0, min(1.0, (4.5 - abs(y - 256.0)) * 0.5)) * 0.55
                    r, g, b = lerp_rgb((r, g, b), c_dash, da)

            # Wave stroke
            dmin = 1e9
            for i in range(len(wave) - 1):
                d = dist_seg(x, y, wave[i], wave[i + 1])
                if d < dmin:
                    dmin = d
            if dmin < 17.0:
                wa = max(0.0, min(1.0, (15.0 - dmin) * 0.7 + 0.5))
                t = max(0.0, min(1.0, (x - 88.0) / (424.0 - 88.0)))
                wc = lerp_rgb(c_blue, c_amber, t * 2.0) if t < 0.5 else lerp_rgb(c_amber, c_orange, (t - 0.5) * 2.0)
                r, g, b = lerp_rgb((r, g, b), wc, wa)

            # Period dots
            for dx, dy, dc in dots:
                dd = math.hypot(x - dx, y - dy)
                if dd < 16.0:
                    da = max(0.0, min(1.0, (14.0 - dd) * 0.7 + 0.5))
                    r, g, b = lerp_rgb((r, g, b), dc, da)

            idx = (py * size + px) * 4
            out[idx] = int(round(r * 255))
            out[idx + 1] = int(round(g * 255))
            out[idx + 2] = int(round(b * 255))
            out[idx + 3] = int(round(alpha * 255))
    return out


def main() -> None:
    pub = Path(__file__).resolve().parent.parent / 'season' / 'public'
    pub.mkdir(parents=True, exist_ok=True)
    for name, sz, mask in [
        ('apple-touch-icon.png', 180, True),
        ('icon-192.png', 192, False),
        ('icon-512.png', 512, False),
        ('icon-maskable-512.png', 512, True),
    ]:
        write_png(pub / name, sz, render(sz, maskable=mask))
        print(f'wrote {pub / name}')


if __name__ == '__main__':
    main()
