"""Generate crisp PNG PWA icons (180, 192, 512, maskable 512) for all sister apps.

Uses numpy + Python stdlib (zlib/struct) so it runs with zero external image libraries.
Matches each app's `public/icon.svg` visual identity.
"""

from __future__ import annotations

import struct
import zlib
from pathlib import Path
from typing import Callable, List, Tuple

import numpy as np

ROOT = Path(__file__).resolve().parent.parent


def hex_rgb(value: str) -> np.ndarray:
    v = value.lstrip('#')
    return np.array([int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16)], dtype=np.float32)


def write_png(path: Path, rgba: np.ndarray) -> None:
    h, w, _ = rgba.shape
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw.extend(rgba[y].tobytes())

    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', crc)

    ihdr = struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IDAT', zlib.compress(bytes(raw), 9)) + chunk(b'IEND', b'')
    path.write_bytes(png)


def rounded_rect_alpha(xx: np.ndarray, yy: np.ndarray, r: float) -> np.ndarray:
    # xx, yy in [0, 512]
    cx = np.maximum(np.abs(xx - 256.0) - (256.0 - r), 0.0)
    cy = np.maximum(np.abs(yy - 256.0) - (256.0 - r), 0.0)
    d = np.hypot(cx, cy) - r
    return np.clip(0.5 - d * 0.5, 0.0, 1.0)


def blend(dst: np.ndarray, color: np.ndarray, alpha: np.ndarray) -> None:
    a = np.clip(alpha, 0.0, 1.0)[..., None]
    dst[..., :3] = dst[..., :3] * (1.0 - a) + color * a


def sample_cubic(p0: Tuple[float, float], p1: Tuple[float, float], p2: Tuple[float, float], p3: Tuple[float, float], n: int = 36) -> List[Tuple[float, float]]:
    pts = []
    for i in range(n + 1):
        t = i / n
        mt = 1.0 - t
        x = mt**3 * p0[0] + 3 * mt**2 * t * p1[0] + 3 * mt * t**2 * p2[0] + t**3 * p3[0]
        y = mt**3 * p0[1] + 3 * mt**2 * t * p1[1] + 3 * mt * t**2 * p2[1] + t**3 * p3[1]
        pts.append((x, y))
    return pts


def polyline_dist(xx: np.ndarray, yy: np.ndarray, pts: List[Tuple[float, float]]) -> np.ndarray:
    best = np.full_like(xx, 1e9, dtype=np.float32)
    for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:]):
        dx, dy = x1 - x0, y1 - y0
        l2 = dx * dx + dy * dy
        if l2 < 1e-6:
            d = np.hypot(xx - x0, yy - y0)
        else:
            t = np.clip(((xx - x0) * dx + (yy - y0) * dy) / l2, 0.0, 1.0)
            d = np.hypot(xx - (x0 + t * dx), yy - (y0 + t * dy))
        best = np.minimum(best, d)
    return best


def stroke_alpha(dist: np.ndarray, width: float) -> np.ndarray:
    return np.clip((width * 0.5 + 1.5 - dist) / 3.0, 0.0, 1.0)


def circle_fill(xx: np.ndarray, yy: np.ndarray, cx: float, cy: float, r: float) -> np.ndarray:
    return np.clip((r + 1.5 - np.hypot(xx - cx, yy - cy)) / 3.0, 0.0, 1.0)


def make_canvas(size: int, bg0: str, bg1: str, maskable: bool) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    coords = (np.arange(size, dtype=np.float32) + 0.5) * (512.0 / size)
    yy, xx = np.meshgrid(coords, coords, indexing='ij')
    if maskable:
        # Shrink artwork to 80% safe zone inside full-bleed background
        ax = (xx - 256.0) / 0.8 + 256.0
        ay = (yy - 256.0) / 0.8 + 256.0
    else:
        ax, ay = xx, yy

    t = np.clip((xx + yy) / 1024.0, 0.0, 1.0)[..., None]
    c0, c1 = hex_rgb(bg0), hex_rgb(bg1)
    canvas = np.zeros((size, size, 4), dtype=np.float32)
    canvas[..., :3] = c0 * (1.0 - t) + c1 * t
    canvas[..., 3] = 255.0 if maskable else rounded_rect_alpha(xx, yy, 112.0) * 255.0
    return canvas, ax, ay, t


def draw_hub(size: int, maskable: bool) -> np.ndarray:
    canvas, x, y, _ = make_canvas(size, '#0b1220', '#1e293b', maskable)
    r = np.hypot(x - 256.0, y - 256.0)
    ring_a = stroke_alpha(np.abs(r - 144.0), 26.0)
    gt = np.clip((x + y) / 1024.0, 0.0, 1.0)[..., None]
    ring_col = hex_rgb('#38bdf8') * (1.0 - gt) + hex_rgb('#f97316') * gt
    blend(canvas, ring_col, ring_a)
    e1 = np.abs(np.hypot((x - 256.0) / 144.0, (y - 256.0) / 56.0) - 1.0) * 85.0
    blend(canvas, hex_rgb('#38bdf8'), stroke_alpha(e1, 12.0) * 0.65)
    e2 = np.abs(np.hypot((x - 256.0) / 56.0, (y - 256.0) / 144.0) - 1.0) * 85.0
    blend(canvas, hex_rgb('#fbbf24'), stroke_alpha(e2, 12.0) * 0.65)
    blend(canvas, hex_rgb('#f8fafc'), circle_fill(x, y, 256.0, 256.0, 22.0))
    return np.clip(np.rint(canvas), 0, 255).astype(np.uint8)


