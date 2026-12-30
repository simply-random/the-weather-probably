"""Ingest NOAA CFSv2 lagged ensemble (Months 1–3, Seasons 1–7) + ENSO Niño 3.4 plume.

Reads daily CFSv2 monthly-mean `flxf` GRIB2 files from `s3://noaa-cfs-pds`
across the last 10 days (up to 40 lagged runs), computes:
  - Monthly (m1..m3) and 3-month rolling seasonal (s1..s7) tercile probabilities
    and ensemble-mean anomalies on the 1.0° (181x360) grid.
  - Niño 3.4 SST anomaly plume (5°S–5°N, 170°W–120°W) per lead month.

Writes:
  longrange/cfs/<run>/manifest.json
  longrange/cfs/<run>/<var>/<period>.i16.gz
  longrange/cfs/<run>/points/<row>_<col>.i16.gz
  longrange/cfs/latest.json
  signals/enso_plume.json

Usage:
    python3 pipeline/ingest_seasonal.py --out-dir ./out-seasonal
    python3 pipeline/ingest_seasonal.py --synthetic-out ./data
    python3 pipeline/ingest_seasonal.py --self-test
"""

from __future__ import annotations

import argparse
import datetime as dt
import io
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ingest_grib as ig  # noqa: E402
import ingest_longrange as ilr  # noqa: E402
import longrange_math as lm  # noqa: E402

CFS_S3 = 'https://noaa-cfs-pds.s3.amazonaws.com'
SEASONAL_PERIOD_ORDER = ['m1', 'm2', 'm3', 's1', 's2', 's3', 's4', 's5', 's6', 's7']
# Map each period ID to 1-based lead-month indices (1 = next calendar month)
PERIOD_LEADS: Dict[str, Tuple[int, ...]] = {
    'm1': (1,),
    'm2': (2,),
    'm3': (3,),
    's1': (1, 2, 3),
    's2': (2, 3, 4),
    's3': (3, 4, 5),
    's4': (4, 5, 6),
    's5': (5, 6, 7),
    's6': (6, 7, 8),
    's7': (7, 8, 9),
}
SEASONAL_SHRINK: Dict[str, float] = {
    'm1': 0.22, 'm2': 0.28, 'm3': 0.34,
    's1': 0.24, 's2': 0.28, 's3': 0.32, 's4': 0.36, 's5': 0.40, 's6': 0.44, 's7': 0.48,
}
MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']


def add_months(year: int, month: int, delta: int) -> Tuple[int, int]:
    total = (year * 12 + (month - 1)) + delta
    return total // 12, (total % 12) + 1


def period_dates(init_time: dt.datetime, leads: Sequence[int]) -> Tuple[str, str, str]:
    """Return (start_YYYY-MM, end_YYYY-MM, short_label) for a list of 1-based lead months."""
    y0, m0 = add_months(init_time.year, init_time.month, leads[0])
    y1, m1 = add_months(init_time.year, init_time.month, leads[-1])
    if len(leads) == 1:
        label = f'{MONTH_ABBR[m0 - 1]} {y0}'
    else:
        letters = ''.join(MONTH_ABBR[add_months(init_time.year, init_time.month, l)[1] - 1][0] for l in leads)
        label = f'{letters} {y1}'
    return f'{y0:04d}-{m0:02d}', f'{y1:04d}-{m1:02d}', label


def regrid_to_1deg(arr: np.ndarray) -> np.ndarray:
    """Nearest/bilinear downsample any global lat-lon grid (e.g. CFSv2 Gaussian 190x384) to 181x360."""
    if arr.shape == (181, 360):
        return arr.astype(np.float32, copy=False)
    ny, nx = arr.shape
    yi = np.linspace(0, ny - 1, 181)
    xi = np.linspace(0, nx - 1, 360, endpoint=False)
    y0 = np.floor(yi).astype(int)
    y1 = np.minimum(y0 + 1, ny - 1)
    wy = (yi - y0)[:, None]
    x0 = np.floor(xi).astype(int) % nx
    x1 = (x0 + 1) % nx
    wx = (xi - np.floor(xi))[None, :]
    a = arr[np.ix_(y0, x0)]
    b = arr[np.ix_(y0, x1)]
    c = arr[np.ix_(y1, x0)]
    d = arr[np.ix_(y1, x1)]
    return ((a * (1 - wx) + b * wx) * (1 - wy) + (c * (1 - wx) + d * wx) * wy).astype(np.float32)


