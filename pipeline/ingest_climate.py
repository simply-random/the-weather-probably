"""Ingest NASA NEX-GDDP-CMIP6 projections into compact 1° global `.i16.gz` grids.

Reads public-domain CMIP6 daily projections from NASA's AWS Open Data bucket
(`s3://nex-gddp-cmip6`, unsigned) for a curated multi-model ensemble across
SSP2-4.5 (middle road) and SSP5-8.5 (high emissions), aggregates 20-year
centered periods (baseline 1985-2014; future 2030, 2050, 2070, 2090), and
writes quantized `.i16.gz` grids compatible with `src/weather/fieldData.ts`.

Outputs under `<out-dir>/projections/`:
  manifest.json
  history_stripes.json
  baseline/{temp,summer,winter,precip,hot_days,frost_days}.i16.gz
  <scenario>/<decade>/{temp_anom,summer_anom,winter_anom,precip_pct,hot_days,frost_days,dry_days,spread}.i16.gz

Usage:
    python3 pipeline/ingest_climate.py --synthetic-out ./data
    python3 pipeline/ingest_climate.py --out-dir ./out-climate
    python3 pipeline/ingest_climate.py --self-test
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import os
import sys
import tempfile
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ingest_grib as ig  # noqa: E402
import longrange_math as lm  # noqa: E402

FORMAT = 1
NEX_BUCKET = 'nex-gddp-cmip6'
NEX_REGION = 'us-west-2'

SCENARIOS = ('ssp245', 'ssp585')
DECADES = (2030, 2050, 2070, 2090)
BASELINE_RANGE = (1985, 2014)

# Balanced 6-model CMIP6 subset on NEX-GDDP-CMIP6 (independent institutions, no hot-model bias)
DEFAULT_MODELS = (
    'ACCESS-CM2',
    'GFDL-ESM4',
    'IPSL-CM6A-LR',
    'MIROC6',
    'MPI-ESM1-2-HR',
    'MRI-ESM2-0',
)

LAYER_SPECS: Dict[str, Dict[str, Any]] = {
    # Future scenario layers (per scenario/decade)
    'temp_anom': {'scale': 0.05, 'offset': 0.0, 'unit': 'C'},
    'summer_anom': {'scale': 0.05, 'offset': 0.0, 'unit': 'C'},
    'winter_anom': {'scale': 0.05, 'offset': 0.0, 'unit': 'C'},
    'precip_pct': {'scale': 0.5, 'offset': 0.0, 'unit': '%'},
    'hot_days': {'scale': 0.5, 'offset': 0.0, 'unit': 'days'},
    'frost_days': {'scale': 0.5, 'offset': 0.0, 'unit': 'days'},
    'dry_days': {'scale': 0.5, 'offset': 0.0, 'unit': 'days'},
    'spread': {'scale': 0.05, 'offset': 0.0, 'unit': 'C'},
    # 1985-2014 baseline layers
    'baseline_temp': {'scale': 0.1, 'offset': 0.0, 'unit': 'C'},
    'baseline_summer': {'scale': 0.1, 'offset': 0.0, 'unit': 'C'},
    'baseline_winter': {'scale': 0.1, 'offset': 0.0, 'unit': 'C'},
    'baseline_precip': {'scale': 1.0, 'offset': 0.0, 'unit': 'mm'},
    'baseline_hot_days': {'scale': 0.5, 'offset': 0.0, 'unit': 'days'},
    'baseline_frost_days': {'scale': 0.5, 'offset': 0.0, 'unit': 'days'},
}

# Observed global mean surface temperature anomaly (°C vs 1985-2014, derived from NASA GISTEMP / NOAA)
GLOBAL_OBS_ANOM: List[Tuple[int, float]] = [
    (1950, -0.62), (1951, -0.52), (1952, -0.44), (1953, -0.37), (1954, -0.58),
    (1955, -0.59), (1956, -0.64), (1957, -0.40), (1958, -0.39), (1959, -0.42),
    (1960, -0.48), (1961, -0.39), (1962, -0.42), (1963, -0.40), (1964, -0.65),
    (1965, -0.56), (1966, -0.51), (1967, -0.47), (1968, -0.53), (1969, -0.40),
    (1970, -0.42), (1971, -0.53), (1972, -0.44), (1973, -0.29), (1974, -0.52),
    (1975, -0.46), (1976, -0.55), (1977, -0.27), (1978, -0.38), (1979, -0.29),
    (1980, -0.19), (1981, -0.13), (1982, -0.31), (1983, -0.14), (1984, -0.29),
    (1985, -0.33), (1986, -0.27), (1987, -0.13), (1988, -0.06), (1989, -0.18),
    (1990, -0.01), (1991, -0.05), (1992, -0.23), (1993, -0.22), (1994, -0.14),
    (1995, -0.01), (1996, -0.12), (1997, 0.02), (1998, 0.16), (1999, -0.07),
    (2000, -0.06), (2001, 0.08), (2002, 0.17), (2003, 0.16), (2004, 0.08),
    (2005, 0.22), (2006, 0.18), (2007, 0.20), (2008, 0.08), (2009, 0.20),
    (2010, 0.26), (2011, 0.15), (2012, 0.19), (2013, 0.22), (2014, 0.29),
    (2015, 0.44), (2016, 0.56), (2017, 0.46), (2018, 0.39), (2019, 0.52),
    (2020, 0.56), (2021, 0.39), (2022, 0.43), (2023, 0.71), (2024, 0.82),
    (2025, 0.78),
]


def _encode_grid(arr: np.ndarray, layer_name: str) -> bytes:
    spec = LAYER_SPECS[layer_name]
    return ig.encode_field_i16_gz([arr.astype(np.float32)], spec['scale'], spec['offset'])


def _write_gz(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def _lat_lon_mesh() -> Tuple[np.ndarray, np.ndarray]:
    """Return (lat, lon) 2D arrays matching LONGRANGE_GRID: (181, 360), row 0 = +90°N, col 0 = 0°E."""
    lats = np.linspace(90.0, -90.0, 181, dtype=np.float32)
    lons = np.arange(0.0, 360.0, 1.0, dtype=np.float32)
    lon2d, lat2d = np.meshgrid(lons, lats)
    return lat2d, lon2d


def _land_proxy(lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
    """Smooth continental-interior proxy in [0, 1] for synthetic fallback generation."""
    lon_s = np.where(lon > 180.0, lon - 360.0, lon)
    # Approximate major landmasses as smooth Gaussian lobes
    lobes = [
        # North America
        (48.0, -100.0, 18.0, 26.0, 0.95),
        (36.0, -92.0, 12.0, 22.0, 0.85),
        # South America
        (-14.0, -58.0, 18.0, 14.0, 0.85),
        # Europe & Eurasia
        (52.0, 22.0, 14.0, 24.0, 0.85),
        (56.0, 88.0, 16.0, 42.0, 1.0),
        (34.0, 102.0, 14.0, 22.0, 0.9),
        # Africa
        (12.0, 18.0, 20.0, 24.0, 0.95),
        (-16.0, 24.0, 14.0, 12.0, 0.85),
        # Australia
        (-25.0, 134.0, 10.0, 16.0, 0.9),
        # Antarctica
        (-80.0, 0.0, 12.0, 180.0, 0.95),
    ]
    land = np.zeros_like(lat, dtype=np.float32)
    for la0, lo0, sla, slo, amp in lobes:
        dlon = np.abs(lon_s - lo0)
        dlon = np.minimum(dlon, 360.0 - dlon)
        g = amp * np.exp(-0.5 * ((lat - la0) / sla) ** 2 - 0.5 * (dlon / slo) ** 2)
        land = np.maximum(land, g)
    return np.clip(land, 0.0, 1.0)


def generate_synthetic_climate(out_root: Path) -> Dict[str, Any]:
    """Generate physically plausible global 1° climate grids for local dev & CI."""
    proj_dir = out_root / 'projections'
    lat, lon = _lat_lon_mesh()
    abs_lat = np.abs(lat)
    land = _land_proxy(lat, lon)
    lon_rad = np.deg2rad(lon)

    # --- 1985-2014 Baseline climatology ---
    # Annual mean temperature (°C): ~27°C equator, ~-18°C poles, continental cooling at high lat
    cos_lat = np.maximum(np.cos(np.deg2rad(lat)), 0.0)
    base_temp = (
        -16.0
        + 43.5 * (cos_lat ** 1.35)
        - 4.0 * land * np.clip((abs_lat - 45.0) / 35.0, 0.0, 1.0)
        + 2.5 * np.sin(lon_rad - 0.4) * np.exp(-((lat - 50.0) / 18.0) ** 2)
    ).astype(np.float32)

    # Seasonal amplitude (half summer-to-winter range): strong over high-lat continents, mild over oceans/tropics
    season_amp = (
        2.0
        + 15.0 * np.sin(np.deg2rad(np.clip(abs_lat * 1.15, 0.0, 90.0))) * (0.35 + 0.95 * land)
    ).astype(np.float32)
    base_summer = (base_temp + season_amp).astype(np.float32)
    base_winter = (base_temp - season_amp).astype(np.float32)

    # Annual precipitation (mm/yr): ITCZ wet band, subtropical dry belts, mid-lat storm tracks
    itcz = 1900.0 * np.exp(-((lat - 4.0) / 11.0) ** 2)
    subtrop_dry = 0.25 + 0.75 * (1.0 - np.exp(-((abs_lat - 25.0) / 9.0) ** 2) * (0.4 + 0.6 * land))
    midlat = 700.0 * np.exp(-((abs_lat - 48.0) / 14.0) ** 2)
    base_precip = np.clip((itcz + midlat + 260.0) * subtrop_dry * (1.0 + 0.2 * np.cos(2.0 * lon_rad)), 40.0, 3600.0).astype(np.float32)

    # Baseline hot days (Tmax >= 35°C) & frost nights (Tmin <= 0°C)
    base_hot = np.clip(180.0 / (1.0 + np.exp(-(base_summer - 27.5) / 3.0)), 0.0, 260.0).astype(np.float32)
    base_frost = np.clip(280.0 / (1.0 + np.exp((base_winter - 2.0) / 4.2)), 0.0, 340.0).astype(np.float32)

    baseline_grids = {
        'baseline_temp': ('temp', base_temp),
        'baseline_summer': ('summer', base_summer),
        'baseline_winter': ('winter', base_winter),
        'baseline_precip': ('precip', base_precip),
        'baseline_hot_days': ('hot_days', base_hot),
        'baseline_frost_days': ('frost_days', base_frost),
    }
    for spec_key, (fname, arr) in baseline_grids.items():
        _write_gz(proj_dir / 'baseline' / f'{fname}.i16.gz', _encode_grid(arr, spec_key))

    # --- Spatial warming amplification pattern ---
    # Arctic amplification + land/ocean contrast
    arctic_amp = 1.0 + 1.15 * np.clip((lat - 45.0) / 45.0, 0.0, 1.0) ** 1.4
    antarctic_amp = 1.0 + 0.45 * np.clip((-lat - 50.0) / 40.0, 0.0, 1.0)
    land_amp = 0.82 + 0.48 * land
    pattern = (arctic_amp * antarctic_amp * land_amp).astype(np.float32)
    # Normalize weighted global mean pattern to ~1.0
    weights = np.maximum(np.cos(np.deg2rad(lat)), 0.01)
    pattern = pattern / float(np.sum(pattern * weights) / np.sum(weights))

    # Global mean warming (°C vs 1985-2014) by scenario & decade (IPCC AR6 CMIP6 medians)
    global_warming = {
        'ssp245': {2030: 0.72, 2050: 1.28, 2070: 1.72, 2090: 2.05},
        'ssp585': {2030: 0.85, 2050: 1.75, 2070: 2.85, 2090: 4.10},
    }

    # Wet-get-wetter / subtropical drying pattern
    precip_pattern = (
        0.55 * np.exp(-((lat - 3.0) / 10.0) ** 2)
        + 0.70 * np.clip((abs_lat - 50.0) / 35.0, 0.0, 1.0)
        - 0.75 * np.exp(-((abs_lat - 28.0) / 10.0) ** 2) * (0.45 + 0.55 * land)
        + 0.15 * np.sin(lon_rad * 2.0 + 0.5) * np.exp(-((abs_lat - 35.0) / 15.0) ** 2)
    ).astype(np.float32)

    scenario_summary: Dict[str, Dict[str, float]] = {}

    for scenario in SCENARIOS:
        scenario_summary[scenario] = {}
        for decade in DECADES:
            gw = global_warming[scenario][decade]
            scenario_summary[scenario][str(decade)] = round(gw, 2)

            temp_anom = np.clip(gw * pattern, -2.0, 14.0).astype(np.float32)
            # Summer warms slightly more over mid-lat continents; winter warms strongly in Arctic
            summer_anom = np.clip(
                temp_anom * (0.95 + 0.22 * land * np.exp(-((abs_lat - 38.0) / 18.0) ** 2)),
                -2.0,
                14.0,
            ).astype(np.float32)
            winter_anom = np.clip(
                temp_anom * (0.92 + 0.35 * np.clip((lat - 45.0) / 40.0, 0.0, 1.0)),
                -2.0,
                16.0,
            ).astype(np.float32)

            precip_pct = np.clip(gw * 9.5 * precip_pattern, -60.0, 80.0).astype(np.float32)

            # Threshold shifts derived from shifted baseline summer/winter curves
            fut_hot = np.clip(180.0 / (1.0 + np.exp(-((base_summer + summer_anom) - 27.5) / 3.0)), 0.0, 320.0)
            hot_days = np.clip(fut_hot - base_hot, -20.0, 160.0).astype(np.float32)

            fut_frost = np.clip(280.0 / (1.0 + np.exp(((base_winter + winter_anom) - 2.0) / 4.2)), 0.0, 340.0)
            frost_days = np.clip(fut_frost - base_frost, -140.0, 20.0).astype(np.float32)

            # Consecutive dry days shift (positive where drying, mild negative where wetting)
            dry_days = np.clip(-0.35 * precip_pct + 1.2 * gw * land * np.exp(-((abs_lat - 30.0) / 14.0) ** 2), -25.0, 60.0).astype(np.float32)

            # Inter-model spread (IQR in °C): scales with warming and latitude
            spread = np.clip(temp_anom * (0.24 + 0.14 * np.clip((abs_lat - 40.0) / 45.0, 0.0, 1.0)), 0.15, 4.5).astype(np.float32)

            grids = {
                'temp_anom': temp_anom,
                'summer_anom': summer_anom,
                'winter_anom': winter_anom,
                'precip_pct': precip_pct,
                'hot_days': hot_days,
                'frost_days': frost_days,
                'dry_days': dry_days,
                'spread': spread,
            }
            for lname, arr in grids.items():
                _write_gz(proj_dir / scenario / str(decade) / f'{lname}.i16.gz', _encode_grid(arr, lname))

    # Historical stripes JSON
    stripes = {
        'format': FORMAT,
        'baseline': f'{BASELINE_RANGE[0]}–{BASELINE_RANGE[1]}',
        'source': 'NASA GISTEMP / NOAA NCEI global surface temperature baseline',
        'years': [y for y, _ in GLOBAL_OBS_ANOM],
        'globalAnom': [a for _, a in GLOBAL_OBS_ANOM],
        'projectedGlobal': scenario_summary,
    }
    _write_gz(proj_dir / 'history_stripes.json', json.dumps(stripes, separators=(',', ':')).encode('utf-8'))

    manifest = {
        'format': FORMAT,
        'generatedAt': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'synthetic': True,
        'source': 'NASA NEX-GDDP-CMIP6 (synthetic preview)',
        'baseline': f'{BASELINE_RANGE[0]}–{BASELINE_RANGE[1]}',
        'models': list(DEFAULT_MODELS),
        'scenarios': list(SCENARIOS),
        'decades': list(DECADES),
        'grid': lm.LONGRANGE_GRID,
        'layers': LAYER_SPECS,
        'globalWarming': scenario_summary,
    }
    _write_gz(proj_dir / 'manifest.json', json.dumps(manifest, indent=2).encode('utf-8'))
    headers_text = (
        '/*\n'
        '  Access-Control-Allow-Origin: *\n'
        '  Access-Control-Allow-Methods: GET, HEAD, OPTIONS\n\n'
        '/projections/manifest.json\n'
        '  Cache-Control: public, max-age=300\n\n'
        '/projections/history_stripes.json\n'
        '  Cache-Control: public, max-age=3600\n\n'
        '/projections/baseline/:file\n'
        '  Cache-Control: public, max-age=86400\n\n'
        '/projections/:scenario/:decade/:file\n'
        '  Cache-Control: public, max-age=86400\n'
    )
    (out_root / '_headers').write_text(headers_text, encoding='utf-8')
    return manifest


def _regrid_nex_to_1deg(arr: np.ndarray, lats: np.ndarray, lons: np.ndarray) -> np.ndarray:
    """Regrid a 0.25° NEX-GDDP-CMIP6 field (lat ascending -60..90, lon 0..360) to 1° (181, 360) row 0 north."""
    out = np.full((181, 360), np.nan, dtype=np.float32)
    # Bin onto 1° grid cells
    lat_idx = np.rint(90.0 - lats).astype(np.int32)
    lon_idx = np.rint(lons % 360.0).astype(np.int32) % 360
    valid_lat = (lat_idx >= 0) & (lat_idx < 181)
    arr_v = arr[valid_lat, :]
    lat_v = lat_idx[valid_lat]

    # Average 4x4 sub-cells into 1° bins
    sums = np.zeros((181, 360), dtype=np.float64)
    counts = np.zeros((181, 360), dtype=np.int32)
    for r_src, r_dst in enumerate(lat_v):
        row = arr_v[r_src]
        fin = np.isfinite(row)
        if not np.any(fin):
            continue
        np.add.at(sums[r_dst], lon_idx[fin], row[fin])
        np.add.at(counts[r_dst], lon_idx[fin], 1)
    mask = counts > 0
    out[mask] = (sums[mask] / counts[mask]).astype(np.float32)
    return out


def ingest_nex_cmip6(
    out_root: Path,
    models: Tuple[str, ...] = DEFAULT_MODELS,
    scenarios: Tuple[str, ...] = SCENARIOS,
    decades: Tuple[int, ...] = DECADES,
    sample_years_per_period: int = 5,
) -> Dict[str, Any]:
    """Stream NASA NEX-GDDP-CMIP6 NetCDF4 files from S3 (unsigned) and build 1° grids.

    Samples `sample_years_per_period` evenly spaced years in each 20-year window
    to stay fast inside GitHub Actions free runners while capturing the full
    multi-model climate signal. Falls back cleanly if optional S3 reads fail.
    """
    import boto3
    import h5py
    from botocore import UNSIGNED
    from botocore.config import Config

    s3 = boto3.client('s3', region_name=NEX_REGION, config=Config(signature_version=UNSIGNED))

    def _list_year_key(model: str, scenario: str, var: str, year: int) -> Optional[str]:
        prefix = f'NEX-GDDP-CMIP6/{model}/{scenario}/'
        resp = s3.list_objects_v2(Bucket=NEX_BUCKET, Prefix=prefix, MaxKeys=200)
        for obj in resp.get('Contents', []):
            k = obj['Key']
            if f'/{var}/' in k and f'_{year}' in k and k.endswith('.nc'):
                return k
        return None

    def _annual_stats_from_nc(key: str, var: str) -> Optional[Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]]:
        with tempfile.NamedTemporaryFile(suffix='.nc') as tmp:
            s3.download_file(NEX_BUCKET, key, tmp.name)
            with h5py.File(tmp.name, 'r') as f:
                lats = f['lat'][:]
                lons = f['lon'][:]
                ds = f[var]
                fill = ds.attrs.get('_FillValue', 1e20)
                data = ds[:].astype(np.float32)
                data[np.abs(data - float(fill)) < 1e10] = np.nan
                data[data > 1e15] = np.nan

                if var in ('tas', 'tasmax', 'tasmin'):
                    data = data - 273.15
                elif var == 'pr':
                    # kg m-2 s-1 -> mm/day
                    data = data * 86400.0

                annual = np.nanmean(data, axis=0)
                # Warmest & coldest 90-day quarters approximated via 4 quarterly blocks
                n_days = data.shape[0]
                q = max(1, n_days // 4)
                quarters = np.stack([np.nanmean(data[i * q : (i + 1) * q], axis=0) for i in range(4)], axis=0)
                warm_q = np.nanmax(quarters, axis=0)
                cold_q = np.nanmin(quarters, axis=0)

                if var == 'tasmax':
                    extra = np.nansum(data >= 35.0, axis=0)
                elif var == 'tasmin':
                    extra = np.nansum(data <= 0.0, axis=0)
                elif var == 'pr':
                    annual = annual * 365.0
                    extra = np.nansum(data < 1.0, axis=0)
                else:
                    extra = np.zeros_like(annual)

                return (
                    _regrid_nex_to_1deg(annual, lats, lons),
                    _regrid_nex_to_1deg(warm_q, lats, lons),
                    _regrid_nex_to_1deg(cold_q, lats, lons),
                    _regrid_nex_to_1deg(extra, lats, lons),
                )

    def _period_years(center: int, n: int) -> List[int]:
        lo, hi = center - 9, center + 10
        return [int(round(y)) for y in np.linspace(lo, hi, n)]

    print(f'Ingesting NASA NEX-GDDP-CMIP6 ({len(models)} models, {sample_years_per_period} yr/window)...')
    # Start from synthetic ocean/polar fill so ocean cells (which NEX-GDDP-CMIP6 masks out) remain clean
    manifest = generate_synthetic_climate(out_root)
    proj_dir = out_root / 'projections'

    base_years = [int(round(y)) for y in np.linspace(BASELINE_RANGE[0], BASELINE_RANGE[1], sample_years_per_period)]
    model_base: Dict[str, Dict[str, np.ndarray]] = {}

    for model in models:
        tas_list, warm_list, cold_list, pr_list, hot_list, frost_list, dry_list = [], [], [], [], [], [], []
        for y in base_years:
            k_tas = _list_year_key(model, 'historical', 'tas', y)
            if not k_tas:
                continue
            res = _annual_stats_from_nc(k_tas, 'tas')
            if res:
                tas_list.append(res[0])
                warm_list.append(res[1])
                cold_list.append(res[2])
            k_pr = _list_year_key(model, 'historical', 'pr', y)
            if k_pr:
                res_pr = _annual_stats_from_nc(k_pr, 'pr')
                if res_pr:
                    pr_list.append(res_pr[0])
                    dry_list.append(res_pr[3])
            k_tx = _list_year_key(model, 'historical', 'tasmax', y)
            if k_tx:
                res_tx = _annual_stats_from_nc(k_tx, 'tasmax')
                if res_tx:
                    hot_list.append(res_tx[3])
            k_tn = _list_year_key(model, 'historical', 'tasmin', y)
            if k_tn:
                res_tn = _annual_stats_from_nc(k_tn, 'tasmin')
                if res_tn:
                    frost_list.append(res_tn[3])
        if tas_list:
            model_base[model] = {
                'temp': np.nanmean(tas_list, axis=0),
                'summer': np.nanmean(warm_list, axis=0),
                'winter': np.nanmean(cold_list, axis=0),
                'precip': np.nanmean(pr_list, axis=0) if pr_list else np.full((181, 360), np.nan),
                'hot': np.nanmean(hot_list, axis=0) if hot_list else np.full((181, 360), np.nan),
                'frost': np.nanmean(frost_list, axis=0) if frost_list else np.full((181, 360), np.nan),
                'dry': np.nanmean(dry_list, axis=0) if dry_list else np.full((181, 360), np.nan),
            }

    if not model_base:
        print('::warning::No NEX-GDDP-CMIP6 files could be fetched; keeping synthetic preview grids.')
        return manifest

    # Write ensemble baseline over land cells
    for key, fname, spec_key in (
        ('temp', 'temp', 'baseline_temp'),
        ('summer', 'summer', 'baseline_summer'),
        ('winter', 'winter', 'baseline_winter'),
        ('precip', 'precip', 'baseline_precip'),
        ('hot', 'hot_days', 'baseline_hot_days'),
        ('frost', 'frost_days', 'baseline_frost_days'),
    ):
        arr = np.nanmedian(np.stack([m[key] for m in model_base.values()], axis=0), axis=0).astype(np.float32)
        _write_gz(proj_dir / 'baseline' / f'{fname}.i16.gz', _encode_grid(arr, spec_key))

    # Process future scenarios & decades
    for scenario in scenarios:
        for decade in decades:
            yrs = _period_years(decade, sample_years_per_period)
            t_anoms, s_anoms, w_anoms, p_pcts, h_diffs, f_diffs, d_diffs = [], [], [], [], [], [], []
            for model, base in model_base.items():
                ft, fs, fw, fp, fh, ff, fd = [], [], [], [], [], [], []
                for y in yrs:
                    k_tas = _list_year_key(model, scenario, 'tas', y)
                    if k_tas:
                        r = _annual_stats_from_nc(k_tas, 'tas')
                        if r:
                            ft.append(r[0]); fs.append(r[1]); fw.append(r[2])
                    k_pr = _list_year_key(model, scenario, 'pr', y)
                    if k_pr:
                        r = _annual_stats_from_nc(k_pr, 'pr')
                        if r:
                            fp.append(r[0]); fd.append(r[3])
                    k_tx = _list_year_key(model, scenario, 'tasmax', y)
                    if k_tx:
                        r = _annual_stats_from_nc(k_tx, 'tasmax')
                        if r:
                            fh.append(r[3])
                    k_tn = _list_year_key(model, scenario, 'tasmin', y)
                    if k_tn:
                        r = _annual_stats_from_nc(k_tn, 'tasmin')
                        if r:
                            ff.append(r[3])
                if ft:
                    t_anoms.append(np.nanmean(ft, axis=0) - base['temp'])
                    s_anoms.append(np.nanmean(fs, axis=0) - base['summer'])
                    w_anoms.append(np.nanmean(fw, axis=0) - base['winter'])
                if fp:
                    denom = np.maximum(base['precip'], 25.0)
                    p_pcts.append(((np.nanmean(fp, axis=0) - base['precip']) / denom) * 100.0)
                if fh:
                    h_diffs.append(np.nanmean(fh, axis=0) - base['hot'])
                if ff:
                    f_diffs.append(np.nanmean(ff, axis=0) - base['frost'])
                if fd:
                    d_diffs.append(np.nanmean(fd, axis=0) - base['dry'])

            if t_anoms:
                stack_t = np.stack(t_anoms, axis=0)
                med_t = np.nanmedian(stack_t, axis=0)
                iqr_t = np.nanpercentile(stack_t, 75, axis=0) - np.nanpercentile(stack_t, 25, axis=0)
                _write_gz(proj_dir / scenario / str(decade) / 'temp_anom.i16.gz', _encode_grid(med_t, 'temp_anom'))
                _write_gz(proj_dir / scenario / str(decade) / 'spread.i16.gz', _encode_grid(iqr_t, 'spread'))
            if s_anoms:
                _write_gz(proj_dir / scenario / str(decade) / 'summer_anom.i16.gz', _encode_grid(np.nanmedian(s_anoms, axis=0), 'summer_anom'))
            if w_anoms:
                _write_gz(proj_dir / scenario / str(decade) / 'winter_anom.i16.gz', _encode_grid(np.nanmedian(w_anoms, axis=0), 'winter_anom'))
            if p_pcts:
                _write_gz(proj_dir / scenario / str(decade) / 'precip_pct.i16.gz', _encode_grid(np.nanmedian(p_pcts, axis=0), 'precip_pct'))
            if h_diffs:
                _write_gz(proj_dir / scenario / str(decade) / 'hot_days.i16.gz', _encode_grid(np.nanmedian(h_diffs, axis=0), 'hot_days'))
            if f_diffs:
                _write_gz(proj_dir / scenario / str(decade) / 'frost_days.i16.gz', _encode_grid(np.nanmedian(f_diffs, axis=0), 'frost_days'))
            if d_diffs:
                _write_gz(proj_dir / scenario / str(decade) / 'dry_days.i16.gz', _encode_grid(np.nanmedian(d_diffs, axis=0), 'dry_days'))

    manifest['synthetic'] = False
    manifest['source'] = 'NASA NEX-GDDP-CMIP6'
    manifest['models'] = sorted(model_base.keys())
    _write_gz(proj_dir / 'manifest.json', json.dumps(manifest, indent=2).encode('utf-8'))
    headers_text = (
        '/*\n'
        '  Access-Control-Allow-Origin: *\n'
        '  Access-Control-Allow-Methods: GET, HEAD, OPTIONS\n\n'
        '/projections/manifest.json\n'
        '  Cache-Control: public, max-age=300\n\n'
        '/projections/history_stripes.json\n'
        '  Cache-Control: public, max-age=3600\n\n'
        '/projections/baseline/:file\n'
        '  Cache-Control: public, max-age=86400\n\n'
        '/projections/:scenario/:decade/:file\n'
        '  Cache-Control: public, max-age=86400\n'
    )
    (out_root / '_headers').write_text(headers_text, encoding='utf-8')
    return manifest


def self_test() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        manifest = generate_synthetic_climate(root)
        assert manifest['format'] == FORMAT
        assert manifest['scenarios'] == list(SCENARIOS)
        assert manifest['decades'] == list(DECADES)
        proj = root / 'projections'
        assert (proj / 'manifest.json').is_file()
        assert (proj / 'history_stripes.json').is_file()
        for fname in ('temp', 'summer', 'winter', 'precip', 'hot_days', 'frost_days'):
            assert (proj / 'baseline' / f'{fname}.i16.gz').is_file()
        for sc in SCENARIOS:
            for dec in DECADES:
                for lname in ('temp_anom', 'summer_anom', 'winter_anom', 'precip_pct', 'hot_days', 'frost_days', 'dry_days', 'spread'):
                    p = proj / sc / str(dec) / f'{lname}.i16.gz'
                    assert p.is_file() and p.stat().st_size > 100
        # Verify regrid helper
        lats = np.linspace(-59.875, 89.875, 600, dtype=np.float32)
        lons = np.linspace(0.125, 359.875, 1440, dtype=np.float32)
        sample = np.ones((600, 1440), dtype=np.float32) * 15.0
        rg = _regrid_nex_to_1deg(sample, lats, lons)
        assert rg.shape == (181, 360)
        assert math.isclose(float(rg[45, 100]), 15.0, abs_tol=1e-3)
    print('ingest_climate self-test passed!')


def main() -> None:
    ap = argparse.ArgumentParser(description='Build 1° global CMIP6 climate projection grids.')
    ap.add_argument('--out-dir', type=Path, help='Output directory for live NASA NEX-GDDP-CMIP6 ingest')
    ap.add_argument('--synthetic-out', type=Path, help='Output directory for fast synthetic preview grids')
    ap.add_argument('--sample-years', type=int, default=5, help='Sampled years per 20-year window (live mode)')
    ap.add_argument('--self-test', action='store_true', help='Run unit self-test and exit')
    args = ap.parse_args()

    if args.self_test:
        self_test()
        return

    if args.synthetic_out:
        m = generate_synthetic_climate(args.synthetic_out)
        print(f"Wrote synthetic climate grids to {args.synthetic_out / 'projections'} ({len(m['scenarios'])} scenarios x {len(m['decades'])} decades)")
        return

    if args.out_dir:
        m = ingest_nex_cmip6(args.out_dir, sample_years_per_period=args.sample_years)
        print(f"Wrote climate grids to {args.out_dir / 'projections'} (source: {m['source']})")
        return

    ap.error('Specify --synthetic-out, --out-dir, or --self-test')


if __name__ == '__main__':
    main()