def draw_climate(size: int, maskable: bool) -> np.ndarray:
    canvas, x, y, _ = make_canvas(size, '#0f172a', '#1e293b', maskable)
    stripes = [
        (76, '#1d4ed8'), (116, '#3b82f6'), (156, '#60a5fa'), (196, '#93c5fd'),
        (236, '#fde68a'), (276, '#fbbf24'), (316, '#f97316'), (356, '#dc2626'), (396, '#991b1b'),
    ]
    for sx, col in stripes:
        m = ((x >= sx) & (x <= sx + 32) & (y >= 112) & (y <= 400)).astype(np.float32) * 0.58
        blend(canvas, hex_rgb(col), m)
    pts = sample_cubic((84, 344), (164, 334), (240, 294), (316, 226)) + sample_cubic((316, 226), (356, 190), (392, 158), (428, 134))
    d = polyline_dist(x, y, pts)
    gt = np.clip((x - 84.0) / 344.0, 0.0, 1.0)[..., None]
    col = hex_rgb('#60a5fa') * (1.0 - gt) + hex_rgb('#ef4444') * gt
    blend(canvas, col, stroke_alpha(d, 26.0))
    blend(canvas, hex_rgb('#ef4444'), circle_fill(x, y, 428.0, 134.0, 20.0))
    blend(canvas, hex_rgb('#fef2f2'), circle_fill(x, y, 428.0, 134.0, 12.0))
    return np.clip(np.rint(canvas), 0, 255).astype(np.uint8)


def draw_sky(size: int, maskable: bool) -> np.ndarray:
    canvas, x, y, _ = make_canvas(size, '#050b18', '#0f172a', maskable)
    pts1 = sample_cubic((72, 340), (140, 220), (210, 280), (278, 190)) + sample_cubic((278, 190), (330, 120), (392, 160), (444, 108))
    d1 = polyline_dist(x, y, pts1)
    gt = np.clip((x - 72.0) / 372.0, 0.0, 1.0)[..., None]
    col = hex_rgb('#22c55e') * (1.0 - gt) + hex_rgb('#a855f7') * gt
    blend(canvas, col, stroke_alpha(d1, 34.0) * 0.92)
    pts2 = sample_cubic((96, 382), (170, 296), (240, 328), (314, 246)) + sample_cubic((314, 246), (366, 190), (404, 214), (440, 182))
    blend(canvas, hex_rgb('#22c55e'), stroke_alpha(polyline_dist(x, y, pts2), 18.0) * 0.55)
    for sx, sy, sr, sc in [(140, 144, 8, '#f8fafc'), (212, 112, 6, '#bae6fd'), (364, 340, 7, '#f8fafc'), (118, 224, 5, '#fde68a')]:
        blend(canvas, hex_rgb(sc), circle_fill(x, y, sx, sy, sr))
    return np.clip(np.rint(canvas), 0, 255).astype(np.uint8)


def draw_ocean(size: int, maskable: bool) -> np.ndarray:
    canvas, x, y, _ = make_canvas(size, '#082f49', '#0f172a', maskable)
    pts1 = sample_cubic((68, 232), (124, 168), (188, 168), (244, 232)) + sample_cubic((244, 232), (300, 296), (364, 296), (444, 220))
    gt = np.clip((x - 68.0) / 376.0, 0.0, 1.0)[..., None]
    col = hex_rgb('#38bdf8') * (1.0 - gt) + hex_rgb('#2dd4bf') * gt
    blend(canvas, col, stroke_alpha(polyline_dist(x, y, pts1), 32.0))
    pts2 = sample_cubic((68, 320), (124, 256), (188, 256), (244, 320)) + sample_cubic((244, 320), (300, 384), (364, 384), (444, 308))
    blend(canvas, hex_rgb('#38bdf8'), stroke_alpha(polyline_dist(x, y, pts2), 20.0) * 0.65)
    return np.clip(np.rint(canvas), 0, 255).astype(np.uint8)


def draw_air(size: int, maskable: bool) -> np.ndarray:
    canvas, x, y, _ = make_canvas(size, '#1e1b4b', '#0f172a', maskable)
    blend(canvas, hex_rgb('#22c55e'), circle_fill(x, y, 176, 280, 64) * 0.82)
    blend(canvas, hex_rgb('#f59e0b'), circle_fill(x, y, 272, 228, 80) * 0.72)
    blend(canvas, hex_rgb('#a855f7'), circle_fill(x, y, 356, 272, 56) * 0.65)
    blend(canvas, hex_rgb('#38bdf8'), circle_fill(x, y, 144, 176, 15))
    blend(canvas, hex_rgb('#f97316'), circle_fill(x, y, 378, 158, 13))
    return np.clip(np.rint(canvas), 0, 255).astype(np.uint8)


