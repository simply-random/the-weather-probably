"""Build GEFSv12 2000–2019 weekly reforecast model climatology (mean, t33, t67).

Reads 11-member Wednesday reforecasts from `s3://noaa-gefs-retrospective`
(`Days:1-10` and `Days:10-35`) for `tmp_2m` and `apcp_sfc`, downsamples to 1.0°
(181x360), and writes quantized `.i16.gz` climatology files per ISO week (1..52).

Usage:
    python3 pipeline/build_gefs_climate.py --out-dir ./climate-out --weeks 1-4
    python3 pipeline/build_gefs_climate.py --self-test
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ingest_grib as ig  # noqa: E402
import longrange_math as lm  # noqa: E402

REFORECAST_BASE = 'https://noaa-gefs-retrospective.s3.amazonaws.com/GEFSv12/reforecast'
REFORECAST_YEARS = range(2000, 2020)
REFORECAST_MEMBERS = ['c00'] + [f'p{i:02d}' for i in range(1, 11)]

# Scales for stored climatology grids
CLIM_SCALES = {
    'temp': 0.05,    # °C (range ±1638 °C)
    'precip': 0.1,   # mm per period (range 0..3276 mm)
}


def wednesdays_for_week(week: int, years: Sequence[int] = tuple(REFORECAST_YEARS)) -> List[dt.date]:
    """Return all Wednesday reforecast dates falling within ISO week `week` (±1 week window)."""
    target_weeks = {((week - 2) % 52) + 1, week, (week % 52) + 1}
    dates: List[dt.date] = []
    for y in years:
        d = dt.date(y, 1, 1)
        # Advance to first Wednesday
        d += dt.timedelta(days=(2 - d.weekday()) % 7)
        while d.year == y:
            iso_w = min(d.isocalendar()[1], 52)
            if iso_w in target_weeks:
                dates.append(d)
            d += dt.timedelta(days=7)
    return dates


def reforecast_urls(date: dt.date, member: str, span: str, var_file: str) -> Tuple[str, str]:
    ymd = date.strftime('%Y%m%d')
    span_q = urllib.parse.quote(span, safe='')
    base = f'{REFORECAST_BASE}/{date.year}/{ymd}00/{member}/{span_q}/{var_file}_{ymd}00_{member}.grib2'
    return base, base + '.idx'


def fetch_member_period_means(
    date: dt.date,
    member: str,
) -> Optional[Tuple[Dict[str, np.ndarray], Dict[str, np.ndarray]]]:
    """Fetch 2m temp (°C) and precip (mm) period means/totals for one reforecast start & member."""
    temp_by_hr: Dict[int, np.ndarray] = {}
    precip_by_hr: Dict[int, np.ndarray] = {}

    for span, var_file, target_dict, is_temp in [
        ('Days:1-10', 'tmp_2m', temp_by_hr, True),
        ('Days:10-35', 'tmp_2m', temp_by_hr, True),
        ('Days:1-10', 'apcp_sfc', precip_by_hr, False),
        ('Days:10-35', 'apcp_sfc', precip_by_hr, False),
    ]:
        grib_url, idx_url = reforecast_urls(date, member, span, var_file)
        try:
            idx_text = ig.http_get_bytes(idx_url, timeout=30, retries=3).decode('utf-8', errors='replace')
        except Exception:
            return None
        entries = ig.parse_noaa_idx(idx_text)
        # Filter messages within days 7..35 (168..840h)
        picks: List[Tuple[int, dict]] = []
        for rec in entries:
            fcst = rec['fcst']
            if is_temp:
                # Sample every 24h (00Z) or 12h for temperature mean
                parts = fcst.split()
                if len(parts) >= 2 and parts[1] == 'hour' and parts[0].isdigit():
                    hr = int(parts[0])
                    if 168 <= hr <= 840 and hr % 12 == 0:
                        picks.append((hr, rec))
            else:
                if 'acc fcst' in fcst and '-' in fcst.split()[0]:
                    a, b = fcst.split()[0].split('-', 1)
                    if a.isdigit() and b.isdigit():
                        ha, hb = int(a), int(b)
                        if 168 <= ha and hb <= 840 and (hb - ha) == 6:
                            picks.append((hb, rec))
        for hr, rec in picks:
            try:
                raw = ig.http_get_bytes(grib_url, byte_range=(rec['start'], rec['end']), timeout=30, retries=3)
                arr, _ = ig.decode_grib_message(raw)
                g1 = lm.regrid_0p5_to_1p0(arr)
                if is_temp:
                    g1 = g1 - 273.15
                target_dict[hr] = g1
            except Exception:
                continue

    temp_periods: Dict[str, np.ndarray] = {}
    precip_periods: Dict[str, np.ndarray] = {}
    for pid, (h0, h1) in lm.SUBSEASONAL_PERIODS.items():
        t_vals = [v for h, v in temp_by_hr.items() if h0 < h <= h1]
        p_vals = [v for h, v in precip_by_hr.items() if h0 < h <= h1]
        if len(t_vals) < 6 or len(p_vals) < 12:
            return None
        temp_periods[pid] = np.mean(np.stack(t_vals, axis=0), axis=0).astype(np.float32)
        precip_periods[pid] = np.sum(np.stack(p_vals, axis=0), axis=0).astype(np.float32)
    return temp_periods, precip_periods


def build_week(week: int, out_dir: Path, years: Sequence[int], workers: int = 8) -> None:
    dates = wednesdays_for_week(week, years)
    jobs = [(d, m) for d in dates for m in REFORECAST_MEMBERS]
    samples_t: Dict[str, List[np.ndarray]] = {p: [] for p in lm.SUBSEASONAL_PERIODS}
    samples_p: Dict[str, List[np.ndarray]] = {p: [] for p in lm.SUBSEASONAL_PERIODS}

    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = {pool.submit(fetch_member_period_means, d, m): (d, m) for d, m in jobs}
        for fut in as_completed(futs):
            res = fut.result()
            if res is None:
                continue
            tp, pp = res
            for pid in lm.SUBSEASONAL_PERIODS:
                samples_t[pid].append(tp[pid])
                samples_p[pid].append(pp[pid])

    week_dir = out_dir / 'climate' / 'gefs' / f'w{week:02d}'
    week_dir.mkdir(parents=True, exist_ok=True)
    for var, bucket in [('temp', samples_t), ('precip', samples_p)]:
        scale = CLIM_SCALES[var]
        for pid, arrs in bucket.items():
            if not arrs:
                continue
            stack = np.stack(arrs, axis=0)
            mean = np.mean(stack, axis=0).astype(np.float32)
            t33, t67 = np.percentile(stack, [33.3333, 66.6667], axis=0).astype(np.float32)
            for stat, grid in [('mean', mean), ('t33', t33), ('t67', t67)]:
                (week_dir / f'{var}_{pid}_{stat}.i16.gz').write_bytes(
                    ig.encode_field_i16_gz([grid], scale=scale),
                )
    print(f'week {week:02d}: wrote {len(samples_t["w34"])} samples -> {week_dir}')


def parse_week_range(spec: str) -> List[int]:
    if '-' in spec:
        a, b = spec.split('-', 1)
        return list(range(int(a), int(b) + 1))
    return [int(x) for x in spec.split(',') if x.strip()]


def run_self_test() -> None:
    w1 = wednesdays_for_week(1, [2010, 2011])
    assert len(w1) >= 4 and all(d.weekday() == 2 for d in w1), w1
    assert parse_week_range('1-4') == [1, 2, 3, 4]
    u, idx = reforecast_urls(dt.date(2010, 1, 6), 'c00', 'Days:10-35', 'tmp_2m')
    assert 'Days%3A10-35/tmp_2m_2010010600_c00.grib2' in u and idx.endswith('.idx')
    print('build_gefs_climate self-test passed.')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out-dir', type=Path, default=Path('data'))
    ap.add_argument('--weeks', default='1-52')
    ap.add_argument('--years', default='2000-2019')
    ap.add_argument('--workers', type=int, default=8)
    ap.add_argument('--self-test', action='store_true')
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return

    y0, y1 = [int(x) for x in args.years.split('-', 1)]
    years = list(range(y0, y1 + 1))
    weeks = parse_week_range(args.weeks)
    for w in weeks:
        build_week(w, args.out_dir, years, workers=args.workers)

    manifest = {
        'model': 'gefs',
        'period': f'{y0}-{y1}',
        'grid': lm.LONGRANGE_GRID,
        'scales': CLIM_SCALES,
        'periods': list(lm.SUBSEASONAL_PERIODS.keys()),
        'builtAt': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
    }
    mpath = args.out_dir / 'climate' / 'gefs' / 'manifest.json'
    mpath.parent.mkdir(parents=True, exist_ok=True)
    mpath.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