def nino34_mean(sst_1deg: np.ndarray) -> float:
    """Compute area-mean SST in the Niño 3.4 box (5°S–5°N, 170°W–120°W -> lon 190..240°E)."""
    # Row 0 is 90°N, so 5°N is row 85 and 5°S is row 95 (inclusive)
    box = sst_1deg[85:96, 190:241]
    val = float(np.nanmean(box))
    return val


def cfs_flxf_url(ymd: str, cyc: str, target_ym: str) -> Tuple[str, str]:
    base = f'{CFS_S3}/cfs.{ymd}/{cyc}/monthly_grib_01/flxf.01.{ymd}{cyc}.{target_ym}.avrg.grib.grb2'
    return base, base + '.idx'


def fetch_cfs_run_month(ymd: str, cyc: str, target_ym: str) -> Optional[Tuple[np.ndarray, np.ndarray, float]]:
    """Fetch (temp_C, precip_mm_day, nino34_C) for one CFSv2 init and target YYYYMM."""
    grib_url, idx_url = cfs_flxf_url(ymd, cyc, target_ym)
    try:
        entries = ig.parse_noaa_idx(ig.http_get_bytes(idx_url, timeout=20, retries=3).decode('utf-8', errors='replace'))
    except Exception:
        return None

    picked: Dict[str, dict] = {}
    for rec in entries:
        if rec['var'] == 'TMP' and rec['level'] == '2 m above ground' and 'temp' not in picked:
            picked['temp'] = rec
        elif rec['var'] == 'PRATE' and rec['level'] == 'surface' and 'precip' not in picked:
            picked['precip'] = rec
        elif rec['var'] == 'TMP' and rec['level'] == 'surface' and 'sst' not in picked:
            picked['sst'] = rec
    if len(picked) < 3:
        return None

    decoded: Dict[str, np.ndarray] = {}
    for k, rec in picked.items():
        try:
            raw = ig.http_get_bytes(grib_url, byte_range=(rec['start'], rec['end']), timeout=20, retries=3)
            arr, _ = ig.decode_grib_message(raw)
            decoded[k] = regrid_to_1deg(arr)
        except Exception:
            return None

    temp_c = decoded['temp'] - 273.15
    prate_mm_day = decoded['precip'] * 86400.0
    sst_c = decoded['sst'] - 273.15
    return temp_c, prate_mm_day, nino34_mean(sst_c)


# Rough 1991-2020 monthly Niño 3.4 climatology (°C, Jan..Dec) used as fallback when NMME clim isn't loaded
NINO34_CLIM_C = [26.55, 26.73, 27.22, 27.78, 27.88, 27.64, 27.22, 26.86, 26.74, 26.73, 26.68, 26.60]
NMME_CLIM_BASE = 'https://ftp.cpc.ncep.noaa.gov/NMME/clim'


def fetch_nmme_cfsv2_clim(init_month: int) -> Optional[Dict[str, np.ndarray]]:
    """Fetch CPC NMME pre-computed 1992–2019 CFSv2 monthly climatologies (9, 181, 360).

    Returns {'temp': °C, 'precip': mm/day, 'sst': °C} or None on error.
    """
    from scipy.io import netcdf_file  # type: ignore[import-not-found]

    out: Dict[str, np.ndarray] = {}
    for key, var_name, is_k in [('temp', 'tmp2m', True), ('precip', 'prate', False), ('sst', 'tmpsfc', True)]:
        url = f'{NMME_CLIM_BASE}/CFSv2.{var_name}.{init_month:02d}.mon.clim.nc'
        try:
            raw = ig.http_get_bytes(url, timeout=30, retries=3)
            with netcdf_file(io.BytesIO(raw), 'r', mmap=False) as nc:
                arr = np.array(nc.variables['clim'].data, dtype=np.float32)
            arr[arr > 1e10] = np.nan
            if is_k:
                arr = arr - 273.15
            out[key] = arr
        except Exception as exc:
            print(f'::warning::NMME CFSv2 clim {var_name} m{init_month:02d} failed: {exc}')
            return None
    return out