def draw_ground(size: int, maskable: bool) -> np.ndarray:
    canvas, x, y, _ = make_canvas(size, '#1c1917', '#0f172a', maskable)
    r = np.hypot(x - 256.0, y - 256.0)
    blend(canvas, hex_rgb('#ef4444'), stroke_alpha(np.abs(r - 144.0), 14.0) * 0.35)
    blend(canvas, hex_rgb('#f97316'), stroke_alpha(np.abs(r - 96.0), 16.0) * 0.6)
    pts = [(68, 256), (160, 256), (192, 172), (236, 340), (278, 148), (318, 308), (350, 256), (444, 256)]
    blend(canvas, hex_rgb('#ef4444'), stroke_alpha(polyline_dist(x, y, pts), 24.0))
    return np.clip(np.rint(canvas), 0, 255).astype(np.uint8)


def draw_trip(size: int, maskable: bool) -> np.ndarray:
    canvas, x, y, _ = make_canvas(size, '#042f2e', '#0f172a', maskable)
    pts = sample_cubic((116, 376), (140, 260), (228, 296), (268, 228)) + sample_cubic((268, 228), (308, 160), (344, 196), (396, 132))
    gt = np.clip((x - 116.0) / 280.0, 0.0, 1.0)[..., None]
    col = hex_rgb('#14b8a6') * (1.0 - gt) + hex_rgb('#fbbf24') * gt
    blend(canvas, col, stroke_alpha(polyline_dist(x, y, pts), 28.0))
    blend(canvas, hex_rgb('#ffffff'), circle_fill(x, y, 116, 376, 26))
    blend(canvas, hex_rgb('#14b8a6'), circle_fill(x, y, 116, 376, 18))
    blend(canvas, hex_rgb('#ffffff'), circle_fill(x, y, 396, 132, 26))
    blend(canvas, hex_rgb('#fbbf24'), circle_fill(x, y, 396, 132, 18))
    return np.clip(np.rint(canvas), 0, 255).astype(np.uint8)


def draw_mountain(size: int, maskable: bool) -> np.ndarray:
    canvas, x, y, _ = make_canvas(size, '#0f172a', '#1e293b', maskable)
    # Main peak triangle (72,384) -> (216,144) -> (360,384)
    p1_left = 216.0 - (y - 144.0) * (144.0 / 240.0)
    p1_right = 216.0 + (y - 144.0) * (144.0 / 240.0)
    m1 = ((y >= 144.0) & (y <= 384.0) & (x >= p1_left) & (x <= p1_right)).astype(np.float32)
    # Secondary peak (264,384) -> (360,220) -> (444,384)
    p2_left = 360.0 - (y - 220.0) * (96.0 / 164.0)
    p2_right = 360.0 + (y - 220.0) * (84.0 / 164.0)
    m2 = ((y >= 220.0) & (y <= 384.0) & (x >= p2_left) & (x <= p2_right)).astype(np.float32)
    peak_mask = np.maximum(m1, m2)
    vt = np.clip((y - 144.0) / 240.0, 0.0, 1.0)[..., None]
    peak_col = hex_rgb('#93c5fd') * (1.0 - vt) + hex_rgb('#1d4ed8') * vt
    blend(canvas, peak_col, peak_mask)
    cap1 = ((y >= 144.0) & (y <= 224.0) & (x >= p1_left) & (x <= p1_right)).astype(np.float32)
    blend(canvas, hex_rgb('#f8fafc'), cap1)
    cap2 = ((y >= 220.0) & (y <= 268.0) & (x >= p2_left) & (x <= p2_right)).astype(np.float32)
    blend(canvas, hex_rgb('#e0f2fe'), cap2)
    return np.clip(np.rint(canvas), 0, 255).astype(np.uint8)


APPS: List[Tuple[str, Callable[[int, bool], np.ndarray]]] = [
    ('hub', draw_hub),
    ('climate', draw_climate),
    ('sky', draw_sky),
    ('ocean', draw_ocean),
    ('air', draw_air),
    ('ground', draw_ground),
    ('trip', draw_trip),
    ('mountain', draw_mountain),
]


def main() -> None:
    for name, fn in APPS:
        out_dir = ROOT / name / 'public'
        out_dir.mkdir(parents=True, exist_ok=True)
        write_png(out_dir / 'apple-touch-icon.png', fn(180, True))
        write_png(out_dir / 'icon-192.png', fn(192, False))
        write_png(out_dir / 'icon-512.png', fn(512, False))
        write_png(out_dir / 'icon-maskable-512.png', fn(512, True))
        print(f'Generated 4 PNG icons for {name}/public/')


if __name__ == '__main__':
    main()
