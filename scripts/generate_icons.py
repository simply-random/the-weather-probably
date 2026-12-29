"""Generate PNG PWA icons matching public/icon.svg using only the Python stdlib."""

from __future__ import annotations

import math
import struct
import zlib
from pathlib import Path
from typing import List, Sequence, Tuple

RGB = Tuple[float, float, float]
Point = Tuple[float, float]


def hex_rgb(value: str) -> RGB:
    v = value.lstrip('#')
    return (int(v[0:2], 16) / 255.0, int(v[2:4], 16) / 255.0, int(v[4:6], 16) / 255.0)


def lerp_rgb(a: RGB, b: RGB, t: float) -> RGB:
    t = max(0.0, min(1.0, t))
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def clamp01(v: float) -> float:
    return 0.0 if v <= 0.0 else (1.0 if v >= 1.0 else v)


def sample_cubic(p0: Point, p1: Point, p2: Point, p3: Point, steps: int = 48) -> List[Point]:
    pts: List[Point] = []
    for i in range(steps + 1):
        t = i / steps
        mt = 1.0 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def build_strokes() -> List[dict]:
    c1 = sample_cubic((96.0, 220.0), (160.0, 170.0), (260.0, 170.0), (330.0, 220.0), 48)
    c1.extend(sample_cubic((330.0, 220.0), (370.0, 250.0), (415.0, 245.0), (430.0, 215.0), 32)[1:])
    c2 = sample_cubic((84.0, 295.0), (175.0, 245.0), (290.0, 255.0), (385.0, 305.0), 48)
    c3 = sample_cubic((126.0, 365.0), (205.0, 335.0), (285.0, 340.0), (355.0, 370.0), 48)
    return [
        {
            'pts': c1,
            'width': 28.0,
            'opacity': 1.0,
            'color_a': hex_rgb('#38bdf8'),
            'color_b': hex_rgb('#facc15'),
            'grad_x0': 96.0,
            'grad_x1': 430.0,
        },
        {
            'pts': c2,
            'width': 22.0,
            'opacity': 0.9,
            'color_a': hex_rgb('#e0f2fe'),
            'color_b': hex_rgb('#e0f2fe'),
            'grad_x0': 84.0,
            'grad_x1': 385.0,
        },
        {
            'pts': c3,
            'width': 18.0,
            'opacity': 0.75,
            'color_a': hex_rgb('#7dd3fc'),
            'color_b': hex_rgb('#7dd3fc'),
            'grad_x0': 126.0,
            'grad_x1': 355.0,
        },
    ]


def rounded_rect_sdf(x: float, y: float, size: float, radius: float) -> float:
    half = size * 0.5
    dx = abs(x - half) - (half - radius)
    dy = abs(y - half) - (half - radius)
    outside = math.hypot(max(dx, 0.0), max(dy, 0.0))
    inside = min(max(dx, dy), 0.0)
    return outside + inside - radius


def min_dist_to_polyline(x: float, y: float, segs: Sequence[Tuple[float, float, float, float, float]]) -> float:
    best_sq = float('inf')
    for x0, y0, dx, dy, len_sq in segs:
        if len_sq <= 1e-12:
            d_sq = (x - x0) ** 2 + (y - y0) ** 2
        else:
            t = ((x - x0) * dx + (y - y0) * dy) / len_sq
            if t < 0.0:
                t = 0.0
            elif t > 1.0:
                t = 1.0
            px = x0 + t * dx
            py = y0 + t * dy
            d_sq = (x - px) ** 2 + (y - py) ** 2
        if d_sq < best_sq:
            best_sq = d_sq
    return math.sqrt(best_sq)


def blend_over(dst: List[float], src_rgb: RGB, src_a: float) -> None:
    if src_a <= 0.0:
        return
    inv_a = 1.0 - src_a
    out_a = src_a + dst[3] * inv_a
    if out_a <= 1e-9:
        return
    dst[0] = (src_rgb[0] * src_a + dst[0] * dst[3] * inv_a) / out_a
    dst[1] = (src_rgb[1] * src_a + dst[1] * dst[3] * inv_a) / out_a
    dst[2] = (src_rgb[2] * src_a + dst[2] * dst[3] * inv_a) / out_a
    dst[3] = out_a


