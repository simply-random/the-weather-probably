"""Ingest Copernicus C3S multi-system seasonal forecasts (Months 1–3, Seasons 1–4).

Uses the free Copernicus Climate Data Store API (`seasonal-postprocessed-single-levels`,
9 centres: ECMWF, UKMO, Météo-France, DWD, CMCC, NCEP, JMA, ECCC, BoM).
If `CDS_API_KEY` is not set in the environment, logs a notice and exits 0 so the app
gracefully falls back to CFSv2 without failing CI.

Attribution: Contains modified Copernicus Climate Change Service information (CC BY 4.0)
and non-European C3S multi-system contributions.

Usage:
    CDS_API_KEY=... python3 pipeline/ingest_c3s.py --out-dir ./out-seasonal
    python3 pipeline/ingest_c3s.py --self-test
"""

from __future__ import annotations

import argparse
import datetime as dt
import os
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Tuple

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ingest_grib as ig  # noqa: E402
import ingest_longrange as ilr  # noqa: E402
import ingest_seasonal as isea  # noqa: E402
import longrange_math as lm  # noqa: E402

C3S_CENTRES: List[Tuple[str, str]] = [
    ('ecmwf', '51'),
    ('ukmo', '604'),
    ('meteo_france', '9'),
    ('dwd', '22'),
    ('cmcc', '35'),
    ('ncep', '2'),
    ('jma', '3'),
    ('eccc', '5'),
    ('bom', '2'),
]

C3S_PERIOD_ORDER = ['m1', 'm2', 'm3', 's1', 's2', 's3', 's4']
CDS_URL = 'https://cds.climate.copernicus.eu/api'


