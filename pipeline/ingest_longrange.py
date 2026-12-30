"""Ingest GEFS v12 35-day 00Z lagged ensemble into static quantized `.i16.gz` grids.

Writes:
  longrange/gefs/<run>/manifest.json
  longrange/gefs/<run>/<var>/<period>.i16.gz      # signed tercile prob [-100, 100], scale 0.1
  longrange/gefs/<run>/points/<row>_<col>.i16.gz  # 8x8 blocks: (p_below, p_above, anom) x periods x vars
  longrange/gefs/latest.json

Usage:
    python3 pipeline/ingest_longrange.py --out-dir ./out-s2s
    python3 pipeline/ingest_longrange.py --synthetic-out ./data
    python3 pipeline/ingest_longrange.py --self-test
"""

from __future__ import annotations

import argparse
import datetime as dt
import gzip
import json
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_gefs_climate as bgc  # noqa: E402
import ingest_grib as ig  # noqa: E402
import longrange_math as lm  # noqa: E402

FORMAT = 1
GEFS_S3 = 'https://noaa-gefs-pds.s3.amazonaws.com'
GEFS_MEMBERS = ['gec00'] + [f'gep{i:02d}' for i in range(1, 31)]
PERIOD_ORDER = ['w2', 'w3', 'w4', 'w34', 'w5']
VAR_ORDER = ['temp', 'precip']


def gefs_0p5_url(ymd: str, member: str, step: int) -> Tuple[str, str]:
    base = f'{GEFS_S3}/gefs.{ymd}/00/atmos/pgrb2ap5/{member}.t00z.pgrb2a.0p50.f{step:03d}'
    return base, base + '.idx'


def find_latest_gefs_run(now: Optional[dt.datetime] = None, max_days_back: int = 4) -> str:
    """Return YYYYMMDD00 of the newest complete 00Z 35-day GEFS run (f840 published for gep30)."""
    now = now or dt.datetime.now(dt.timezone.utc)
    for offset in range(max_days_back + 1):
        d = (now - dt.timedelta(days=offset)).strftime('%Y%m%d')
        _, idx_url = gefs_0p5_url(d, 'gep30', 840)
        try:
            req = urllib.request.Request(idx_url, method='HEAD', headers={'User-Agent': 'season-ingest/1.0'})
            with urllib.request.urlopen(req, timeout=15) as resp:
                if 200 <= resp.status < 300:
                    return f'{d}00'
        except Exception:
            continue
    raise RuntimeError('No complete GEFS 35-day 00Z run found in the last 4 days')


def decode_i16_gz(raw: bytes, nx: int, ny: int, scale: float) -> np.ndarray:
    """Decode a single-component `.i16.gz` grid written by `ig.encode_field_i16_gz`."""
    buf = gzip.decompress(raw)
    flags = np.frombuffer(buf, dtype=np.uint8, count=ny)
    vals = np.frombuffer(buf, dtype='<i2', offset=ny, count=nx * ny).reshape(ny, nx).copy()
    out = np.empty((ny, nx), dtype=np.float32)
    for r in range(ny):
        row = vals[r]
        if flags[r] == 0:
            acc = np.cumsum(row.astype(np.int32))
            out[r] = acc * scale
        else:
            miss = row == ig.MISSING
            f = row.astype(np.float32) * scale
            f[miss] = np.nan
            out[r] = f
    return out


def load_gefs_climate(
    week: int,
    climate_dir: Optional[Path],
    climate_url: Optional[str],
) -> Optional[Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]]]:
    """Load (mean, t33, t67) for all (var, period) for ISO week `week`, or None if unavailable."""
    out: Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
    for var in VAR_ORDER:
        scale = bgc.CLIM_SCALES[var]
        for pid in PERIOD_ORDER:
            parts: List[np.ndarray] = []
            for stat in ('mean', 't33', 't67'):
                rel = f'climate/gefs/w{week:02d}/{var}_{pid}_{stat}.i16.gz'
                raw: Optional[bytes] = None
                if climate_dir and (climate_dir / rel).is_file():
                    raw = (climate_dir / rel).read_bytes()
                elif climate_url:
                    try:
                        raw = ig.http_get_bytes(f'{climate_url.rstrip("/")}/{rel}', timeout=20, retries=3)
                    except Exception:
                        raw = None
                if raw is None:
                    return None
                parts.append(decode_i16_gz(raw, 360, 181, scale))
            out[(var, pid)] = (parts[0], parts[1], parts[2])
    return out