def render_icon(size: int, rounded: bool, artwork_scale: float = 1.0) -> bytes:
    bg_a = hex_rgb('#0f172a')
    bg_b = hex_rgb('#1d4ed8')
    view = 512.0
    inv = view / size
    radius = 112.0 if rounded else 0.0

    # Build straight-alpha float buffer [r, g, b, a]
    buf = [[0.0, 0.0, 0.0, 0.0] for _ in range(size * size)]
    for py in range(size):
        vy = (py + 0.5) * inv
        row_off = py * size
        for px in range(size):
            vx = (px + 0.5) * inv
            if rounded:
                sdf = rounded_rect_sdf(vx, vy, view, radius)
                cov = clamp01(0.5 - sdf / inv)
            else:
                cov = 1.0
            if cov <= 0.0:
                continue
            gt = (vx + vy) / (2.0 * view)
            col = lerp_rgb(bg_a, bg_b, gt)
            buf[row_off + px] = [col[0], col[1], col[2], cov]

    # Map viewport coordinates into scaled artwork coordinates centered at (256, 256)
    center = view * 0.5
    inv_scale = 1.0 / artwork_scale
    px_to_art = inv * inv_scale

    for st in build_strokes():
        pts = st['pts']
        hw = st['width'] * 0.5
        segs = []
        min_x = min_y = float('inf')
        max_x = max_y = float('-inf')
        for i in range(len(pts) - 1):
            x0, y0 = pts[i]
            x1, y1 = pts[i + 1]
            dx = x1 - x0
            dy = y1 - y0
            segs.append((x0, y0, dx, dy, dx * dx + dy * dy))
            min_x = min(min_x, x0, x1)
            max_x = max(max_x, x0, x1)
            min_y = min(min_y, y0, y1)
            max_y = max(max_y, y0, y1)

        pad = hw + 2.0 * px_to_art
        ix0 = max(0, int(math.floor(((min_x - pad - center) * artwork_scale + center) / inv)))
        ix1 = min(size - 1, int(math.ceil(((max_x + pad - center) * artwork_scale + center) / inv)))
        iy0 = max(0, int(math.floor(((min_y - pad - center) * artwork_scale + center) / inv)))
        iy1 = min(size - 1, int(math.ceil(((max_y + pad - center) * artwork_scale + center) / inv)))

        grad_span = max(1e-6, st['grad_x1'] - st['grad_x0'])
        for py in range(iy0, iy1 + 1):
            vy = (py + 0.5) * inv
            ay = (vy - center) * inv_scale + center
            row_off = py * size
            for px in range(ix0, ix1 + 1):
                dst = buf[row_off + px]
                if dst[3] <= 0.0:
                    continue
                vx = (px + 0.5) * inv
                ax = (vx - center) * inv_scale + center
                d = min_dist_to_polyline(ax, ay, segs)
                cov = clamp01(0.5 - (d - hw) / px_to_art)
                if cov <= 0.0:
                    continue
                t = (ax - st['grad_x0']) / grad_span
                col = lerp_rgb(st['color_a'], st['color_b'], t)
                blend_over(dst, col, cov * st['opacity'])

    raw = bytearray()
    for py in range(size):
        raw.append(0)  # PNG filter type 0 (None)
        row_off = py * size
        for px in range(size):
            r, g, b, a = buf[row_off + px]
            raw.append(max(0, min(255, int(round(r * 255.0)))))
            raw.append(max(0, min(255, int(round(g * 255.0)))))
            raw.append(max(0, min(255, int(round(b * 255.0)))))
            raw.append(max(0, min(255, int(round(a * 255.0)))))

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', crc)

    ihdr = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=9)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', idat) + chunk(b'IEND', b'')


def main() -> None:
    out_dir = Path(__file__).resolve().parent.parent / 'public'
    out_dir.mkdir(parents=True, exist_ok=True)
    specs = [
        ('apple-touch-icon.png', 180, False, 1.0),
        ('icon-192.png', 192, True, 1.0),
        ('icon-512.png', 512, True, 1.0),
        ('icon-maskable-512.png', 512, False, 0.78),
    ]
    for name, size, rounded, scale in specs:
        target = out_dir / name
        data = render_icon(size, rounded=rounded, artwork_scale=scale)
        target.write_bytes(data)
        print(f'Wrote {target.name} ({size}x{size}, {len(data):,} bytes)')


if __name__ == '__main__':
    main()