def write_seasonal_run(
    out_dir: Path,
    model: str,
    run_id: str,
    init_time: dt.datetime,
    member_count: int,
    calibration: str,
    results: Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]],
    period_ids: Sequence[str] = SEASONAL_PERIOD_ORDER,
    label: Optional[str] = None,
) -> Dict[str, Any]:
    """Write seasonal map grids, 8x8 point blocks, manifest.json, and latest.json."""
    run_root = out_dir / 'longrange' / model / run_id
    run_root.mkdir(parents=True, exist_ok=True)

    for var in ilr.VAR_ORDER:
        vdir = run_root / var
        vdir.mkdir(parents=True, exist_ok=True)
        for pid in period_ids:
            pb, pa, _ = results[(var, pid)]
            s_prob = lm.signed_map_prob(pb, pa)
            (vdir / f'{pid}.i16.gz').write_bytes(
                ig.encode_field_i16_gz([s_prob], scale=lm.PROB_SCALE),
            )

    stacks: List[np.ndarray] = []
    for var in ilr.VAR_ORDER:
        anom_scale = lm.TEMP_ANOM_SCALE if var == 'temp' else lm.PRECIP_ANOM_SCALE
        pb_stack = np.stack([results[(var, pid)][0] for pid in period_ids], axis=0)
        pa_stack = np.stack([results[(var, pid)][1] for pid in period_ids], axis=0)
        an_stack = np.stack([ig.quantize(results[(var, pid)][2], anom_scale) for pid in period_ids], axis=0)
        stacks.extend([pb_stack, pa_stack, an_stack])

    b_rows, b_cols = ig.point_block_counts(lm.LONGRANGE_GRID, block=lm.POINT_BLOCK)
    pdir = run_root / 'points'
    pdir.mkdir(parents=True, exist_ok=True)
    for r in range(b_rows):
        for c in range(b_cols):
            (pdir / f'{r}_{c}.i16.gz').write_bytes(
                ig.encode_point_block(stacks, r, c, wraps=True, block=lm.POINT_BLOCK),
            )

    periods_meta = []
    for pid in period_ids:
        start_ym, end_ym, short = period_dates(init_time, PERIOD_LEADS[pid])
        periods_meta.append({'id': pid, 'start': start_ym, 'end': end_ym, 'label': short})

    manifest: Dict[str, Any] = {
        'format': ilr.FORMAT,
        'model': model,
        'label': label or f'{model.upper()} {member_count}m',
        'run': run_id,
        'initTime': init_time.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'members': member_count,
        'calibration': calibration,
        'grid': lm.LONGRANGE_GRID,
        'mapScale': lm.PROB_SCALE,
        'periods': periods_meta,
        'vars': ilr.VAR_ORDER,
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
        'format': ilr.FORMAT,
        'model': model,
        'label': manifest['label'],
        'run': run_id,
        'initTime': manifest['initTime'],
        'members': member_count,
        'calibration': calibration,
        'manifest': f'longrange/{model}/{run_id}/manifest.json',
    }
    (out_dir / 'longrange' / model / 'latest.json').write_text(json.dumps(latest, indent=2) + '\n', encoding='utf-8')
    return manifest


def write_enso_plume(
    out_dir: Path,
    init_time: dt.datetime,
    nino_by_lead: Dict[int, List[float]],
    source: str = 'CFSv2',
) -> Dict[str, Any]:
    """Write `signals/enso_plume.json` with p10/p25/p50/p75/p90 and mean Niño 3.4 anomalies."""
    points = []
    for lead in sorted(nino_by_lead):
        vals = np.array(nino_by_lead[lead], dtype=np.float32)
        vals = vals[np.isfinite(vals)]
        if len(vals) == 0:
            continue
        y, m = add_months(init_time.year, init_time.month, lead)
        p10, p25, p50, p75, p90 = [round(float(x), 2) for x in np.percentile(vals, [10, 25, 50, 75, 90])]
        points.append({
            'lead': lead,
            'ym': f'{y:04d}-{m:02d}',
            'label': f'{MONTH_ABBR[m - 1]} {str(y)[2:]}',
            'mean': round(float(np.mean(vals)), 2),
            'p10': p10, 'p25': p25, 'p50': p50, 'p75': p75, 'p90': p90,
            'n': int(len(vals)),
        })
    payload = {
        'source': source,
        'initTime': init_time.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'points': points,
    }
    spath = out_dir / 'signals' / 'enso_plume.json'
    spath.parent.mkdir(parents=True, exist_ok=True)
    spath.write_text(json.dumps(payload, indent=2) + '\n', encoding='utf-8')
    return payload