def fallback_climate_from_members(
    members: Dict[Tuple[str, str], np.ndarray],
) -> Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]]:
    """Fallback when the one-off reforecast climate hasn't been built yet:
    uses zonal-mean reference + ensemble spread so output grids are valid and clearly tagged.
    """
    out: Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
    for (var, pid), stack in members.items():
        # Zonal median as a smooth baseline, std across members for tercile offsets (±0.43σ)
        ens_mean = np.nanmean(stack, axis=0).astype(np.float32)
        ens_std = np.maximum(np.nanstd(stack, axis=0).astype(np.float32), 0.8 if var == 'temp' else 2.0)
        zonal = np.nanmean(ens_mean, axis=1, keepdims=True)
        clim_mean = 0.5 * ens_mean + 0.5 * zonal
        t33 = clim_mean - 0.4307 * ens_std
        t67 = clim_mean + 0.4307 * ens_std
        out[(var, pid)] = (clim_mean, t33, t67)
    return out


def fetch_gefs_member(
    ymd: str,
    member: str,
    temp_steps: Sequence[int],
    precip_steps: Sequence[int],
) -> Optional[Tuple[Dict[str, np.ndarray], Dict[str, np.ndarray]]]:
    """Fetch one 00Z GEFS member's 2m temp (°C) and 6h precip (mm) for all periods."""
    t_hr: Dict[int, np.ndarray] = {}
    p_hr: Dict[int, np.ndarray] = {}
    all_steps = sorted(set(temp_steps) | set(precip_steps))
    for step in all_steps:
        grib_url, idx_url = gefs_0p5_url(ymd, member, step)
        try:
            entries = ig.parse_noaa_idx(ig.http_get_bytes(idx_url, timeout=20, retries=3).decode('utf-8', errors='replace'))
        except Exception:
            continue
        for rec in entries:
            if step in temp_steps and rec['var'] == 'TMP' and rec['level'] == '2 m above ground':
                try:
                    raw = ig.http_get_bytes(grib_url, byte_range=(rec['start'], rec['end']), timeout=20, retries=3)
                    arr, _ = ig.decode_grib_message(raw)
                    t_hr[step] = lm.regrid_0p5_to_1p0(arr) - 273.15
                except Exception:
                    pass
            elif step in precip_steps and rec['var'] == 'APCP' and rec['level'] == 'surface':
                try:
                    raw = ig.http_get_bytes(grib_url, byte_range=(rec['start'], rec['end']), timeout=20, retries=3)
                    arr, _ = ig.decode_grib_message(raw)
                    p_hr[step] = lm.regrid_0p5_to_1p0(arr)
                except Exception:
                    pass

    tp: Dict[str, np.ndarray] = {}
    pp: Dict[str, np.ndarray] = {}
    for pid, (h0, h1) in lm.SUBSEASONAL_PERIODS.items():
        tv = [v for h, v in t_hr.items() if h0 < h <= h1]
        pv = [v for h, v in p_hr.items() if h0 < h <= h1]
        if len(tv) < 4 or len(pv) < 8:
            return None
        tp[pid] = np.mean(np.stack(tv, axis=0), axis=0).astype(np.float32)
        pp[pid] = np.sum(np.stack(pv, axis=0), axis=0).astype(np.float32)
    return tp, pp


