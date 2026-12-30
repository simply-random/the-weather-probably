"""Ingest Copernicus ERA5 monthly reanalysis (past 30 years) for Past X Years comparison.

Computes monthly anomalies relative to the 1991-2020 WMO normal from ERA5 monthly means
(`reanalysis-era5-single-levels-monthly-means`) and writes compact `.i16.gz` map grids,
8x8 point blocks, and `manifest.json` (including NOAA CPC monthly ONI ENSO values).

Writes:
  history/era5/manifest.json
  history/era5/temp/<YYYY>-<MM>.i16.gz      # °C anomaly vs 1991-2020, scale 0.05
  history/era5/precip/<YYYY>-<MM>.i16.gz    # % of 1991-2020 normal, scale 1.0
  history/era5/points/<row>_<col>.i16.gz    # 8x8 blocks: [temp, precip] x months

Usage:
    CDS_API_KEY=... python3 pipeline/ingest_history.py --out-dir ./out-history
    python3 pipeline/ingest_history.py --synthetic-out ./data
    python3 pipeline/ingest_history.py --self-test
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ingest_grib as ig  # noqa: E402
import ingest_longrange as ilr  # noqa: E402
import ingest_seasonal as isea  # noqa: E402
import longrange_math as lm  # noqa: E402

FORMAT = 1
CDS_URL = 'https://cds.climate.copernicus.eu/api'
ONI_URL = 'https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt'

TEMP_SCALE = 0.05
PRECIP_SCALE = 1.0
BASELINE_START = 1991
BASELINE_END = 2020
DEFAULT_YEARS = 30

# Map NOAA CPC 3-month ONI season codes to their center calendar month (1..12)
ONI_SEASON_MONTH = {
    'DJF': 1, 'JFM': 2, 'FMA': 3, 'MAM': 4, 'AMJ': 5, 'MJJ': 6,
    'JJA': 7, 'JAS': 8, 'ASO': 9, 'SON': 10, 'OND': 11, 'NDJ': 12,
}


def parse_oni_ascii(text: str) -> Dict[str, float]:
    """Parse NOAA CPC `oni.ascii.txt` into {'YYYY-MM': anom}."""
    out: Dict[str, float] = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) < 4:
            continue
        seas, yr_s, _total, anom_s = parts[0], parts[1], parts[2], parts[3]
        month = ONI_SEASON_MONTH.get(seas)
        if not month or not yr_s.isdigit():
            continue
        try:
            anom = round(float(anom_s), 2)
        except ValueError:
            continue
        out[f'{int(yr_s):04d}-{month:02d}'] = anom
    return out


def fetch_oni_series() -> Dict[str, float]:
    try:
        raw = ig.http_get_bytes(ONI_URL, timeout=20, retries=3).decode('utf-8', errors='replace')
        return parse_oni_ascii(raw)
    except Exception as exc:
        print(f'::warning::Could not fetch CPC ONI history: {exc}')
        return {}


def compute_monthly_anomalies(
    monthly_grids: Dict[Tuple[str, int, int], np.ndarray],
    months_out: List[Tuple[int, int]],
    baseline_start: int = BASELINE_START,
    baseline_end: int = BASELINE_END,
) -> Tuple[List[np.ndarray], List[np.ndarray]]:
    """Compute (temp_anom_C, precip_anom_pct) lists aligned with `months_out`.

    `monthly_grids[('temp'|'precip', year, month)]`:
      - temp in °C
      - precip in mm/month (or mm/day; ratio is scale-invariant as long as floor matches)
    """
    clim: Dict[Tuple[str, int], np.ndarray] = {}
    for var in ('temp', 'precip'):
        for m in range(1, 13):
            stack = [
                monthly_grids[(var, y, m)]
                for y in range(baseline_start, baseline_end + 1)
                if (var, y, m) in monthly_grids
            ]
            if not stack:
                # Fallback to all available years for that month if baseline is incomplete
                stack = [arr for (v, _y, mm), arr in monthly_grids.items() if v == var and mm == m]
            if stack:
                clim[(var, m)] = np.nanmean(np.stack(stack, axis=0), axis=0).astype(np.float32)

    temp_out: List[np.ndarray] = []
    precip_out: List[np.ndarray] = []
    for y, m in months_out:
        t_raw = monthly_grids[('temp', y, m)]
        p_raw = monthly_grids[('precip', y, m)]
        t_clim = clim[('temp', m)]
        p_clim = clim[('precip', m)]

        t_anom = np.clip(t_raw - t_clim, -25.0, 25.0).astype(np.float32)
        denom = np.maximum(p_clim, 10.0)
        p_anom = np.clip(((p_raw - p_clim) / denom) * 100.0, -100.0, 400.0).astype(np.float32)
        temp_out.append(t_anom)
        precip_out.append(p_anom)

    return temp_out, precip_out


def write_history_archive(
    out_dir: Path,
    months: List[Tuple[int, int]],
    temp_anoms: List[np.ndarray],
    precip_anoms: List[np.ndarray],
    oni: Dict[str, float],
    source: str = 'ERA5',
) -> Dict[str, Any]:
    """Write map grids, 8x8 point blocks, and manifest.json under `out_dir/history/era5/`."""
    root = out_dir / 'history' / 'era5'
    tdir = root / 'temp'
    pdir = root / 'precip'
    ptdir = root / 'points'
    for d in (tdir, pdir, ptdir):
        d.mkdir(parents=True, exist_ok=True)

    month_keys = [f'{y:04d}-{m:02d}' for y, m in months]
    for ym, t_arr, p_arr in zip(month_keys, temp_anoms, precip_anoms):
        (tdir / f'{ym}.i16.gz').write_bytes(ig.encode_field_i16_gz([t_arr], scale=TEMP_SCALE))
        (pdir / f'{ym}.i16.gz').write_bytes(ig.encode_field_i16_gz([p_arr], scale=PRECIP_SCALE))

    t_stack = np.stack([ig.quantize(a, TEMP_SCALE) for a in temp_anoms], axis=0)
    p_stack = np.stack([ig.quantize(a, PRECIP_SCALE) for a in precip_anoms], axis=0)

    b_rows, b_cols = ig.point_block_counts(lm.LONGRANGE_GRID, block=lm.POINT_BLOCK)
    for r in range(b_rows):
        for c in range(b_cols):
            (ptdir / f'{r}_{c}.i16.gz').write_bytes(
                ig.encode_point_block([t_stack, p_stack], r, c, wraps=True, block=lm.POINT_BLOCK),
            )

    filtered_oni = {ym: oni[ym] for ym in month_keys if ym in oni}
    manifest: Dict[str, Any] = {
        'format': FORMAT,
        'source': source,
        'baseline': f'{BASELINE_START}-{BASELINE_END}',
        'updated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'grid': lm.LONGRANGE_GRID,
        'startYear': months[0][0],
        'endYear': months[-1][0],
        'months': month_keys,
        'vars': ['temp', 'precip'],
        'scales': {'temp': TEMP_SCALE, 'precip': PRECIP_SCALE},
        'points': {'block': lm.POINT_BLOCK, 'rows': b_rows, 'cols': b_cols},
        'oni': filtered_oni,
    }
    (root / 'manifest.json').write_text(json.dumps(manifest, separators=(',', ':')) + '\n', encoding='utf-8')
    return manifest


def write_synthetic_history(out_dir: Path, years: int = 30) -> Dict[str, Any]:
    """Generate a realistic synthetic 30-year monthly archive for local dev & smoke tests."""
    now = dt.datetime.now(dt.timezone.utc)
    end_year = now.year
    start_year = end_year - years + 1
    lats = np.linspace(90.0, -90.0, 181, dtype=np.float32)[:, None]
    lons = np.linspace(0.0, 359.0, 360, dtype=np.float32)[None, :]

    months: List[Tuple[int, int]] = []
    temp_anoms: List[np.ndarray] = []
    precip_anoms: List[np.ndarray] = []
    oni: Dict[str, float] = {}

    for y in range(start_year, end_year + 1):
        max_m = now.month - 1 if y == end_year else 12
        for m in range(1, max_m + 1):
            months.append((y, m))
            # Warming trend + multi-year ENSO-like oscillation + spatial wave
            t_idx = (y - start_year) + (m - 1) / 12.0
            enso = float(np.sin(t_idx * 1.45) * 1.3 + np.cos(t_idx * 0.6) * 0.4)
            oni[f'{y:04d}-{m:02d}'] = round(enso, 2)
            trend = (y - 2005) * 0.032 * (1.0 + 0.6 * np.abs(lats) / 90.0)
            wave = (
                np.sin(np.deg2rad(lons * 2.0 + y * 47.0 + m * 25.0))
                * np.cos(np.deg2rad(lats * 1.8))
                * 1.4
                + enso * 0.65 * np.cos(np.deg2rad(lats * 2.5))
            )
            t_arr = np.clip(trend + wave, -8.0, 8.0).astype(np.float32)
            p_arr = np.clip(
                np.cos(np.deg2rad(lons * 3.0 - y * 31.0 + m * 19.0)) * 38.0 + enso * 18.0 * np.sin(np.deg2rad(lats * 2.0)),
                -85.0,
                160.0,
            ).astype(np.float32)
            temp_anoms.append(t_arr)
            precip_anoms.append(p_arr)

    return write_history_archive(out_dir, months, temp_anoms, precip_anoms, oni, source='ERA5-synthetic')


def fetch_era5_monthly(api_key: str, start_year: int, end_year: int) -> Dict[Tuple[str, int, int], np.ndarray]:
    """Download ERA5 monthly 2m temp (°C) and total precip (mm/month) from CDS in decade chunks."""
    try:
        import cdsapi  # type: ignore[import-not-found]
        import eccodes  # type: ignore[import-not-found]
    except ImportError as exc:
        raise SystemExit('cdsapi and eccodes are required for ERA5 ingest') from exc

    client = cdsapi.Client(url=CDS_URL, key=api_key, quiet=True)
    fetch_start = min(start_year, BASELINE_START)
    grids: Dict[Tuple[str, int, int], np.ndarray] = {}

    var_specs = [
        ('temp', '2m_temperature'),
        ('precip', 'total_precipitation'),
    ]

    with tempfile.TemporaryDirectory() as td:
        for chunk_start in range(fetch_start, end_year + 1, 10):
            chunk_end = min(chunk_start + 9, end_year)
            year_list = [f'{y:04d}' for y in range(chunk_start, chunk_end + 1)]
            for var, cds_var in var_specs:
                target = Path(td) / f'era5_{var}_{chunk_start}_{chunk_end}.grib'
                try:
                    client.retrieve(
                        'reanalysis-era5-single-levels-monthly-means',
                        {
                            'product_type': ['monthly_averaged_reanalysis'],
                            'variable': [cds_var],
                            'year': year_list,
                            'month': [f'{m:02d}' for m in range(1, 13)],
                            'time': ['00:00'],
                            'grid': [1.0, 1.0],
                            'data_format': 'grib',
                        },
                        str(target),
                    )
                except Exception as exc:
                    print(f'::warning::ERA5 {var} {chunk_start}-{chunk_end} skipped: {exc}')
                    continue

                with open(target, 'rb') as fh:
                    while True:
                        gid = eccodes.codes_grib_new_from_file(fh)
                        if gid is None:
                            break
                        try:
                            data_date = int(eccodes.codes_get(gid, 'dataDate'))
                            y = data_date // 10000
                            m = (data_date // 100) % 100
                            ni = int(eccodes.codes_get(gid, 'Ni'))
                            nj = int(eccodes.codes_get(gid, 'Nj'))
                            vals = np.asarray(eccodes.codes_get_values(gid), dtype=np.float32).reshape(nj, ni)
                            arr = isea.regrid_to_1deg(vals)
                            if var == 'temp':
                                arr = arr - 273.15
                            else:
                                # ERA5 monthly mean tp is m/day -> mm/month
                                arr = np.maximum(arr * 1000.0 * 30.4375, 0.0)
                            grids[(var, y, m)] = arr.astype(np.float32)
                        finally:
                            eccodes.codes_release(gid)

    return grids


def run_self_test() -> None:
    sample_oni = """
    SEAS  YR   TOTAL   ANOM
    DJF 1997   26.12  -0.52
    JFM 1997   26.55  -0.38
    OND 2023   28.56   1.92
    """
    oni = parse_oni_ascii(sample_oni)
    assert oni == {'1997-01': -0.52, '1997-02': -0.38, '2023-11': 1.92}

    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        manifest = write_synthetic_history(root, years=3)
        assert manifest['source'] == 'ERA5-synthetic'
        assert len(manifest['months']) >= 24
        ym0 = manifest['months'][0]
        raw_t = (root / 'history' / 'era5' / 'temp' / f'{ym0}.i16.gz').read_bytes()
        decoded_t = ilr.decode_i16_gz(raw_t, 360, 181, TEMP_SCALE)
        assert decoded_t.shape == (181, 360)
        assert np.nanmax(np.abs(decoded_t)) > 0.5
        assert (root / 'history' / 'era5' / 'points' / '0_0.i16.gz').is_file()
    print('ingest_history self-test passed.')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out-dir', type=Path, default=Path('out-history'))
    ap.add_argument('--years', type=int, default=DEFAULT_YEARS)
    ap.add_argument('--synthetic-out', type=Path, default=None)
    ap.add_argument('--self-test', action='store_true')
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return

    if args.synthetic_out:
        m = write_synthetic_history(args.synthetic_out, years=args.years)
        print(f'Wrote synthetic ERA5 history ({m["startYear"]}-{m["endYear"]}, {len(m["months"])} months) -> {args.synthetic_out}')
        return

    api_key = os.environ.get('CDS_API_KEY', '').strip()
    if not api_key:
        print('::notice::CDS_API_KEY is not set; skipping ERA5 history ingest.')
        return

    now = dt.datetime.now(dt.timezone.utc)
    end_year = now.year
    start_year = end_year - args.years + 1
    grids = fetch_era5_monthly(api_key, start_year, end_year)

    months_avail = sorted(
        {(y, m) for (v, y, m) in grids.keys() if v == 'temp' and y >= start_year and ('precip', y, m) in grids},
    )
    if len(months_avail) < 24:
        raise RuntimeError(f'Too few ERA5 monthly grids decoded ({len(months_avail)})')

    temp_anoms, precip_anoms = compute_monthly_anomalies(grids, months_avail)
    oni = fetch_oni_series()
    manifest = write_history_archive(args.out_dir, months_avail, temp_anoms, precip_anoms, oni, source='ERA5')
    print(f'Published ERA5 history {manifest["startYear"]}-{manifest["endYear"]} ({len(months_avail)} months) -> {args.out_dir}')


if __name__ == '__main__':
    main()
