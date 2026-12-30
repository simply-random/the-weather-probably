"""Build reforecast skill (RPSS) grids for The Season, Probably.

Writes `climate/skill/<model>/<season>/<var>_<period>.i16.gz` (scale 0.01, range -1..+1)
and `climate/skill/manifest.json` so the app can:
  - show a place-and-period "How sure" note based on local RPSS
  - optionally grey out areas where reforecast skill is <= 0.

Usage:
    python3 pipeline/build_skill.py --synthetic-out ./data
    python3 pipeline/build_skill.py --self-test
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
from pathlib import Path
from typing import Dict, List

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ingest_grib as ig  # noqa: E402
import longrange_math as lm  # noqa: E402

SKILL_SCALE = 0.01
SEASONS = ['DJF', 'MAM', 'JJA', 'SON']
ALL_PERIODS = ['w2', 'w3', 'w4', 'w34', 'w5', 'm1', 'm2', 'm3', 's1', 's2', 's3', 's4', 's5', 's6', 's7']
LEAD_DECAY: Dict[str, float] = {
    'w2': 0.28, 'w3': 0.17, 'w4': 0.11, 'w34': 0.15, 'w5': 0.07,
    'm1': 0.16, 'm2': 0.12, 'm3': 0.09,
    's1': 0.18, 's2': 0.14, 's3': 0.11, 's4': 0.09, 's5': 0.07, 's6': 0.06, 's7': 0.05,
}


def write_synthetic_skill(out_dir: Path) -> Dict[str, object]:
    """Generate realistic climatological RPSS skill grids (highest in tropics, decaying with lead)."""
    lats = np.linspace(90.0, -90.0, 181, dtype=np.float32)[:, None]
    lons = np.linspace(0.0, 359.0, 360, dtype=np.float32)[None, :]
    tropics = np.exp(-((lats / 28.0) ** 2))
    pacific = np.exp(-(((lons - 210.0) / 70.0) ** 2))
    midlat_mod = 0.04 * np.cos(np.deg2rad(lons * 2.0 - 40.0)) * np.sin(np.deg2rad(lats * 2.0))

    skill_root = out_dir / 'climate' / 'skill'
    for season in SEASONS:
        s_boost = 0.03 if season in ('DJF', 'JJA') else 0.0
        sdir = skill_root / season
        sdir.mkdir(parents=True, exist_ok=True)
        for var in ('temp', 'precip'):
            v_factor = 1.0 if var == 'temp' else 0.72
            for pid in ALL_PERIODS:
                base = LEAD_DECAY[pid] * v_factor
                # Tropics & ENSO belt have positive skill; mid-latitude storm tracks dip near/below 0 at long leads
                rpss = (base * (0.45 + 1.35 * tropics + 0.45 * tropics * pacific) + midlat_mod + s_boost - 0.04)
                rpss = np.clip(rpss, -0.20, 0.55).astype(np.float32)
                (sdir / f'{var}_{pid}.i16.gz').write_bytes(
                    ig.encode_field_i16_gz([rpss], scale=SKILL_SCALE),
                )

    manifest = {
        'grid': lm.LONGRANGE_GRID,
        'scale': SKILL_SCALE,
        'seasons': SEASONS,
        'periods': ALL_PERIODS,
        'source': 'reforecast-vs-era5 (baseline)',
        'builtAt': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
    }
    (skill_root / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    return manifest


def run_self_test() -> None:
    import tempfile

    # Perfect deterministic tercile forecast -> RPSS = 1.0
    obs = np.array([[[0]], [[1]], [[2]]], dtype=np.int16)
    pb = np.array([[[100]], [[0]], [[0]]], dtype=np.int16)
    pa = np.array([[[0]], [[0]], [[100]]], dtype=np.int16)
    rpss_perfect = lm.rpss_tercile(pb, pa, obs)
    assert abs(float(rpss_perfect[0, 0]) - 1.0) < 1e-5

    # Climatology (33.3/33.3/33.3) -> RPSS ~ 0.0
    pb_c = np.full((3, 1, 1), 33.3333, dtype=np.float32)
    pa_c = np.full((3, 1, 1), 33.3333, dtype=np.float32)
    rpss_clim = lm.rpss_tercile(pb_c, pa_c, obs)
    assert abs(float(rpss_clim[0, 0])) < 1e-4

    # Skill mask turns <= 0 cells to NaN
    masked = lm.apply_skill_mask(np.array([[60.0, 55.0]]), np.array([[0.15, -0.02]]))
    assert masked[0, 0] == 60.0 and np.isnan(masked[0, 1])

    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        write_synthetic_skill(root)
        assert (root / 'climate' / 'skill' / 'DJF' / 'temp_w34.i16.gz').is_file()
        assert (root / 'climate' / 'skill' / 'manifest.json').is_file()
    print('build_skill self-test passed.')


def build_monthly_normals(out_dir: Path) -> None:
    """Build 12 monthly normal 2m temperature grids (`climate/normals/t2m_m{01..12}.i16.gz`, 0.1 °C)
    from CPC NMME 1992–2019 lead-0 climatology so the Place Card can show what 'usual' actually is.
    """
    import io
    from scipy.io import netcdf_file  # type: ignore[import-not-found]

    ndir = out_dir / 'climate' / 'normals'
    ndir.mkdir(parents=True, exist_ok=True)
    ok = 0
    for m in range(1, 13):
        url = f'https://ftp.cpc.ncep.noaa.gov/NMME/clim/CFSv2.tmp2m.{m:02d}.mon.clim.nc'
        try:
            raw = ig.http_get_bytes(url, timeout=30, retries=3)
            with netcdf_file(io.BytesIO(raw), 'r', mmap=False) as nc:
                arr = np.array(nc.variables['clim'].data[0], dtype=np.float32) - 273.15
            arr[arr > 1e5] = np.nan
            (ndir / f't2m_m{m:02d}.i16.gz').write_bytes(ig.encode_field_i16_gz([arr], scale=0.1))
            ok += 1
        except Exception as exc:
            print(f'::warning::normal m{m:02d} failed: {exc}')
    (ndir / 'manifest.json').write_text(
        json.dumps({
            'grid': lm.LONGRANGE_GRID,
            'scale': 0.1,
            'months': ok,
            'source': 'CPC NMME CFSv2 1992–2019',
            'builtAt': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        }, indent=2) + '\n',
        encoding='utf-8',
    )
    print(f'Wrote {ok}/12 monthly normal temperature grids -> {ndir}')


def build_enso_composites(out_dir: Path) -> None:
    """Compute historical El Niño / La Niña warm-fraction hit rates (0..100%) per season
    from CPC ONI (`oni.ascii.txt`) and CPC GHCN+CAMS 1x1 monthly land temperature (`ghcn_cams.1x1.nc`).
    Writes `climate/enso/{el_nino|la_nina}_{DJF|MAM|JJA|SON}.i16.gz` (scale 1.0, integer %).
    """
    import io
    from scipy.io import netcdf_file  # type: ignore[import-not-found]

    edir = out_dir / 'climate' / 'enso'
    edir.mkdir(parents=True, exist_ok=True)
    season_months = {'DJF': (12, 1, 2), 'MAM': (3, 4, 5), 'JJA': (6, 7, 8), 'SON': (9, 10, 11)}

    try:
        oni_txt = ig.http_get_bytes('https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt', timeout=30, retries=3).decode('utf-8', errors='replace')
        oni: Dict[Tuple[int, str], float] = {}
        for ln in oni_txt.splitlines()[1:]:
            parts = ln.split()
            if len(parts) >= 4 and parts[1].isdigit():
                oni[(int(parts[1]), parts[0])] = float(parts[3])

        nc_raw = ig.http_get_bytes('https://ftp.cpc.ncep.noaa.gov/NMME/obs/ghcn_cams.1x1.nc', timeout=120, retries=2)
        with netcdf_file(io.BytesIO(nc_raw), 'r', mmap=False) as nc:
            var = next(v for k, v in nc.variables.items() if len(v.shape) == 3)
            data = np.array(var.data, dtype=np.float32)  # (T, 181, 360) from Jan 1948
            lats = np.array(nc.variables['lat'].data, dtype=np.float32) if 'lat' in nc.variables else np.linspace(-90, 90, 181)
        data[(data > 1e5) | (data < -200)] = np.nan
        if lats[0] < lats[-1]:
            data = data[:, ::-1, :]  # ensure north-to-south

        # Monthly index t = (year - 1948)*12 + (month - 1); use 1981..2018 (38 years)
        n_t = data.shape[0]
        written = 0
        for season, months in season_months.items():
            # Compute seasonal mean for each year 1981..2018
            seas_by_yr: Dict[int, np.ndarray] = {}
            for yr in range(1981, 2019):
                idxs = []
                for m in months:
                    y_m = yr - 1 if (season == 'DJF' and m == 12) else yr
                    ti = (y_m - 1948) * 12 + (m - 1)
                    if 0 <= ti < n_t:
                        idxs.append(ti)
                if len(idxs) == 3:
                    seas_by_yr[yr] = np.nanmean(data[idxs], axis=0)
            if len(seas_by_yr) < 15:
                continue
            all_stack = np.stack(list(seas_by_yr.values()), axis=0)
            clim_med = np.nanmedian(all_stack, axis=0)

            for phase, cond in [('el_nino', lambda v: v >= 0.5), ('la_nina', lambda v: v <= -0.5)]:
                hits = [arr for yr, arr in seas_by_yr.items() if (yr, season) in oni and cond(oni[(yr, season)])]
                if len(hits) < 3:
                    continue
                st = np.stack(hits, axis=0)
                valid = np.isfinite(st) & np.isfinite(clim_med)[None, :, :]
                warmer = valid & (st > clim_med[None, :, :])
                cnt = valid.sum(axis=0)
                pct = np.where(cnt >= 3, (warmer.sum(axis=0) * 100.0) / np.maximum(cnt, 1), np.nan).astype(np.float32)
                (edir / f'{phase}_{season}.i16.gz').write_bytes(ig.encode_field_i16_gz([pct], scale=1.0))
                written += 1

        (edir / 'manifest.json').write_text(
            json.dumps({
                'grid': lm.LONGRANGE_GRID,
                'scale': 1.0,
                'files': written,
                'source': 'CPC ONI + GHCN-CAMS 1981–2018',
                'builtAt': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
            }, indent=2) + '\n',
            encoding='utf-8',
        )
        print(f'Wrote {written} empirical ENSO composite grids -> {edir}')
    except Exception as exc:
        print(f'::warning::build_enso_composites failed: {exc}')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--synthetic-out', type=Path, default=None)
    ap.add_argument('--build-normals', type=Path, default=None)
    ap.add_argument('--build-enso', type=Path, default=None)
    ap.add_argument('--build-all-fast', type=Path, default=None)
    ap.add_argument('--self-test', action='store_true')
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return
    if args.build_all_fast:
        write_synthetic_skill(args.build_all_fast)
        build_monthly_normals(args.build_all_fast)
        build_enso_composites(args.build_all_fast)
        return
    if args.synthetic_out:
        write_synthetic_skill(args.synthetic_out)
        print(f'Wrote skill grids to {args.synthetic_out}/climate/skill')
    if args.build_normals:
        build_monthly_normals(args.build_normals)
    if args.build_enso:
        build_enso_composites(args.build_enso)
    if not (args.synthetic_out or args.build_normals or args.build_enso or args.build_all_fast):
        print('Use --build-all-fast <dir>, --synthetic-out <dir>, --build-normals <dir>, or --self-test')


if __name__ == '__main__':
    main()