def write_synthetic_seasonal(out_dir: Path) -> Dict[str, Any]:
    """Generate a synthetic CFSv2 Months 1–3 & Seasons 1–7 run + ENSO plume for local preview."""
    lats = np.linspace(90.0, -90.0, 181, dtype=np.float32)[:, None]
    lons = np.linspace(0.0, 359.0, 360, dtype=np.float32)[None, :]
    results: Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]] = {}

    for idx, pid in enumerate(SEASONAL_PERIOD_ORDER):
        decay = max(0.35, 1.0 - 0.06 * idx)
        # El Niño-like tropical Pacific warmth + mid-latitude teleconnection pattern
        nino_tongue = np.exp(-((lats / 12.0) ** 2)) * np.exp(-(((lons - 220.0) / 45.0) ** 2))
        t_pat = 0.9 * nino_tongue + 0.55 * np.sin(np.deg2rad(lons * 2.0 - 30.0)) * np.sin(np.deg2rad(lats * 2.0))
        p_pat = 0.75 * nino_tongue - 0.45 * np.cos(np.deg2rad(lons * 2.0 + 40.0)) * np.cos(np.deg2rad(lats * 1.5))
        for var, pat, base_amp in [('temp', t_pat, 30.0), ('precip', p_pat, 24.0)]:
            amp = base_amp * decay
            pa = np.clip(33.3 + pat * amp, 8.0, 82.0)
            pb = np.clip(33.3 - pat * amp, 8.0, 82.0)
            pb_i = np.rint(pb).astype(np.int16)
            pa_i = np.rint(pa).astype(np.int16)
            over = (pb_i + pa_i) - 100
            pa_i = np.where(over > 0, pa_i - over, pa_i).astype(np.int16)
            anom = (pat * (2.4 if var == 'temp' else 28.0) * decay).astype(np.float32)
            results[(var, pid)] = (pb_i, pa_i, anom)

    now = dt.datetime.now(dt.timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    run_id = now.strftime('%Y%m%d00')
    manifest = write_seasonal_run(
        out_dir, 'cfs', run_id, now, member_count=40, calibration='synthetic',
        results=results, label='CFSv2 40m',
    )

    # Synthetic decaying El Niño plume across leads 1..9
    rng = np.random.default_rng(7)
    nino_by_lead: Dict[int, List[float]] = {}
    for lead in range(1, 10):
        center = 1.35 * (0.82 ** (lead - 1)) - 0.15
        spread = 0.22 + 0.08 * lead
        nino_by_lead[lead] = [float(x) for x in rng.normal(center, spread, size=40)]
    write_enso_plume(out_dir, now, nino_by_lead, source='CFSv2 (synthetic)')
    return manifest


def run_self_test() -> None:
    import tempfile

    assert add_months(2026, 12, 1) == (2027, 1)
    assert add_months(2026, 12, 9) == (2027, 9)
    assert period_dates(dt.datetime(2026, 12, 29, tzinfo=dt.timezone.utc), (1, 2, 3)) == ('2027-01', '2027-03', 'JFM 2027')
    g = np.zeros((190, 384), dtype=np.float32)
    assert regrid_to_1deg(g).shape == (181, 360)

    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        m = write_synthetic_seasonal(root)
        assert len(m['periods']) == 10
        assert (root / 'longrange' / 'cfs' / m['run'] / 'temp' / 's1.i16.gz').is_file()
        assert (root / 'longrange' / 'cfs' / 'latest.json').is_file()
        plume = json.loads((root / 'signals' / 'enso_plume.json').read_text())
        assert len(plume['points']) == 9
    print('ingest_seasonal self-test passed.')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out-dir', type=Path, default=Path('data'))
    ap.add_argument('--lag-days', type=int, default=10)
    ap.add_argument('--workers', type=int, default=12)
    ap.add_argument('--synthetic-out', type=Path, default=None)
    ap.add_argument('--self-test', action='store_true')
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return

    if args.synthetic_out:
        m = write_synthetic_seasonal(args.synthetic_out)
        print(f'Wrote synthetic CFSv2 run {m["run"]} + ENSO plume to {args.synthetic_out}')
        return

    now = dt.datetime.now(dt.timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    # Build (ymd, cyc) pairs for the last `lag_days` days (start yesterday so 00/06/12/18Z are complete)
    runs: List[Tuple[str, str]] = []
    for d_off in range(1, args.lag_days + 1):
        ymd = (now - dt.timedelta(days=d_off)).strftime('%Y%m%d')
        for cyc in ('00', '06', '12', '18'):
            runs.append((ymd, cyc))

    nmme_clim = fetch_nmme_cfsv2_clim(now.month)
    lead_targets = {lead: f'{add_months(now.year, now.month, lead)[0]:04d}{add_months(now.year, now.month, lead)[1]:02d}' for lead in range(1, 10)}
    by_lead_t: Dict[int, List[np.ndarray]] = {l: [] for l in range(1, 10)}
    by_lead_p: Dict[int, List[np.ndarray]] = {l: [] for l in range(1, 10)}
    nino_by_lead: Dict[int, List[float]] = {l: [] for l in range(1, 10)}

    jobs = [(ymd, cyc, lead, ym) for (ymd, cyc) in runs for lead, ym in lead_targets.items()]
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(fetch_cfs_run_month, ymd, cyc, ym): lead for (ymd, cyc, lead, ym) in jobs}
        for fut in as_completed(futs):
            lead = futs[fut]
            res = fut.result()
            if res is None:
                continue
            tc, pm, n34 = res
            by_lead_t[lead].append(tc)
            by_lead_p[lead].append(pm)
            if nmme_clim is not None and lead - 1 < nmme_clim['sst'].shape[0]:
                clim_n34 = nino34_mean(nmme_clim['sst'][lead - 1])
            else:
                _, target_m = add_months(now.year, now.month, lead)
                clim_n34 = NINO34_CLIM_C[target_m - 1]
            nino_by_lead[lead].append(n34 - clim_n34)

    min_members = min(len(v) for v in by_lead_t.values())
    if min_members < 8:
        raise RuntimeError(f'Too few CFSv2 members decoded (min lead has {min_members})')

    # Assemble monthly & 3-month rolling seasonal member stacks
    stacked: Dict[Tuple[str, str], np.ndarray] = {}
    for pid in SEASONAL_PERIOD_ORDER:
        leads = PERIOD_LEADS[pid]
        n_m = min(len(by_lead_t[l]) for l in leads)
        t_stack = np.mean(np.stack([np.stack(by_lead_t[l][:n_m], axis=0) for l in leads], axis=0), axis=0)
        p_stack = np.mean(np.stack([np.stack(by_lead_p[l][:n_m], axis=0) for l in leads], axis=0), axis=0)
        stacked[('temp', pid)] = t_stack.astype(np.float32)
        stacked[('precip', pid)] = p_stack.astype(np.float32)

    if nmme_clim is not None:
        climate: Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
        for var in ilr.VAR_ORDER:
            for pid in SEASONAL_PERIOD_ORDER:
                leads = PERIOD_LEADS[pid]
                c_mean = np.mean(np.stack([nmme_clim[var][l - 1] for l in leads], axis=0), axis=0).astype(np.float32)
                ens_std = np.maximum(np.nanstd(stacked[(var, pid)], axis=0).astype(np.float32), 0.5 if var == 'temp' else 0.6)
                climate[(var, pid)] = (c_mean, c_mean - 0.4307 * ens_std, c_mean + 0.4307 * ens_std)
        calibration = 'nmme-1992-2019'
    else:
        climate = ilr.fallback_climate_from_members(stacked)
        calibration = 'cfs-lagged'

    results: Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
    for var in ilr.VAR_ORDER:
        for pid in SEASONAL_PERIOD_ORDER:
            clim_mean, t33, t67 = climate[(var, pid)]
            pb, pa = lm.tercile_probs(stacked[(var, pid)], t33, t67, shrink=SEASONAL_SHRINK[pid])
            anom = lm.compute_anomaly(var, stacked[(var, pid)], clim_mean)
            results[(var, pid)] = (pb, pa, anom)

    run_id = now.strftime('%Y%m%d00')
    write_seasonal_run(
        args.out_dir, 'cfs', run_id, now, member_count=min_members, calibration=calibration,
        results=results, label=f'CFSv2 {min_members}m',
    )
    write_enso_plume(args.out_dir, now, nino_by_lead, source=f'CFSv2 ({min_members}m)')
    print(f'Published CFSv2 {run_id} ({min_members}m) + ENSO plume -> {args.out_dir}')


if __name__ == '__main__':
    main()
