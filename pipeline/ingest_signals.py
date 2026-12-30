"""Ingest climate signals and US cross-check overlays for The Season, Probably.

Writes under `<out-dir>/signals/`:
  - enso_status.json   (CPC wksst9120.for + oni.ascii.txt + ensodisc.shtml)
  - mjo.json           (NOAA PSL ROMI daily 40-day track + 8-phase wheel coords)
  - seaice.json        (NSIDC Sea Ice Index v4.0 Arctic & Antarctic extent vs 1981–2010)
  - snow.json          (NOAA IMS 24 km NH snow-covered area)
  - usdm.geojson       (Simplified US Drought Monitor D0–D4 polygons)
  - cpc_outlooks.json  (NOAA CPC Weeks 3–4 Temp & Precip KML -> GeoJSON)
  - sst_anom.i16.gz    (1.0° global SST anomaly, °C, scale 0.05)
  - soil_anom.i16.gz   (1.0° global soil moisture anomaly, mm, scale 1.0)

Usage:
    python3 pipeline/ingest_signals.py --out-dir ./out-signals
    python3 pipeline/ingest_signals.py --synthetic-out ./data
    python3 pipeline/ingest_signals.py --self-test
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import gzip
import html
import io
import json
import math
import re
import struct
import sys
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ingest_grib as ig  # noqa: E402
import ingest_longrange as ilr  # noqa: E402
import longrange_math as lm  # noqa: E402

UA = 'the-season-probably-signals/1.0'
SST_SCALE = 0.05
SOIL_SCALE = 1.0


def fetch_raw(url: str, timeout: int = 45, retries: int = 3) -> bytes:
    import time

    last_err: Optional[Exception] = None
    for attempt in range(retries):
        req = urllib.request.Request(url, headers={'User-Agent': UA})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as exc:
            last_err = exc
            if attempt + 1 < retries:
                time.sleep(2 * (attempt + 1))
    assert last_err is not None
    raise last_err


def fetch_text(url: str, timeout: int = 30) -> str:
    return fetch_raw(url, timeout=timeout).decode('utf-8', errors='replace')


def romi_phase(r1: float, r2: float) -> int:
    """Map (ROMI1, ROMI2) to standard MJO phases 1..8."""
    # Standard Wheeler-Hendon / ROMI wheel: phase 1 is [-180°, -135°), counter-clockwise
    ang = math.degrees(math.atan2(r2, r1))  # -180..180
    return int(((ang + 180.0) % 360.0) // 45.0) + 1


def ingest_enso_status() -> Dict[str, Any]:
    wksst = fetch_text('https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for')
    lines = [ln for ln in wksst.splitlines() if re.match(r'^\s*\d{2}[A-Z]{3}\d{4}', ln)]
    last_wk = lines[-1] if lines else ''
    # Columns: date, nino12 sst/ssta, nino3 sst/ssta, nino34 sst/ssta, nino4 sst/ssta
    nums = re.findall(r'-?\d+\.\d+', last_wk)
    nino34_sst = float(nums[4]) if len(nums) >= 6 else None
    nino34_ssta = float(nums[5]) if len(nums) >= 6 else None
    week_str = last_wk.strip().split()[0] if last_wk else ''

    oni_txt = fetch_text('https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt')
    oni_lines = [ln.split() for ln in oni_txt.splitlines()[1:] if len(ln.split()) >= 4]
    oni_season = f'{oni_lines[-1][0]} {oni_lines[-1][1]}' if oni_lines else ''
    oni_anom = float(oni_lines[-1][3]) if oni_lines else None

    disc_html = fetch_text('https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml')
    plain = html.unescape(re.sub(r'<[^>]+>', ' ', disc_html))
    plain = re.sub(r'\s+', ' ', plain)
    m_stat = re.search(r'ENSO Alert System Status:\s*([A-Za-z0-9\-\s]{3,50}?)(?:\s{2,}|Synopsis)', plain)
    m_syn = re.search(r'Synopsis:\s*([^.]+\.)', plain)
    status = m_stat.group(1).strip() if m_stat else 'See CPC discussion'
    synopsis = m_syn.group(1).strip() if m_syn else ''

    return {
        'updated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'week': week_str,
        'nino34Sst': nino34_sst,
        'nino34Ssta': nino34_ssta,
        'oniSeason': oni_season,
        'oniAnom': oni_anom,
        'alertStatus': status,
        'synopsis': synopsis,
        'source': 'NOAA CPC',
    }


def ingest_mjo() -> Dict[str, Any]:
    txt = fetch_text('https://psl.noaa.gov/mjo/mjoindex/romi.cpcolr.1x.txt')
    pts: List[Dict[str, Any]] = []
    for ln in txt.splitlines():
        parts = ln.split()
        if len(parts) < 7 or not parts[0].isdigit():
            continue
        y, m, d = int(parts[0]), int(parts[1]), int(parts[2])
        r1, r2, amp = float(parts[4]), float(parts[5]), float(parts[6])
        if abs(r1) > 20 or abs(r2) > 20:
            continue
        pts.append({
            'date': f'{y:04d}-{m:02d}-{d:02d}',
            'r1': round(r1, 3),
            'r2': round(r2, 3),
            'amp': round(amp, 3),
            'phase': romi_phase(r1, r2),
        })
    recent = pts[-40:]
    latest = recent[-1] if recent else None
    return {
        'index': 'ROMI',
        'source': 'NOAA PSL (CPC OLR)',
        'latest': latest,
        'track': recent,
    }


def _parse_nsidc_hemi(hemi: str) -> Dict[str, Any]:
    prefix = 'N' if hemi == 'north' else 'S'
    daily_csv = fetch_text(
        f'https://noaadata.apps.nsidc.org/NOAA/G02135/{hemi}/daily/data/{prefix}_seaice_extent_daily_v4.0.csv',
    )
    clim_csv = fetch_text(
        f'https://noaadata.apps.nsidc.org/NOAA/G02135/{hemi}/daily/data/{prefix}_seaice_extent_climatology_1981-2010_v4.0.csv',
    )

    clim_by_doy: Dict[int, float] = {}
    for row in csv.reader(io.StringIO(clim_csv)):
        if len(row) >= 3 and row[0].strip().isdigit():
            try:
                clim_by_doy[int(row[0].strip())] = float(row[1].strip())
            except ValueError:
                pass

    rows: List[Tuple[str, int, float]] = []
    for row in csv.reader(io.StringIO(daily_csv)):
        if len(row) >= 4 and row[0].strip().isdigit():
            try:
                y, m, d = int(row[0].strip()), int(row[1].strip()), int(row[2].strip())
                ext = float(row[3].strip())
                doy = dt.date(y, m, d).timetuple().tm_yday
                rows.append((f'{y:04d}-{m:02d}-{d:02d}', doy, ext))
            except ValueError:
                pass

    last_date, last_doy, last_ext = rows[-1]
    usual = clim_by_doy.get(last_doy, last_ext)
    return {
        'date': last_date,
        'extentMkm2': round(last_ext, 2),
        'usualMkm2': round(usual, 2),
        'anomMkm2': round(last_ext - usual, 2),
    }


def ingest_seaice() -> Dict[str, Any]:
    return {
        'source': 'NSIDC Sea Ice Index v4.0 (1981–2010 baseline)',
        'arctic': _parse_nsidc_hemi('north'),
        'antarctic': _parse_nsidc_hemi('south'),
    }


def ingest_snow() -> Dict[str, Any]:
    now = dt.datetime.now(dt.timezone.utc)
    for off in range(0, 5):
        day = now - dt.timedelta(days=off)
        doy = day.timetuple().tm_yday
        url = f'https://noaadata.apps.nsidc.org/NOAA/G02156/24km/{day.year}/ims{day.year}{doy:03d}_00UTC_24km_v1.3.asc.gz'
        try:
            raw = gzip.decompress(fetch_raw(url, timeout=25)).decode('ascii', errors='ignore')
        except Exception:
            continue
        # Count code '4' (snow-covered land) after header lines
        data_lines = [ln.strip() for ln in raw.splitlines() if len(ln.strip()) >= 1024 and ln.strip()[0] in '01234']
        snow_cells = sum(ln.count('4') for ln in data_lines)
        # Approximate area: polar stereographic 24km mean cell area ~480 km^2 across NH mid/high latitudes
        area_mkm2 = round((snow_cells * 480.0) / 1e6, 2)
        return {
            'date': day.strftime('%Y-%m-%d'),
            'nhSnowMkm2': area_mkm2,
            'source': 'NOAA IMS 24 km',
        }
    raise RuntimeError('No recent NOAA IMS 24 km snow file found')


def _simplify_ring(ring: List[List[float]], step: int) -> List[List[float]]:
    if len(ring) <= 8:
        return [[round(p[0], 2), round(p[1], 2)] for p in ring]
    pts = [[round(ring[i][0], 2), round(ring[i][1], 2)] for i in range(0, len(ring), step)]
    if pts[0] != pts[-1]:
        pts.append(pts[0])
    return pts


def simplify_geojson(fc: Dict[str, Any], stride: int = 8) -> Dict[str, Any]:
    """Reduce USDM GeoJSON size (~13 MB -> ~200 KB) by subsampling polygon vertices & rounding to 0.01°."""
    out_features = []
    for feat in fc.get('features', []):
        geom = feat.get('geometry') or {}
        gtype = geom.get('type')
        coords = geom.get('coordinates')
        if gtype == 'Polygon':
            new_coords = [_simplify_ring(r, stride) for r in coords]
        elif gtype == 'MultiPolygon':
            new_coords = [[_simplify_ring(r, stride) for r in poly] for poly in coords]
        else:
            continue
        props = feat.get('properties') or {}
        dm = props.get('DM')
        out_features.append({
            'type': 'Feature',
            'properties': {'DM': dm},
            'geometry': {'type': gtype, 'coordinates': new_coords},
        })
    return {'type': 'FeatureCollection', 'features': out_features}


def ingest_usdm() -> Dict[str, Any]:
    raw = json.loads(fetch_text('https://droughtmonitor.unl.edu/data/json/usdm_current.json', timeout=60))
    return simplify_geojson(raw, stride=10)


def parse_kml_polygons(kml_text: str, stride: int = 1) -> Dict[str, Any]:
    """Parse CPC outlook KML into a lightweight GeoJSON FeatureCollection."""
    root = ET.fromstring(kml_text)
    ns = {'k': 'http://www.opengis.net/kml/2.2'}
    features = []
    for pm in root.findall('.//k:Placemark', ns):
        name = (pm.findtext('k:name', '', ns) or '').strip()
        desc = (pm.findtext('k:description', '', ns) or '').strip()
        for poly in pm.findall('.//k:Polygon', ns):
            coord_text = poly.findtext('.//k:outerBoundaryIs/k:LinearRing/k:coordinates', '', ns)
            if not coord_text:
                continue
            raw_ring = []
            for tok in coord_text.strip().split():
                parts = tok.split(',')
                if len(parts) >= 2:
                    raw_ring.append([round(float(parts[0]), 2), round(float(parts[1]), 2)])
            ring = _simplify_ring(raw_ring, stride) if stride > 1 else raw_ring
            if len(ring) >= 4:
                if ring[0] != ring[-1]:
                    ring.append(ring[0])
                features.append({
                    'type': 'Feature',
                    'properties': {'name': name, 'desc': desc[:120]},
                    'geometry': {'type': 'Polygon', 'coordinates': [ring]},
                })
    return {'type': 'FeatureCollection', 'features': features}


def parse_kml_or_kmz(raw: bytes, stride: int = 1) -> Dict[str, Any]:
    """Parse either a KML document or a KMZ (zipped KML) into GeoJSON."""
    if raw[:2] == b'PK':
        with zipfile.ZipFile(io.BytesIO(raw)) as zf:
            kml_names = [n for n in zf.namelist() if n.lower().endswith('.kml')]
            if not kml_names:
                return {'type': 'FeatureCollection', 'features': []}
            kml_text = zf.read(kml_names[0]).decode('utf-8', errors='replace')
    else:
        kml_text = raw.decode('utf-8', errors='replace')
    return parse_kml_polygons(kml_text, stride=stride)


def ingest_cpc_outlooks() -> Dict[str, Any]:
    """Fetch CPC official US outlooks across 6-10d, 8-14d, Weeks 3-4, and Seasons 1-7 KML/KMZ."""
    base = 'https://ftp.cpc.ncep.noaa.gov/GIS/us_tempprcpfcst'
    out: Dict[str, Any] = {'source': 'NOAA CPC', 'updated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}
    files = [
        ('d610_temp', '610temp_latest.kmz'),
        ('d610_precip', '610prcp_latest.kmz'),
        ('d814_temp', '814temp_latest.kmz'),
        ('d814_precip', '814prcp_latest.kmz'),
        ('wk34_temp', 'wk34temp_latest.kml'),
        ('wk34_precip', 'wk34prcp_latest.kml'),
    ]
    for key, fname in files:
        try:
            raw = fetch_raw(f'{base}/{fname}', timeout=30)
            out[key] = parse_kml_or_kmz(raw, stride=3)
        except Exception:
            out[key] = {'type': 'FeatureCollection', 'features': []}

    # Seasonal leads 1..7 from seaskmls_latest.zip
    try:
        zraw = fetch_raw(f'{base}/seaskmls_latest.zip', timeout=45)
        with zipfile.ZipFile(io.BytesIO(zraw)) as zf:
            names = set(zf.namelist())
            for lead in range(1, 8):
                for suffix, kml_sfx in [('temp', 'temp'), ('precip', 'prcp')]:
                    fname = f'lead{lead}_{kml_sfx}.kml'
                    if fname in names:
                        kml_text = zf.read(fname).decode('utf-8', errors='replace')
                        out[f's{lead}_{suffix}'] = parse_kml_polygons(kml_text, stride=4)
    except Exception as exc:
        print(f'::warning::CPC seaskmls_latest.zip failed: {exc}')
    return out


def ingest_past30_temp() -> Tuple[bytes, Dict[str, Any]]:
    """Compute observed past-30-day 2m temperature anomaly (°C, 1.0° 181x360) from GFS 1.0° f000 analyses
    minus CPC NMME monthly normal temperature.
    """
    from scipy.io import netcdf_file  # type: ignore[import-not-found]

    now = dt.datetime.now(dt.timezone.utc)
    clim_by_m: Dict[int, np.ndarray] = {}
    anoms: List[np.ndarray] = []

    for off in range(1, 31):
        day = now - dt.timedelta(days=off)
        m = day.month
        if m not in clim_by_m:
            c_url = f'https://ftp.cpc.ncep.noaa.gov/NMME/clim/CFSv2.tmp2m.{m:02d}.mon.clim.nc'
            c_raw = fetch_raw(c_url, timeout=30)
            with netcdf_file(io.BytesIO(c_raw), 'r', mmap=False) as nc:
                c_arr = np.array(nc.variables['clim'].data[0], dtype=np.float32) - 273.15
            c_arr[c_arr > 1e5] = np.nan
            clim_by_m[m] = c_arr

        ymd = day.strftime('%Y%m%d')
        grib_url = f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{ymd}/00/atmos/gfs.t00z.pgrb2.1p00.f000'
        try:
            idx_txt = fetch_text(grib_url + '.idx', timeout=20)
            entries = ig.parse_noaa_idx(idx_txt)
            rec = next((r for r in entries if r['var'] == 'TMP' and r['level'] == '2 m above ground'), None)
            if not rec:
                continue
            raw = ig.http_get_bytes(grib_url, byte_range=(rec['start'], rec['end']), timeout=20, retries=2)
            arr, _ = ig.decode_grib_message(raw)
            if arr.shape == (181, 360):
                anoms.append((arr.astype(np.float32) - 273.15) - clim_by_m[m])
        except Exception:
            continue

    if len(anoms) < 10:
        raise RuntimeError(f'Too few GFS analysis days for past 30d ({len(anoms)})')
    mean_anom = np.clip(np.nanmean(np.stack(anoms, axis=0), axis=0), -15.0, 15.0).astype(np.float32)
    return ig.encode_field_i16_gz([mean_anom], scale=0.1), {
        'days': len(anoms),
        'endDate': (now - dt.timedelta(days=1)).strftime('%Y-%m-%d'),
        'scale': 0.1,
        'source': 'NOAA GFS 1° Analysis vs NMME 1992–2019',
    }


def decode_oisst_anom(nc_path: Path) -> np.ndarray:
    """Decode OISST v2.1 NetCDF-4 `anom` (720x1440, south-to-north) onto 1.0° (181x360, north-to-south)."""
    import h5py  # type: ignore[import-not-found]

    with h5py.File(nc_path, 'r') as fh:
        ds = fh['anom']
        raw = ds[0, 0, :, :].astype(np.float32)
        fill = float(ds.attrs.get('_FillValue', [-999])[0])
        scale = float(ds.attrs.get('scale_factor', [0.01])[0])
        offset = float(ds.attrs.get('add_offset', [0.0])[0])
        lat = fh['lat'][:]

    raw[raw == fill] = np.nan
    anom = raw * scale + offset
    # Ensure north-to-south
    if lat[0] < lat[-1]:
        anom = anom[::-1, :]
    # Block-average 4x4 (720x1440 -> 180x360) ignoring land NaNs, then pad south pole row -> 181x360
    blocks = anom.reshape(180, 4, 360, 4)
    with np.errstate(invalid='ignore'):
        valid = np.isfinite(blocks)
        sums = np.where(valid, blocks, 0.0).sum(axis=(1, 3))
        cnts = valid.sum(axis=(1, 3))
        g180 = np.where(cnts > 0, sums / np.maximum(cnts, 1), np.nan).astype(np.float32)
    out = np.full((181, 360), np.nan, dtype=np.float32)
    out[:180, :] = g180
    out[180, :] = g180[-1, :]
    return out


def compute_iod(sst_1deg: np.ndarray) -> Optional[float]:
    """Compute Indian Ocean Dipole Mode Index (DMI, °C) from 1.0° (181x360) SST anomaly grid.
    West box: 10°S–10°N, 50°E–70°E (rows 80..100, cols 50..70)
    East box: 10°S–0°, 90°E–110°E (rows 90..100, cols 90..110)
    """
    west = float(np.nanmean(sst_1deg[80:101, 50:71]))
    east = float(np.nanmean(sst_1deg[90:101, 90:111]))
    if not (np.isfinite(west) and np.isfinite(east)):
        return None
    return round(west - east, 2)


def _fetch_qbo_30hpa() -> Optional[float]:
    """Fetch tropical (10°S–10°N) zonal-mean zonal wind at 30 hPa (m/s) from latest GEFS 00Z f000."""
    try:
        run_id = ilr.find_latest_gefs_run()
        grib_url, idx_url = ilr.gefs_0p5_url(run_id[:8], 'gec00', 0)
        entries = ig.parse_noaa_idx(ig.http_get_bytes(idx_url, timeout=20, retries=2).decode('utf-8', errors='replace'))
        rec = next((r for r in entries if r['var'] == 'UGRD' and r['level'] == '50 mb'), None)
        if not rec:
            return None
        raw = ig.http_get_bytes(grib_url, byte_range=(rec['start'], rec['end']), timeout=20, retries=2)
        arr, _ = ig.decode_grib_message(raw)
        # 0.5° (361x720): 10°N is row 160, 10°S is row 200
        if arr.shape[0] == 361:
            return round(float(np.nanmean(arr[160:201, :])), 1)
        return round(float(np.nanmean(arr[80:101, :])), 1)
    except Exception:
        return None


def ingest_teleconnections(iod_c: Optional[float] = None) -> Dict[str, Any]:
    """Ingest SAM (AAO), PNA, IOD (DMI), and QBO (30 hPa) teleconnection indices."""
    sam = _parse_cpc_teleconnection_csv('https://ftp.cpc.ncep.noaa.gov/cwlinks/norm.daily.aao.cdas.z700.19790101_current.csv')
    pna = _parse_cpc_teleconnection_csv('https://ftp.cpc.ncep.noaa.gov/cwlinks/norm.daily.pna.cdas.z500.19500101_current.csv')
    qbo = _fetch_qbo_30hpa()
    return {
        'updated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'iod': iod_c,
        'sam': sam[-1] if sam else None,
        'pna': pna[-1] if pna else None,
        'qbo30': qbo,
        'source': 'NOAA CPC, OISST v2.1 & GEFS (50 hPa)',
    }


def ingest_sst_anom() -> Tuple[bytes, Dict[str, Any], np.ndarray]:
    """Fetch latest daily NOAA OISST v2.1 NetCDF-4 anomaly and encode to `.i16.gz`."""
    now = dt.datetime.now(dt.timezone.utc)
    for off in range(1, 7):
        day = now - dt.timedelta(days=off)
        ym = day.strftime('%Y%m')
        ymd = day.strftime('%Y%m%d')
        for suffix in ('', '_preliminary'):
            url = (
                f'https://www.ncei.noaa.gov/data/sea-surface-temperature-optimum-interpolation/'
                f'v2.1/access/avhrr/{ym}/oisst-avhrr-v02r01.{ymd}{suffix}.nc'
            )
            try:
                raw = fetch_raw(url, timeout=45)
            except Exception:
                continue
            with tempfile.NamedTemporaryFile(suffix='.nc') as tmp:
                tmp.write(raw)
                tmp.flush()
                grid = decode_oisst_anom(Path(tmp.name))
            return ig.encode_field_i16_gz([grid], scale=SST_SCALE), {
                'date': day.strftime('%Y-%m-%d'),
                'scale': SST_SCALE,
                'source': 'NOAA OISST v2.1',
            }, grid
    raise RuntimeError('No recent OISST v2.1 daily NetCDF found')


def decode_uncompressed_geotiff(raw: bytes) -> Tuple[np.ndarray, float, float, float, float]:
    """Read an uncompressed little-endian float32 GeoTIFF.

    Returns (data[H, W], lon0, lat0, dx, dy) where (lon0, lat0) is top-left pixel origin.
    """
    if raw[:2] != b'II':
        raise ValueError('Only little-endian TIFF supported')
    ifd_off = struct.unpack_from('<I', raw, 4)[0]
    n_entries = struct.unpack_from('<H', raw, ifd_off)[0]
    tags: Dict[int, Any] = {}
    for i in range(n_entries):
        tag, typ, cnt, val = struct.unpack_from('<HHII', raw, ifd_off + 2 + i * 12)
        if typ == 12:  # DOUBLE
            tags[tag] = struct.unpack_from(f'<{cnt}d', raw, val)
        elif typ == 4 and cnt > 1:  # LONG array
            tags[tag] = struct.unpack_from(f'<{cnt}I', raw, val)
        elif typ == 3 and cnt == 1:  # SHORT
            tags[tag] = val & 0xFFFF
        else:
            tags[tag] = val

    w, h = int(tags[256]), int(tags[257])
    offsets = tags[273]
    counts = tags[279]
    if isinstance(offsets, int):
        offsets, counts = (offsets,), (counts,)
    buf = b''.join(raw[o : o + c] for o, c in zip(offsets, counts))
    arr = np.frombuffer(buf, dtype='<f4', count=w * h).reshape(h, w).copy()
    arr[(arr < -900.0) | ~np.isfinite(arr)] = np.nan

    scale = tags.get(33550, (0.5, 0.5, 0.0))
    tie = tags.get(33922, (0.0, 0.0, 0.0, 0.0, 90.0, 0.0))
    return arr, float(tie[3]), float(tie[4]), float(scale[0]), float(scale[1])


def sample_geotiff_to_1deg(arr: np.ndarray, lon0: float, lat0: float, dx: float, dy: float) -> np.ndarray:
    """Sample a GeoTIFF grid onto 1.0° (181x360, lat 90..-90, lon 0..359)."""
    h, w = arr.shape
    lats = np.linspace(90.0, -90.0, 181)
    lons = np.linspace(0.0, 359.0, 360)
    rows = np.rint((lat0 - lats) / dy).astype(int)
    cols = np.rint(((lons - lon0) % 360.0) / dx).astype(int)
    out = np.full((181, 360), np.nan, dtype=np.float32)
    valid_r = (rows >= 0) & (rows < h)
    valid_c = (cols >= 0) & (cols < w)
    out[np.ix_(valid_r, valid_c)] = arr[np.ix_(rows[valid_r], cols[valid_c])]
    return out


def ingest_soil_anom() -> Tuple[bytes, Dict[str, Any]]:
    """Fetch latest CPC Global Soil Moisture monthly GeoTIFF minus its monthly climatology."""
    months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    now = dt.datetime.now(dt.timezone.utc)
    for back in range(1, 5):
        total_m = now.year * 12 + (now.month - 1) - back
        y, m = total_m // 12, (total_m % 12) + 1
        m_url = f'https://ftp.cpc.ncep.noaa.gov/wd51yf/global_monthly/GeoTIFF/monthly/w30.{y:04d}{m:02d}.tif'
        c_url = f'https://ftp.cpc.ncep.noaa.gov/wd51yf/global_monthly/GeoTIFF/clim/{months[m - 1]}GlobSM.tif'
        try:
            m_raw = fetch_raw(m_url, timeout=30)
            c_raw = fetch_raw(c_url, timeout=30)
        except Exception:
            continue
        m_arr, mlon, mlat, mdx, mdy = decode_uncompressed_geotiff(m_raw)
        c_arr, clon, clat, cdx, cdy = decode_uncompressed_geotiff(c_raw)
        m1 = sample_geotiff_to_1deg(m_arr, mlon, mlat, mdx, mdy)
        c1 = sample_geotiff_to_1deg(c_arr, clon, clat, cdx, cdy)
        anom = np.clip(m1 - c1, -250.0, 250.0).astype(np.float32)
        return ig.encode_field_i16_gz([anom], scale=SOIL_SCALE), {
            'ym': f'{y:04d}-{m:02d}',
            'scale': SOIL_SCALE,
            'source': 'NOAA CPC Soil Moisture',
        }
    raise RuntimeError('No recent CPC Global Soil Moisture GeoTIFF found')


def _fetch_gefs_u10_60n(ymd: str, member: str, step: int) -> Optional[float]:
    """Fetch 10 hPa zonal-mean zonal wind at 60°N (m/s) for one GEFS 00Z member & forecast hour."""
    grib_url, idx_url = ilr.gefs_0p5_url(ymd, member, step)
    try:
        entries = ig.parse_noaa_idx(ig.http_get_bytes(idx_url, timeout=20, retries=2).decode('utf-8', errors='replace'))
        rec = next((r for r in entries if r['var'] == 'UGRD' and r['level'] == '10 mb'), None)
        if not rec:
            return None
        raw = ig.http_get_bytes(grib_url, byte_range=(rec['start'], rec['end']), timeout=20, retries=2)
        arr, _ = ig.decode_grib_message(raw)
        # On 0.5° global (361x720, row 0 = 90°N), 60°N is row 60; on 1.0° (181x360), row 30.
        row = 60 if arr.shape[0] == 361 else int(round((90.0 - 60.0) / (180.0 / (arr.shape[0] - 1))))
        return float(np.nanmean(arr[row, :]))
    except Exception:
        return None


def classify_vortex(u10: float, month: int) -> str:
    if 5 <= month <= 9:
        return 'Summer easterly'
    if u10 < 0.0:
        return 'Major SSW (Reversed)'
    if u10 < 10.0:
        return 'Weak'
    if u10 < 35.0:
        return 'Normal'
    return 'Strong'


def ingest_polar_vortex() -> Dict[str, Any]:
    """Compute 35-day 31-member GEFS Polar Vortex (10 hPa 60°N zonal wind) plume & Major SSW probability."""
    run_id = ilr.find_latest_gefs_run()
    ymd = run_id[:8]
    init_time = dt.datetime.strptime(run_id, '%Y%m%d%H').replace(tzinfo=dt.timezone.utc)
    # Daily steps 0..35 days (every 24h)
    days = list(range(0, 36))
    members = ilr.GEFS_MEMBERS

    # member -> day -> u10
    by_member: Dict[str, Dict[int, float]] = {m: {} for m in members}
    jobs = [(m, d) for m in members for d in days]
    with ThreadPoolExecutor(max_workers=16) as pool:
        futs = {pool.submit(_fetch_gefs_u10_60n, ymd, m, d * 24): (m, d) for m, d in jobs}
        for fut in as_completed(futs):
            m, d = futs[fut]
            val = fut.result()
            if val is not None and np.isfinite(val):
                by_member[m][d] = val

    # Compute per-day quantiles & overall 35-day Major SSW probability (winter only: Oct–Apr)
    points: List[Dict[str, Any]] = []
    for d in days:
        vals = np.array([by_member[m][d] for m in members if d in by_member[m]], dtype=np.float32)
        if len(vals) < 10:
            continue
        p10, p25, p50, p75, p90 = [round(float(x), 1) for x in np.percentile(vals, [10, 25, 50, 75, 90])]
        rev_pct = int(round(100.0 * float(np.mean(vals < 0.0))))
        valid_d = (init_time + dt.timedelta(days=d)).strftime('%Y-%m-%d')
        points.append({
            'day': d,
            'date': valid_d,
            'mean': round(float(np.mean(vals)), 1),
            'p10': p10, 'p25': p25, 'p50': p50, 'p75': p75, 'p90': p90,
            'pctReversed': rev_pct,
        })

    if not points:
        raise RuntimeError('No GEFS 10 hPa UGRD values decoded for Polar Vortex')

    # Probability that any member drops < 0 m/s during days 1..35 (outside summer May–Sep)
    is_summer = 5 <= init_time.month <= 9
    full_members = [m for m in members if len(by_member[m]) >= 20]
    if is_summer or not full_members:
        ssw_chance = 0
    else:
        reversed_members = sum(1 for m in full_members if any(v < 0.0 for d, v in by_member[m].items() if d >= 1))
        ssw_chance = int(round(100.0 * reversed_members / len(full_members)))

    current_u10 = points[0]['p50']
    return {
        'run': run_id,
        'initTime': init_time.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'currentU10': current_u10,
        'status': classify_vortex(current_u10, init_time.month),
        'sswChance35d': ssw_chance,
        'isSummer': is_summer,
        'members': len(full_members),
        'source': 'NOAA GEFS 35-day (10 hPa 60°N)',
        'points': points,
    }


def _parse_cpc_teleconnection_csv(url: str) -> List[Dict[str, Any]]:
    txt = fetch_text(url, timeout=25)
    out: List[Dict[str, Any]] = []
    for row in csv.reader(io.StringIO(txt)):
        if len(row) >= 4 and row[0].strip().isdigit():
            try:
                y, m, d = int(row[0].strip()), int(row[1].strip()), int(row[2].strip())
                v = float(row[3].strip())
                if abs(v) < 20:
                    out.append({'date': f'{y:04d}-{m:02d}-{d:02d}', 'val': round(v, 2)})
            except ValueError:
                pass
    return out[-30:]


def _monthly_means_from_cpc_csv(url: str, min_year: int) -> Dict[str, float]:
    """Fetch a NOAA CPC daily teleconnection CSV and aggregate into {'YYYY-MM': mean}."""
    txt = fetch_text(url, timeout=30)
    buckets: Dict[str, List[float]] = {}
    for row in csv.reader(io.StringIO(txt)):
        if len(row) >= 4 and row[0].strip().isdigit():
            try:
                y, m = int(row[0].strip()), int(row[1].strip())
                if y < min_year:
                    continue
                v = float(row[3].strip())
                if abs(v) < 20:
                    buckets.setdefault(f'{y:04d}-{m:02d}', []).append(v)
            except ValueError:
                pass
    return {ym: round(sum(vs) / len(vs), 2) for ym, vs in sorted(buckets.items()) if vs}


def _monthly_anom_from_nsidc(hemi: str, min_year: int) -> Dict[str, float]:
    """Aggregate NSIDC daily sea-ice extent into monthly mean anomaly (M km² vs 1981-2010)."""
    prefix = 'N' if hemi == 'north' else 'S'
    daily_csv = fetch_text(
        f'https://noaadata.apps.nsidc.org/NOAA/G02135/{hemi}/daily/data/{prefix}_seaice_extent_daily_v4.0.csv',
        timeout=30,
    )
    clim_csv = fetch_text(
        f'https://noaadata.apps.nsidc.org/NOAA/G02135/{hemi}/daily/data/{prefix}_seaice_extent_climatology_1981-2010_v4.0.csv',
        timeout=30,
    )
    clim_by_doy: Dict[int, float] = {}
    for row in csv.reader(io.StringIO(clim_csv)):
        if len(row) >= 3 and row[0].strip().isdigit():
            try:
                clim_by_doy[int(row[0].strip())] = float(row[1].strip())
            except ValueError:
                pass
    buckets: Dict[str, List[float]] = {}
    for row in csv.reader(io.StringIO(daily_csv)):
        if len(row) >= 4 and row[0].strip().isdigit():
            try:
                y, m, d = int(row[0].strip()), int(row[1].strip()), int(row[2].strip())
                if y < min_year:
                    continue
                ext = float(row[3].strip())
                doy = dt.date(y, m, d).timetuple().tm_yday
                if doy in clim_by_doy:
                    buckets.setdefault(f'{y:04d}-{m:02d}', []).append(ext - clim_by_doy[doy])
            except ValueError:
                pass
    return {ym: round(sum(vs) / len(vs), 2) for ym, vs in sorted(buckets.items()) if vs}


ONI_SEASON_TO_MONTH = {
    'DJF': 1, 'JFM': 2, 'FMA': 3, 'MAM': 4, 'AMJ': 5, 'MJJ': 6,
    'JJA': 7, 'JAS': 8, 'ASO': 9, 'SON': 10, 'OND': 11, 'NDJ': 12,
}


def ingest_signal_history(years: int = 35) -> Dict[str, Any]:
    """Build multi-decade monthly history for ENSO (ONI), AO, NAO, PNA, SAM, and sea ice."""
    now = dt.datetime.now(dt.timezone.utc)
    min_year = now.year - years + 1
    series: Dict[str, Dict[str, float]] = {}

    # 1. ONI (ENSO)
    try:
        oni_txt = fetch_text('https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt', timeout=25)
        oni_map: Dict[str, float] = {}
        for ln in oni_txt.splitlines()[1:]:
            parts = ln.split()
            if len(parts) >= 4 and parts[1].isdigit():
                y = int(parts[1])
                m = ONI_SEASON_TO_MONTH.get(parts[0])
                if m and y >= min_year:
                    try:
                        oni_map[f'{y:04d}-{m:02d}'] = round(float(parts[3]), 2)
                    except ValueError:
                        pass
        if oni_map:
            series['oni'] = oni_map
    except Exception as exc:
        print(f'::warning::signal history oni failed: {exc}')

    # 2. CPC daily teleconnection indices -> monthly means
    cpc_urls = {
        'ao': 'https://ftp.cpc.ncep.noaa.gov/cwlinks/norm.daily.ao.cdas.z1000.19500101_current.csv',
        'nao': 'https://ftp.cpc.ncep.noaa.gov/cwlinks/norm.daily.nao.cdas.z500.19500101_current.csv',
        'pna': 'https://ftp.cpc.ncep.noaa.gov/cwlinks/norm.daily.pna.cdas.z500.19500101_current.csv',
        'sam': 'https://ftp.cpc.ncep.noaa.gov/cwlinks/norm.daily.aao.cdas.z700.19790101_current.csv',
    }
    for key, url in cpc_urls.items():
        try:
            vals = _monthly_means_from_cpc_csv(url, min_year)
            if vals:
                series[key] = vals
        except Exception as exc:
            print(f'::warning::signal history {key} failed: {exc}')

    # 3. NSIDC Arctic & Antarctic sea-ice monthly anomalies
    for key, hemi in (('arcticIce', 'north'), ('antarcticIce', 'south')):
        try:
            vals = _monthly_anom_from_nsidc(hemi, min_year)
            if vals:
                series[key] = vals
        except Exception as exc:
            print(f'::warning::signal history {key} failed: {exc}')

    return {
        'updated': now.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'startYear': min_year,
        'endYear': now.year,
        'source': 'NOAA CPC & NSIDC',
        'series': series,
    }


def ingest_ao_nao() -> Dict[str, Any]:
    ao = _parse_cpc_teleconnection_csv('https://ftp.cpc.ncep.noaa.gov/cwlinks/norm.daily.ao.cdas.z1000.19500101_current.csv')
    nao = _parse_cpc_teleconnection_csv('https://ftp.cpc.ncep.noaa.gov/cwlinks/norm.daily.nao.cdas.z500.19500101_current.csv')
    return {
        'updated': dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'ao': ao[-1] if ao else None,
        'nao': nao[-1] if nao else None,
        'aoTrack': ao,
        'naoTrack': nao,
        'source': 'NOAA CPC (CDAS)',
    }


def write_synthetic_signals(out_dir: Path) -> None:
    """Write realistic synthetic signal files for local dev & smoke tests."""
    sdir = out_dir / 'signals'
    sdir.mkdir(parents=True, exist_ok=True)
    now = dt.datetime.now(dt.timezone.utc)

    # 1. ENSO status
    (sdir / 'enso_status.json').write_text(json.dumps({
        'updated': now.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'week': '23DEC2026',
        'nino34Sst': 27.9,
        'nino34Ssta': 1.3,
        'oniSeason': 'SON 2026',
        'oniAnom': 1.1,
        'alertStatus': 'El Niño Advisory',
        'synopsis': 'A strong El Niño is likely through early spring before easing toward neutral.',
        'source': 'NOAA CPC (synthetic)',
    }, indent=2) + '\n', encoding='utf-8')

    # 2. MJO 40-day track spiraling counter-clockwise through phases 4 -> 7
    track = []
    for i in range(40):
        d = (now - dt.timedelta(days=39 - i)).strftime('%Y-%m-%d')
        ang = math.radians(-30.0 + i * 4.2)
        amp = 0.75 + 0.65 * math.sin(i / 14.0)
        r1, r2 = round(amp * math.cos(ang), 3), round(amp * math.sin(ang), 3)
        track.append({'date': d, 'r1': r1, 'r2': r2, 'amp': round(amp, 3), 'phase': romi_phase(r1, r2)})
    (sdir / 'mjo.json').write_text(json.dumps({
        'index': 'ROMI',
        'source': 'NOAA PSL (synthetic)',
        'latest': track[-1],
        'track': track,
    }, indent=2) + '\n', encoding='utf-8')

    # 3. Sea ice & snow
    (sdir / 'seaice.json').write_text(json.dumps({
        'source': 'NSIDC Sea Ice Index v4.0 (synthetic)',
        'arctic': {'date': now.strftime('%Y-%m-%d'), 'extentMkm2': 12.15, 'usualMkm2': 13.05, 'anomMkm2': -0.90},
        'antarctic': {'date': now.strftime('%Y-%m-%d'), 'extentMkm2': 6.40, 'usualMkm2': 7.55, 'anomMkm2': -1.15},
    }, indent=2) + '\n', encoding='utf-8')

    (sdir / 'snow.json').write_text(json.dumps({
        'date': now.strftime('%Y-%m-%d'),
        'nhSnowMkm2': 44.2,
        'source': 'NOAA IMS 24 km (synthetic)',
    }, indent=2) + '\n', encoding='utf-8')

    # 3b. Synthetic Polar Vortex (weakening -> moderate SSW risk) & AO/NAO
    pv_pts = []
    for d in range(36):
        med = round(28.0 - 0.72 * d + 3.0 * math.sin(d / 5.0), 1)
        spr = 2.0 + 0.45 * d
        pv_pts.append({
            'day': d,
            'date': (now + dt.timedelta(days=d)).strftime('%Y-%m-%d'),
            'mean': med,
            'p10': round(med - 1.5 * spr, 1),
            'p25': round(med - 0.7 * spr, 1),
            'p50': med,
            'p75': round(med + 0.7 * spr, 1),
            'p90': round(med + 1.5 * spr, 1),
            'pctReversed': int(max(0, min(100, round((10.0 - med) * 3.0)))),
        })
    (sdir / 'polar_vortex.json').write_text(json.dumps({
        'run': now.strftime('%Y%m%d00'),
        'initTime': now.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'currentU10': pv_pts[0]['p50'],
        'status': classify_vortex(pv_pts[0]['p50'], now.month),
        'sswChance35d': 38,
        'isSummer': 5 <= now.month <= 9,
        'members': 31,
        'source': 'NOAA GEFS 35-day (synthetic)',
        'points': pv_pts,
    }, indent=2) + '\n', encoding='utf-8')

    (sdir / 'ao_nao.json').write_text(json.dumps({
        'updated': now.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'ao': {'date': now.strftime('%Y-%m-%d'), 'val': -0.85},
        'nao': {'date': now.strftime('%Y-%m-%d'), 'val': -0.42},
        'aoTrack': [{'date': (now - dt.timedelta(days=29 - i)).strftime('%Y-%m-%d'), 'val': round(0.4 - i * 0.04, 2)} for i in range(30)],
        'naoTrack': [{'date': (now - dt.timedelta(days=29 - i)).strftime('%Y-%m-%d'), 'val': round(0.2 - i * 0.02, 2)} for i in range(30)],
        'source': 'NOAA CPC (synthetic)',
    }, indent=2) + '\n', encoding='utf-8')

    (sdir / 'teleconnections.json').write_text(json.dumps({
        'updated': now.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'iod': 0.52,
        'sam': {'date': now.strftime('%Y-%m-%d'), 'val': 1.15},
        'pna': {'date': now.strftime('%Y-%m-%d'), 'val': 0.64},
        'qbo30': -14.2,
        'source': 'NOAA CPC, OISST & GEFS (synthetic)',
    }, indent=2) + '\n', encoding='utf-8')

    # 3c. Synthetic 30-year monthly signal history
    hist_start = now.year - 29
    hist_series: Dict[str, Dict[str, float]] = {k: {} for k in ('oni', 'ao', 'nao', 'pna', 'sam', 'arcticIce', 'antarcticIce')}
    for y in range(hist_start, now.year + 1):
        max_m = now.month if y == now.year else 12
        for m in range(1, max_m + 1):
            ym = f'{y:04d}-{m:02d}'
            t = (y - hist_start) + (m - 1) / 12.0
            hist_series['oni'][ym] = round(1.3 * math.sin(t * 1.45) + 0.4 * math.cos(t * 0.6), 2)
            hist_series['ao'][ym] = round(1.1 * math.cos(t * 2.1 + 0.5), 2)
            hist_series['nao'][ym] = round(0.9 * math.sin(t * 1.8 - 0.4), 2)
            hist_series['pna'][ym] = round(0.8 * math.cos(t * 1.6 + 1.1), 2)
            hist_series['sam'][ym] = round(0.4 + 0.7 * math.sin(t * 1.3), 2)
            hist_series['arcticIce'][ym] = round(-0.04 * (y - hist_start) + 0.35 * math.sin(t * 1.1), 2)
            hist_series['antarcticIce'][ym] = round(-0.02 * (y - hist_start) + 0.45 * math.cos(t * 0.9), 2)
    (sdir / 'history.json').write_text(json.dumps({
        'updated': now.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'startYear': hist_start,
        'endYear': now.year,
        'source': 'NOAA CPC & NSIDC (synthetic)',
        'series': hist_series,
    }, separators=(',', ':')) + '\n', encoding='utf-8')

    # 4. SST anomaly & soil moisture anomaly 1.0° grids
    lats = np.linspace(90.0, -90.0, 181, dtype=np.float32)[:, None]
    lons = np.linspace(0.0, 359.0, 360, dtype=np.float32)[None, :]
    sst = (
        2.1 * np.exp(-((lats / 8.0) ** 2)) * np.exp(-(((lons - 225.0) / 40.0) ** 2))
        + 0.7 * np.sin(np.deg2rad(lons * 2.0)) * np.cos(np.deg2rad(lats * 2.0))
    ).astype(np.float32)
    soil = (45.0 * np.cos(np.deg2rad(lons * 3.0 - 40.0)) * np.cos(np.deg2rad(lats * 1.8))).astype(np.float32)
    (sdir / 'sst_anom.i16.gz').write_bytes(ig.encode_field_i16_gz([sst], scale=SST_SCALE))
    (sdir / 'soil_anom.i16.gz').write_bytes(ig.encode_field_i16_gz([soil], scale=SOIL_SCALE))

    # 5. Lightweight synthetic USDM & CPC Weeks 3–4 GeoJSON overlays
    (sdir / 'usdm.geojson').write_text(json.dumps({
        'type': 'FeatureCollection',
        'features': [
            {
                'type': 'Feature',
                'properties': {'DM': 2},
                'geometry': {'type': 'Polygon', 'coordinates': [[[-114, 33], [-104, 33], [-104, 39], [-114, 39], [-114, 33]]]},
            },
            {
                'type': 'Feature',
                'properties': {'DM': 1},
                'geometry': {'type': 'Polygon', 'coordinates': [[[-103, 35], [-96, 35], [-96, 41], [-103, 41], [-103, 35]]]},
            },
        ],
    }) + '\n', encoding='utf-8')

    (sdir / 'cpc_outlooks.json').write_text(json.dumps({
        'source': 'NOAA CPC (synthetic)',
        'updated': now.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'wk34_temp': {
            'type': 'FeatureCollection',
            'features': [{
                'type': 'Feature',
                'properties': {'name': 'Above Normal 55%', 'desc': 'CPC Weeks 3–4 Temperature Outlook'},
                'geometry': {'type': 'Polygon', 'coordinates': [[[-122, 34], [-90, 34], [-90, 47], [-122, 47], [-122, 34]]]},
            }],
        },
        'wk34_precip': {
            'type': 'FeatureCollection',
            'features': [{
                'type': 'Feature',
                'properties': {'name': 'Above Normal 50%', 'desc': 'CPC Weeks 3–4 Precipitation Outlook'},
                'geometry': {'type': 'Polygon', 'coordinates': [[[-100, 29], [-80, 29], [-80, 38], [-100, 38], [-100, 29]]]},
            }],
        },
    }) + '\n', encoding='utf-8')


def run_self_test() -> None:
    import tempfile

    assert romi_phase(-1.0, -0.5) == 1
    assert romi_phase(1.0, 0.5) == 5
    sample_kml = '''<?xml version="1.0" encoding="UTF-8"?>
    <kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark>
      <name>Above 60%</name><Polygon><outerBoundaryIs><LinearRing>
      <coordinates>-100,30,0 -90,30,0 -90,40,0 -100,30,0</coordinates>
      </LinearRing></outerBoundaryIs></Polygon></Placemark></Document></kml>'''
    fc = parse_kml_polygons(sample_kml)
    assert len(fc['features']) == 1 and fc['features'][0]['properties']['name'] == 'Above 60%'

    with tempfile.TemporaryDirectory() as td:
        root = Path(td)
        write_synthetic_signals(root)
        for name in ('enso_status.json', 'mjo.json', 'seaice.json', 'snow.json', 'polar_vortex.json', 'ao_nao.json', 'teleconnections.json', 'history.json', 'usdm.geojson', 'cpc_outlooks.json', 'sst_anom.i16.gz', 'soil_anom.i16.gz'):
            assert (root / 'signals' / name).is_file(), name
    print('ingest_signals self-test passed.')


def carry_forward(prev_url: Optional[str], rel_path: str, dest: Path) -> bool:
    """When an upstream signal fails transiently, preserve the previous live copy so UI cards don't vanish."""
    if not prev_url:
        return False
    try:
        raw = fetch_raw(f'{prev_url.rstrip("/")}/{rel_path}', timeout=20, retries=2)
        if raw.lstrip()[:15].lower().startswith(b'<!doctype') or raw.lstrip()[:5].lower().startswith(b'<html'):
            return False
        dest.write_bytes(raw)
        print(f'carried forward {rel_path} from {prev_url}')
        return True
    except Exception:
        return False


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--out-dir', type=Path, default=Path('data'))
    ap.add_argument('--prev-url', default=None, help='Base URL of previous live deploy for carry-forward on transient failures')
    ap.add_argument('--synthetic-out', type=Path, default=None)
    ap.add_argument('--self-test', action='store_true')
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return

    if args.synthetic_out:
        write_synthetic_signals(args.synthetic_out)
        print(f'Wrote synthetic signals to {args.synthetic_out}/signals')
        return

    sdir = args.out_dir / 'signals'
    sdir.mkdir(parents=True, exist_ok=True)
    tasks = [
        ('enso_status.json', ingest_enso_status),
        ('mjo.json', ingest_mjo),
        ('polar_vortex.json', ingest_polar_vortex),
        ('ao_nao.json', ingest_ao_nao),
        ('seaice.json', ingest_seaice),
        ('snow.json', ingest_snow),
        ('history.json', ingest_signal_history),
        ('usdm.geojson', ingest_usdm),
        ('cpc_outlooks.json', ingest_cpc_outlooks),
    ]
    for fname, fn in tasks:
        try:
            payload = fn()
            (sdir / fname).write_text(json.dumps(payload) + '\n', encoding='utf-8')
            print(f'wrote {fname}')
        except Exception as exc:
            print(f'::warning::signal {fname} failed: {exc}')
            carry_forward(args.prev_url, f'signals/{fname}', sdir / fname)

    iod_c: Optional[float] = None
    try:
        grid_bytes, meta, sst_grid = ingest_sst_anom()
        (sdir / 'sst_anom.i16.gz').write_bytes(grid_bytes)
        (sdir / 'sst_meta.json').write_text(json.dumps(meta, indent=2) + '\n', encoding='utf-8')
        iod_c = compute_iod(sst_grid)
        print(f'wrote sst_anom.i16.gz ({meta}, IOD={iod_c})')
    except Exception as exc:
        print(f'::warning::signal sst_anom.i16.gz failed: {exc}')
        carry_forward(args.prev_url, 'signals/sst_anom.i16.gz', sdir / 'sst_anom.i16.gz')
        carry_forward(args.prev_url, 'signals/sst_meta.json', sdir / 'sst_meta.json')

    try:
        tc = ingest_teleconnections(iod_c=iod_c)
        (sdir / 'teleconnections.json').write_text(json.dumps(tc) + '\n', encoding='utf-8')
        print(f'wrote teleconnections.json ({tc})')
    except Exception as exc:
        print(f'::warning::signal teleconnections.json failed: {exc}')
        carry_forward(args.prev_url, 'signals/teleconnections.json', sdir / 'teleconnections.json')

    for gname, mname, fn in [
        ('soil_anom.i16.gz', 'soil_meta.json', ingest_soil_anom),
        ('past30_temp.i16.gz', 'past30_meta.json', ingest_past30_temp),
    ]:
        try:
            grid_bytes, meta = fn()
            (sdir / gname).write_bytes(grid_bytes)
            (sdir / mname).write_text(json.dumps(meta, indent=2) + '\n', encoding='utf-8')
            print(f'wrote {gname} ({meta})')
        except Exception as exc:
            print(f'::warning::signal {gname} failed: {exc}')
            carry_forward(args.prev_url, f'signals/{gname}', sdir / gname)
            carry_forward(args.prev_url, f'signals/{mname}', sdir / mname)


if __name__ == '__main__':
    main()