def write_longrange_run(
    out_dir: Path,
    model: str,
    run_id: str,
    init_time: dt.datetime,
    member_count: int,
    calibration: str,
    results: Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]],
) -> Dict[str, Any]:
    """Write map grids, 8x8 point blocks, manifest.json, and latest.json.

    `results[(var, period)] = (p_below_int16, p_above_int16, anom_float32)`.
    """
    run_root = out_dir / 'longrange' / model / run_id
    run_root.mkdir(parents=True, exist_ok=True)

    # 1. Write map grids (signed probability in [-100, 100], scale 0.1)
    for var in VAR_ORDER:
        vdir = run_root / var
        vdir.mkdir(parents=True, exist_ok=True)
        for pid in PERIOD_ORDER:
            pb, pa, _ = results[(var, pid)]
            s_prob = lm.signed_map_prob(pb, pa)
            (vdir / f'{pid}.i16.gz').write_bytes(
                ig.encode_field_i16_gz([s_prob], scale=lm.PROB_SCALE),
            )

    # 2. Write 8x8 point blocks: 6 channels (temp_below, temp_above, temp_anom, precip_below, precip_above, precip_anom)
    stacks: List[np.ndarray] = []
    for var in VAR_ORDER:
        anom_scale = lm.TEMP_ANOM_SCALE if var == 'temp' else lm.PRECIP_ANOM_SCALE
        pb_stack = np.stack([results[(var, pid)][0] for pid in PERIOD_ORDER], axis=0)
        pa_stack = np.stack([results[(var, pid)][1] for pid in PERIOD_ORDER], axis=0)
        an_stack = np.stack([ig.quantize(results[(var, pid)][2], anom_scale) for pid in PERIOD_ORDER], axis=0)
        stacks.extend([pb_stack, pa_stack, an_stack])

    b_rows, b_cols = ig.point_block_counts(lm.LONGRANGE_GRID, block=lm.POINT_BLOCK)
    pdir = run_root / 'points'
    pdir.mkdir(parents=True, exist_ok=True)
    for r in range(b_rows):
        for c in range(b_cols):
            (pdir / f'{r}_{c}.i16.gz').write_bytes(
                ig.encode_point_block(stacks, r, c, wraps=True, block=lm.POINT_BLOCK),
            )

    # 3. Period date metadata
    periods_meta = []
    for pid in PERIOD_ORDER:
        h0, h1 = lm.SUBSEASONAL_PERIODS[pid]
        start_d = (init_time + dt.timedelta(hours=h0)).strftime('%Y-%m-%d')
        end_d = (init_time + dt.timedelta(hours=h1)).strftime('%Y-%m-%d')
        periods_meta.append({'id': pid, 'start': start_d, 'end': end_d})

    manifest: Dict[str, Any] = {
        'format': FORMAT,
        'model': model,
        'run': run_id,
        'initTime': init_time.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'members': member_count,
        'calibration': calibration,
        'grid': lm.LONGRANGE_GRID,
        'mapScale': lm.PROB_SCALE,
        'periods': periods_meta,
        'vars': VAR_ORDER,
        'points': {
            'block': lm.POINT_BLOCK,
            'rows': b_rows,
            'cols': b_cols,
            'channels': [
                {'var': 'temp', 'kind': 'pBelow', 'scale': 1},
                {'var': 'temp', 'kind': 'pAbove', 'scale': 1},
                {'var': 'temp', 'kind': 'anom', 'scale': lm.TEMP_ANOM_SCALE},
                {'var': 'precip', 'kind': 'pBelow', 'scale': 1},
                {'var': 'precip', 'kind': 'pAbove', 'scale': 1},
                {'var': 'precip', 'kind': 'anom', 'scale': lm.PRECIP_ANOM_SCALE},
            ],
        },
    }
    (run_root / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    latest = {
        'format': FORMAT,
        'model': model,
        'run': run_id,
        'initTime': manifest['initTime'],
        'members': member_count,
        'calibration': calibration,
        'manifest': f'longrange/{model}/{run_id}/manifest.json',
    }
    (out_dir / 'longrange' / model / 'latest.json').write_text(json.dumps(latest, indent=2) + '\n', encoding='utf-8')
    return manifest


def write_synthetic_run(out_dir: Path) -> Dict[str, Any]:
    """Generate a realistic synthetic GEFS Weeks 2–5 dataset for local dev & smoke tests."""
    lats = np.linspace(90.0, -90.0, 181, dtype=np.float32)[:, None]
    lons = np.linspace(0.0, 359.0, 360, dtype=np.float32)[None, :]
    results: Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
    for idx, pid in enumerate(PERIOD_ORDER):
        phase = idx * 0.45
        # Smooth planetary Rossby wave pattern
        t_wave = (
            np.sin(np.deg2rad(lons * 2.0 + phase * 40.0)) * np.cos(np.deg2rad(lats * 2.0))
            + 0.4 * np.cos(np.deg2rad(lons - 120.0)) * np.sin(np.deg2rad(lats))
        )
        p_wave = np.cos(np.deg2rad(lons * 3.0 - phase * 30.0)) * np.cos(np.deg2rad(lats * 1.5))
        amp_t = 34.0 * (1.0 - 0.1 * idx)
        amp_p = 28.0 * (1.0 - 0.1 * idx)
        for var, wave, amp in [('temp', t_wave, amp_t), ('precip', p_wave, amp_p)]:
            pa = np.clip(33.3 + wave * amp, 5.0, 88.0)
            pb = np.clip(33.3 - wave * amp, 5.0, 88.0)
            pb_i = np.rint(pb).astype(np.int16)
            pa_i = np.rint(pa).astype(np.int16)
            over = (pb_i + pa_i) - 100
            pa_i = np.where(over > 0, pa_i - over, pa_i).astype(np.int16)
            anom = (wave * (3.2 if var == 'temp' else 38.0)).astype(np.float32)
            results[(var, pid)] = (pb_i, pa_i, anom)

    now = dt.datetime.now(dt.timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    run_id = now.strftime('%Y%m%d00')
    return write_longrange_run(out_dir, 'gefs', run_id, now, member_count=124, calibration='synthetic', results=results)


def run_self_test() -> None:
    import tempfile

    # 1. Tercile math sanity
    rng = np.random.default_rng(42)
    members = rng.normal(loc=2.0, scale=1.0, size=(100, 181, 360)).astype(np.float32)
    t33 = np.full((181, 360), -0.43, dtype=np.float32)
    t67 = np.full((181, 360), 0.43, dtype=np.float32)
    pb, pa = lm.tercile_probs(members, t33, t67, shrink=0.2)
    assert np.all(pa > 70) and np.all(pb < 20) and np.all(pb + pa <= 100)
    sp = lm.signed_map_prob(pb, pa)
    assert np.all(sp > 70)

    # 2. End-to-end synthetic write + binary decode round-trip
    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        manifest = write_synthetic_run(root)
        run = manifest['run']
        raw_grid = (root / 'longrange' / 'gefs' / run / 'temp' / 'w34.i16.gz').read_bytes()
        decoded = decode_i16_gz(raw_grid, 360, 181, lm.PROB_SCALE)
        assert decoded.shape == (181, 360)
        assert np.nanmax(decoded) >= 40.0 and np.nanmin(decoded) <= -40.0
        assert (root / 'longrange' / 'gefs' / run / 'points' / '0_0.i16.gz').is_file()
        assert (root / 'longrange' / 'gefs' / 'latest.json').is_file()
    print('ingest_longrange self-test passed.')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out-dir', type=Path, default=Path('data'))
    ap.add_argument('--lag-days', type=int, default=4)
    ap.add_argument('--max-members', type=int, default=31)
    ap.add_argument('--climate-dir', type=Path, default=None)
    ap.add_argument('--climate-url', default=os.environ.get('CLIMATE_BASE_URL', 'https://theseasonprobably-climate.pages.dev'))
    ap.add_argument('--workers', type=int, default=12)
    ap.add_argument('--synthetic-out', type=Path, default=None)
    ap.add_argument('--self-test', action='store_true')
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return

    if args.synthetic_out:
        m = write_synthetic_run(args.synthetic_out)
        print(f'Wrote synthetic GEFS run {m["run"]} to {args.synthetic_out}')
        return

    latest_run = find_latest_gefs_run()
    init_time = dt.datetime.strptime(latest_run, '%Y%m%d%H').replace(tzinfo=dt.timezone.utc)
    iso_week = min(init_time.isocalendar()[1], 52)
    temp_steps = list(range(180, 841, 12))
    precip_steps = list(range(174, 841, 6))

    jobs: List[Tuple[str, str]] = []
    for lag in range(args.lag_days):
        ymd = (init_time - dt.timedelta(days=lag)).strftime('%Y%m%d')
        for m in GEFS_MEMBERS[: args.max_members]:
            jobs.append((ymd, m))

    collected: Dict[Tuple[str, str], List[np.ndarray]] = {
        (v, p): [] for v in VAR_ORDER for p in PERIOD_ORDER
    }
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(fetch_gefs_member, ymd, m, temp_steps, precip_steps): (ymd, m) for ymd, m in jobs}
        for fut in as_completed(futs):
            res = fut.result()
            if res is None:
                continue
            tp, pp = res
            for pid in PERIOD_ORDER:
                collected[('temp', pid)].append(tp[pid])
                collected[('precip', pid)].append(pp[pid])

    member_count = len(collected[('temp', 'w34')])
    if member_count < 10:
        raise RuntimeError(f'Too few GEFS members decoded ({member_count})')

    stacked = {k: np.stack(v, axis=0) for k, v in collected.items()}
    climate = load_gefs_climate(iso_week, args.climate_dir, args.climate_url)
    calibration = 'reforecast'
    if climate is None:
        print('::warning::GEFS reforecast climate not found; using fallback baseline')
        climate = fallback_climate_from_members(stacked)
        calibration = 'era5-fallback'

    results: Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
    for var in VAR_ORDER:
        for pid in PERIOD_ORDER:
            clim_mean, t33, t67 = climate[(var, pid)]
            pb, pa = lm.tercile_probs(stacked[(var, pid)], t33, t67, shrink=lm.DEFAULT_SHRINK[pid])
            anom = lm.compute_anomaly(var, stacked[(var, pid)], clim_mean)
            results[(var, pid)] = (pb, pa, anom)

    manifest = write_longrange_run(args.out_dir, 'gefs', latest_run, init_time, member_count, calibration, results)
    print(f'Published GEFS {latest_run} ({member_count} members, calibration={calibration}) -> {args.out_dir}')


if __name__ == '__main__':
    main()