def pool_multimodel_anomalies(
    anomalies_by_centre: Dict[str, np.ndarray],
    shrink: float = 0.15,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Pool bias-adjusted anomalies from multiple C3S centres with equal centre weight.

    Each centre's member anomalies (M, ny, nx) are converted to below/above tercile shares
    against ±0.4307 * std(centre_anomalies), then averaged equally across centres.
    Returns (p_below_int16, p_above_int16, grand_mean_anomaly).
    """
    pb_list: List[np.ndarray] = []
    pa_list: List[np.ndarray] = []
    mean_list: List[np.ndarray] = []

    for arr in anomalies_by_centre.values():
        std = np.maximum(np.nanstd(arr, axis=0).astype(np.float32), 0.35)
        t33 = -0.4307 * std
        t67 = 0.4307 * std
        pb_i, pa_i = lm.tercile_probs(arr, t33, t67, shrink=shrink)
        pb_list.append(pb_i.astype(np.float32))
        pa_list.append(pa_i.astype(np.float32))
        mean_list.append(np.nanmean(arr, axis=0).astype(np.float32))

    pb = np.rint(np.mean(np.stack(pb_list, axis=0), axis=0)).astype(np.int16)
    pa = np.rint(np.mean(np.stack(pa_list, axis=0), axis=0)).astype(np.int16)
    over = (pb + pa) - 100
    pa = np.where(over > 0, pa - over, pa).astype(np.int16)
    grand_mean = np.mean(np.stack(mean_list, axis=0), axis=0).astype(np.float32)
    return pb, pa, grand_mean


def run_self_test() -> None:
    rng = np.random.default_rng(12)
    centres = {
        'ecmwf': rng.normal(1.2, 0.8, size=(51, 181, 360)).astype(np.float32),
        'ukmo': rng.normal(1.0, 0.9, size=(42, 181, 360)).astype(np.float32),
    }
    pb, pa, mean = pool_multimodel_anomalies(centres, shrink=0.15)
    assert pb.shape == (181, 360) and pa.shape == (181, 360)
    assert float(np.mean(pa)) > 70 and np.all(pb + pa <= 100)
    assert 0.8 < float(np.mean(mean)) < 1.4
    print('ingest_c3s self-test passed.')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out-dir', type=Path, default=Path('data'))
    ap.add_argument('--self-test', action='store_true')
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return

    api_key = os.environ.get('CDS_API_KEY', '').strip()
    if not api_key:
        print('::notice::CDS_API_KEY is not set; skipping C3S multi-model ingest (app uses CFSv2).')
        return

    try:
        import cdsapi  # type: ignore[import-not-found]
    except ImportError as exc:
        raise SystemExit('cdsapi is required when CDS_API_KEY is set: pip install cdsapi') from exc

    now = dt.datetime.now(dt.timezone.utc)
    # C3S issues around the 13th of each month for the current month's init
    init_time = dt.datetime(now.year, now.month, 1, tzinfo=dt.timezone.utc)
    client = cdsapi.Client(url=CDS_URL, key=api_key, quiet=True)

    # Pull GRIB anomalies per centre and decode with ecCodes via ingest_grib
    var_map = {
        'temp': '2m_temperature_anomaly',
        'precip': 'total_precipitation_anomalous_rate_of_accumulation',
    }
    collected: Dict[Tuple[str, int, str], List[np.ndarray]] = {}
    centres_ok = set()

    with tempfile.TemporaryDirectory() as td:
        for centre, system in C3S_CENTRES:
            for var, cds_var in var_map.items():
                target = Path(td) / f'{centre}_{var}.grib'
                try:
                    client.retrieve(
                        'seasonal-postprocessed-single-levels',
                        {
                            'originating_centre': centre,
                            'system': system,
                            'variable': cds_var,
                            'product_type': 'monthly_mean',
                            'year': [f'{init_time.year:04d}'],
                            'month': [f'{init_time.month:02d}'],
                            'leadtime_month': ['1', '2', '3', '4', '5', '6'],
                            'data_format': 'grib',
                        },
                        str(target),
                    )
                except Exception as exc:
                    print(f'::warning::C3S {centre} ({var}) skipped: {exc}')
                    continue

                # Decode multi-message GRIB file
                import eccodes  # type: ignore[import-not-found]

                with open(target, 'rb') as fh:
                    lead_idx = 0
                    while True:
                        gid = eccodes.codes_grib_new_from_file(fh)
                        if gid is None:
                            break
                        try:
                            vals = eccodes.codes_get_values(gid)
                            ni = eccodes.codes_get(gid, 'Ni')
                            nj = eccodes.codes_get(gid, 'Nj')
                            arr = isea.regrid_to_1deg(np.asarray(vals, dtype=np.float32).reshape(nj, ni))
                            lead = (lead_idx % 6) + 1
                            lead_idx += 1
                            collected.setdefault((var, lead, centre), []).append(arr)
                            centres_ok.add(centre)
                        finally:
                            eccodes.codes_release(gid)

    if not centres_ok:
        print('::warning::No C3S centres retrieved for this month yet; leaving existing data untouched.')
        return

    nmme_clim = isea.fetch_nmme_cfsv2_clim(init_time.month)
    results: Dict[Tuple[str, str], Tuple[np.ndarray, np.ndarray, np.ndarray]] = {}
    for var in ilr.VAR_ORDER:
        for pid in C3S_PERIOD_ORDER:
            leads = isea.PERIOD_LEADS[pid]
            by_centre: Dict[str, np.ndarray] = {}
            for centre in sorted(centres_ok):
                lead_stacks = [collected.get((var, l, centre)) for l in leads]
                if any(not s for s in lead_stacks):
                    continue
                n_m = min(len(s) for s in lead_stacks if s)
                period_stack = np.mean(
                    np.stack([np.stack(s[:n_m], axis=0) for s in lead_stacks if s], axis=0),
                    axis=0,
                )
                by_centre[centre] = period_stack.astype(np.float32)
            pb, pa, mean = pool_multimodel_anomalies(by_centre, shrink=isea.SEASONAL_SHRINK[pid] * 0.7)
            if var == 'precip':
                # Convert m/s anomaly -> mm/day anomaly, then divide by monthly climatology for true % of usual
                anom_mm_day = mean * 86400.0 * 1000.0
                if nmme_clim is not None:
                    clim_mm_day = np.mean(np.stack([nmme_clim['precip'][l - 1] for l in leads], axis=0), axis=0)
                    denom = np.maximum(clim_mm_day.astype(np.float32), 0.5)
                    mean = np.clip((anom_mm_day / denom) * 100.0, -100.0, 400.0).astype(np.float32)
                else:
                    mean = np.clip(anom_mm_day * 15.0, -100.0, 400.0).astype(np.float32)
            results[(var, pid)] = (pb, pa, mean)

    run_id = init_time.strftime('%Y%m0100')
    n_c = len(centres_ok)
    isea.write_seasonal_run(
        args.out_dir, 'c3s', run_id, init_time, member_count=n_c, calibration='c3s-hindcast',
        results=results, period_ids=C3S_PERIOD_ORDER, label=f'C3S {n_c} models',
    )
    print(f'Published C3S {run_id} ({n_c} models) -> {args.out_dir}')


if __name__ == '__main__':
    main()
