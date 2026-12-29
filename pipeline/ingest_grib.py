"""
Standalone cloud GRIB2 -> `.i16.gz` ingester for Cloudflare Pages or R2.

Pulls only the required variables, mostly via HTTP byte-range requests from free AWS Open Data buckets:
  - GFS   0.25 deg GLOBAL : s3://noaa-gfs-bdp-pds       (hourly 0-24h, 3-hourly 27-240h)
  - ECMWF 0.25 deg GLOBAL : s3://ecmwf-forecasts      (IFS oper 00/12z, 3-hourly 0-144h, 6-hourly 150-360h)
  - AIFS  0.25 deg GLOBAL : s3://ecmwf-forecasts      (ECMWF's AI model, 00/06/12/18z, 6-hourly 0-360h)
  - HRRR  3 km     CONUS  : s3://noaa-hrrr-bdp-pds      (hourly 0-18h, or 0-48h with --hrrr-max-hour 48)
  - NBM   2.5 km   CONUS  : s3://noaa-nbm-grib2-pds     (00/06/12/18z, hourly 1-36h, 3-hourly to 192h, 6-hourly to 264h)
  - HRDPS 2.5 km   Canada : dd.weather.gc.ca           (00/06/12/18z, hourly 0-48h), one file per variable
  - ICON-EU 7 km   Europe : opendata.dwd.de            (00/06/12/18z, hourly 0-48h, 3-hourly to 120h), one file per variable
  - WAVE  0.25 deg oceans : s3://noaa-gfs-bdp-pds       (GFS-Wave, 00/06/12/18z, 3-hourly 0-168h; water temperature from GFS)
  - AERO  0.25 deg GLOBAL : s3://noaa-gefs-pds          (GEFS-Aerosols, 00/06/12/18z, 3-hourly 0-120h)
  - OUTLOOK 0.25 deg GLOBAL: s3://noaa-gefs-pds, s3://noaa-gfs-bdp-pds (chance of rain from the 31 members of GEFS, UV index
    and temperature against the 30-year mean from GFS, 00/06/12/18z, 6-hourly 0-240h)

No weather API keys are required. Only R2 credentials are needed when uploading directly to R2:
    R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET (default: the-weather-probably)

Usage:
    python pipeline/ingest_grib.py --self-test
    python pipeline/ingest_grib.py --model gfs --discover-only
    python pipeline/ingest_grib.py --model ecmwf --discover-only
    python pipeline/ingest_grib.py --model hrrr --discover-only
    python pipeline/ingest_grib.py --model gfs --keep-runs 2
    python pipeline/ingest_grib.py --check gfs,ecmwf,hrrr,aifs,nbm,hrdps,icon,wave,aero,outlook --check-url 'https://theweatherprobably-{model}.pages.dev'

Each run is stored three ways (see the README for the layout):
    <layer>/<HHH>.i16.gz         one hour, whole grid, full detail
    half/<layer>/<HHH>.i16.gz    one hour, whole grid, every second grid point
    points/<row>_<col>.i16.gz    every hour and layer (MAP_ONLY_LAYERS aside) for one small block of cells (only with
                                 --out-dir)
"""

from __future__ import annotations

import argparse
import concurrent.futures
import gzip
import json
import logging
import math
import os
import random
import re
import struct
import sys
import urllib.error
import urllib.request
import zlib
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Sequence, Set, Tuple

MISSING = -32768
# Raise when the published files change shape: the live run is then republished even if it is not older
FORMAT = 2
# Cells per side of a place file. Files overlap by one row and column, so any location needs exactly one file.
POINT_BLOCK = 16
# These have about twice as many cells as HRRR: bigger blocks keep them well under the 20,000 files Pages allows
POINT_BLOCKS = {'nbm': 20, 'hrdps': 20}
# Rows of place files that are written together. Only their part of the run is unpacked at a time.
BAND_BLOCKS = 8
# Cloudflare may refuse uploads (its free plan has monthly limits, and which of them count uploads is not documented).
# A refused model waits before its next try, and for a day after any refusal these models are only taken this many hours
# apart. The workflow records a refusal as a small cache entry named after REFUSED_KEY and the model.
REFUSED_KEY = 'deploy-refused-'
REFUSED_WAIT_H = 4
SLOW_FOR_H = 24
SLOW_RUN_GAP_H = {'hrrr': 4}
# The most GFS reports. HRRR goes on to 90 km, which triples the size of its files and tells nobody anything.
MAX_VISIBILITY_KM = 24.0
USER_AGENT = 'TheWeatherProbably-Ingest/1.0 (+https://github.com)'

LAYER_SPECS: Dict[str, Dict[str, Any]] = {
    'temp2m': {'unit': 'C', 'scale': 0.05, 'title': 'Temperature (2 m)'},
    'dew2m': {'unit': 'C', 'scale': 0.05, 'title': 'Dew point (2 m)'},
    'feels': {'unit': 'C', 'scale': 0.05, 'title': 'Feels like (apparent temperature)'},
    'wind10m': {'unit': 'm/s', 'scale': 0.05, 'vector': True, 'title': 'Wind (10 m)'},
    'wind80m': {'unit': 'm/s', 'scale': 0.05, 'vector': True, 'title': 'Wind (80 m)'},
    'wind100m': {'unit': 'm/s', 'scale': 0.05, 'vector': True, 'title': 'Wind (100 m)'},
    'gust': {'unit': 'm/s', 'scale': 0.05, 'title': 'Wind gusts'},
    'precip': {'unit': 'mm/h', 'scale': 0.01, 'title': 'Precipitation'},
    'raintotal': {'unit': 'mm', 'scale': 0.05, 'title': 'Precipitation since the start of the run'},
    'snowtotal': {'unit': 'cm', 'scale': 0.05, 'title': 'Snowfall since the start of the run'},
    'snowdepth': {'unit': 'cm', 'scale': 0.2, 'title': 'Snow depth'},
    'radar': {'unit': 'dBZ', 'scale': 0.1, 'title': 'Radar (composite reflectivity)'},
    'cloud': {'unit': '%', 'scale': 0.1, 'title': 'Cloud cover'},
    'lowcloud': {'unit': '%', 'scale': 0.5, 'title': 'Low clouds'},
    'midcloud': {'unit': '%', 'scale': 0.5, 'title': 'Middle clouds'},
    'highcloud': {'unit': '%', 'scale': 0.5, 'title': 'High clouds'},
    'visibility': {'unit': 'km', 'scale': 0.05, 'title': 'Visibility (surface)'},
    'cape': {'unit': 'J/kg', 'scale': 5.0, 'title': 'Storm energy (most unstable CAPE)'},
    'lightning': {'unit': 'flashes/km2/5min', 'scale': 0.01, 'title': 'Lightning (highest flash rate of the last hour)'},
    'hail': {'unit': 'cm', 'scale': 0.01, 'title': 'Hail size at the ground (largest of the last hour)'},
    'smoke': {'unit': 'ug/m3', 'scale': 0.5, 'title': 'Smoke near the ground (8 m)'},
    'rain15': {'unit': 'mm/h', 'scale': 0.02, 'title': 'Precipitation, mean of the last 15 minutes'},
    'solar': {'unit': 'W/m2', 'scale': 1.0, 'title': 'Solar radiation (surface)'},
    'pressure': {'unit': 'hPa', 'scale': 0.1, 'offset': 1000.0, 'title': 'Pressure (sea level)'},
    'wx': {'unit': '', 'scale': 1.0, 'categorical': True, 'title': 'Weather'},
    'wave': {'unit': 'm', 'scale': 0.01, 'title': 'Significant wave height'},
    'waveperiod': {'unit': 's', 'scale': 0.05, 'title': 'Primary wave period'},
    'wavedir': {'unit': '', 'scale': 0.001, 'vector': True, 'title': 'Primary wave direction (unit vector)'},
    'swell': {'unit': 'm', 'scale': 0.01, 'title': 'Primary swell height'},
    'swellperiod': {'unit': 's', 'scale': 0.05, 'title': 'Primary swell period'},
    'swelldir': {'unit': '', 'scale': 0.001, 'vector': True, 'title': 'Primary swell direction (unit vector)'},
    'seatemp': {'unit': 'C', 'scale': 0.05, 'title': 'Water temperature (surface)'},
    'pm25': {'unit': 'ug/m3', 'scale': 0.1, 'title': 'Fine particles (PM2.5)'},
    'pm10': {'unit': 'ug/m3', 'scale': 0.2, 'title': 'Particles (PM10)'},
    'dust': {'unit': 'ug/m3', 'scale': 0.2, 'title': 'Dust (up to 10 micrometres)'},
    'pop': {'unit': '%', 'scale': 1.0, 'title': 'Chance of rain or snow in the last 6 hours'},
    'uv': {'unit': '', 'scale': 0.1, 'title': 'UV index (highest of the last 6 hours)'},
    'uvbase': {'unit': '', 'scale': 0.05, 'title': 'UV index if the sun were overhead, mean of the last 6 hours'},
    'anomaly': {'unit': 'C', 'scale': 0.05, 'title': 'Temperature against the mean of 1990-2019'},
}

# Data sets with layers no weather model has. The app always takes these layers from them.
EXTRA_TITLES = {'wave': 'GFS-Wave', 'aero': 'GEFS-Aerosols', 'outlook': 'GEFS & GFS'}
# Only in the place files: the map has no use for them
POINT_ONLY_LAYERS = {'wavedir', 'swellperiod', 'swelldir', 'rain15', 'uvbase'}
# HRRR's rain in steps of 15 minutes is taken this many hours ahead: a run is up to four hours old when it is replaced
QUARTERS_TO_H = 8
# Sea water doesn't get colder than this (C): anything below is ice
SEA_FREEZING_C = -2.0

# Left out of the place files, which every tap on the map downloads whole
MAP_ONLY_LAYERS = {
    'wind80m', 'wind100m', 'raintotal', 'snowtotal', 'snowdepth', 'lowcloud', 'midcloud', 'highcloud', 'visibility', 'cape',
    'lightning', 'hail', 'smoke', 'uv',
}

GEFS_MEMBERS = ['gec00'] + [f'gep{i:02d}' for i in range(1, 31)]
# From this much (mm in 6 hours) a member counts as wet. Models drizzle too often: over the US this gives nearly the same
# chances as NBM's, which are corrected with observations for 0.254 mm (checked on 2026-12-28: correlation 0.92 to 0.95).
WET_MEMBER_MM = 0.5
# Means of ERA5 for 1990-2019 by day of the year and hour (0, 6, 12, 18), smoothed over the days around each
CLIMATE_URL = 'https://storage.googleapis.com/weatherbench2/datasets/era5-hourly-climatology/1990-2019_6h_1440x721.zarr'
ERA5_URL = 'https://storage.googleapis.com/weatherbench2/datasets/era5/1959-2023_01_10-wb13-6h-1440x721.zarr'
# C per metre
LAPSE_RATE = 0.0065

HRRR_GRID: Dict[str, Any] = {
    'type': 'lcc',
    'lat1': 38.5,
    'lat2': 38.5,
    'lat0': 38.5,
    'lon0': 262.5,
    'R': 6371229,
    'dx': 3000.0,
    'dy': 3000.0,
    'nx': 1799,
    'ny': 1059,
    'x0': -2697520.143,
    'y0': 1586693.847,
}

# y0 is the northernmost row, as in HRRR_GRID; the files start at 19.229 N 233.7234 E and run north
NBM_GRID: Dict[str, Any] = {
    'type': 'lcc',
    'lat1': 25.0,
    'lat2': 25.0,
    'lat0': 25.0,
    'lon0': 265.0,
    'R': 6371200,
    'dx': 2539.703,
    'dy': 2539.703,
    'nx': 2345,
    'ny': 1597,
    'x0': -3271151.606,
    'y0': 3789572.255,
}
# Rotated lat/lon: x0 and y0 are the first column and the northernmost row in the rotated system, whose 0, 0 is at lat0, lon0
HRDPS_GRID: Dict[str, Any] = {
    'type': 'rll',
    'lat0': 53.91148,
    'lon0': -114.694858,
    'x0': -14.82122,
    'y0': 16.699999,
    'step': 0.0225,
    'nx': 2540,
    'ny': 1290,
}
# ICON-EU comes on a mesh of triangles about 6.5 km wide and is put on this grid
ICON_GRID: Dict[str, Any] = {'type': 'll', 'lon0': -23.5, 'lat0': 70.5, 'step': 0.0625, 'nx': 1377, 'ny': 657}
# Grid points further than this from the nearest triangle are outside the model
ICON_MAX_GAP_DEG = 0.1
# NBM's "no data"
NBM_MISSING = 9999.0
# The last step whose rain is taken from hourly amounts; later ones share the 6-hour amounts
NBM_HOURLY_TO = 36


# ---------------------------------------------------------------------------
# HTTP helpers (stdlib)
# ---------------------------------------------------------------------------

ECMWF_S3_PREFIX = 'https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com/'
ECMWF_CDN_PREFIX = 'https://data.ecmwf.int/forecasts/'


def http_get_bytes(
    url: str,
    byte_range: Optional[Tuple[int, Optional[int]]] = None,
    timeout: int = 30,
    retries: int = 8,
) -> bytes:
    last_err: Optional[Exception] = None
    last_url = url
    is_ecmwf_s3 = url.startswith(ECMWF_S3_PREFIX)
    ecmwf_cdn_url = ECMWF_CDN_PREFIX + url[len(ECMWF_S3_PREFIX):] if is_ecmwf_s3 else url
    for attempt in range(retries):
        # ECMWF's S3 bucket turns away many requests (503 SlowDown), and data.ecmwf.int drops connections under load;
        # alternate between both hosts across retries instead of sticking to one
        target_url = ecmwf_cdn_url if (is_ecmwf_s3 and attempt % 2 == 1) else url
        last_url = target_url
        req = urllib.request.Request(target_url, headers={'User-Agent': USER_AGENT})
        if byte_range is not None:
            start, end = byte_range
            if end is None:
                req.add_header('Range', f'bytes={start}-')
            else:
                req.add_header('Range', f'bytes={start}-{end}')
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise
            last_err = exc
        except Exception as exc:
            last_err = exc
        if attempt == 0 and is_ecmwf_s3:
            continue
        if attempt + 1 < retries:
            import time
            delay = min(15.0, 1.5 * (2 ** attempt)) + random.uniform(0.0, 1.0)
            time.sleep(delay)
    raise RuntimeError(f'Failed GET {last_url} (range={byte_range}): {last_err}') from last_err


def url_exists(url: str, timeout: int = 12) -> bool:
    req = urllib.request.Request(url, method='HEAD', headers={'User-Agent': USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return 200 <= resp.status < 300
    except urllib.error.HTTPError as exc:
        if exc.code in (403, 405):
            try:
                http_get_bytes(url, byte_range=(0, 0), timeout=timeout, retries=1)
                return True
            except Exception:
                return False
        return False
    except Exception:
        return False


# ---------------------------------------------------------------------------
# Exact `.i16.gz` encoder (matches src/weather/fieldData.ts decodeField)
# ---------------------------------------------------------------------------

def _encode_component_stdlib(rows: Sequence[Sequence[float]], scale: float, offset: float, allow_delta: bool) -> bytes:
    ny = len(rows)
    nx = len(rows[0]) if ny else 0
    flags = bytearray(ny)
    payload = bytearray(2 * ny * nx)
    pack_into = struct.pack_into
    for r in range(ny):
        row = rows[r]
        quant = [0] * nx
        has_missing = False
        for c in range(nx):
            v = row[c]
            if not math.isfinite(v):
                quant[c] = MISSING
                has_missing = True
            else:
                q = int(round((v - offset) / scale))
                if q > 32767:
                    q = 32767
                elif q < -32767:
                    q = -32767
                quant[c] = q

        use_delta = allow_delta and not has_missing
        if use_delta:
            prev = 0
            deltas = [0] * nx
            for c in range(nx):
                d = quant[c] - prev
                if d < -32767 or d > 32767:
                    use_delta = False
                    break
                deltas[c] = d
                prev = quant[c]

        base = r * nx * 2
        if use_delta:
            flags[r] = 0
            for c in range(nx):
                pack_into('<h', payload, base + c * 2, deltas[c])
        else:
            flags[r] = 1
            for c in range(nx):
                pack_into('<h', payload, base + c * 2, quant[c])
    return bytes(flags) + bytes(payload)


def quantize(arr: Any, scale: float, offset: float = 0.0) -> Any:
    """Round to int16 steps of `scale` from `offset`; non-finite values become MISSING."""
    import numpy as np

    a = np.asarray(arr, dtype=np.float64)
    finite = np.isfinite(a)
    scaled = np.zeros_like(a)
    scaled[finite] = np.rint((a[finite] - offset) / scale)
    scaled = np.clip(scaled, -32767, 32767)
    q = np.full(a.shape, MISSING, dtype=np.int16)
    q[finite] = scaled[finite].astype(np.int16)
    return q


def encode_quantized(components: Sequence[Any], allow_delta: bool = True) -> bytes:
    """Encode 1 (scalar) or 2 (vector [u, v]) quantized int16 grids (row 0 north) into `.i16.gz` bytes."""
    import numpy as np

    chunks: List[bytes] = []
    for q in components:
        ny, nx = q.shape
        if allow_delta:
            # Row qualifies for delta encoding iff no MISSING and all diffs fit in [-32767, 32767]
            has_miss = np.any(q == MISSING, axis=1)
            q32 = q.astype(np.int32)
            deltas = np.empty_like(q32)
            deltas[:, 0] = q32[:, 0]
            if nx > 1:
                deltas[:, 1:] = q32[:, 1:] - q32[:, :-1]
            diff_ok = (deltas.min(axis=1) >= -32767) & (deltas.max(axis=1) <= 32767)
            use_delta = (~has_miss) & diff_ok
            flags = np.where(use_delta, 0, 1).astype(np.uint8)
            out = q.copy()
            if np.any(use_delta):
                out[use_delta] = deltas[use_delta].astype(np.int16)
        else:
            flags = np.ones(ny, dtype=np.uint8)
            out = q
        chunks.append(flags.tobytes() + out.astype('<i2', copy=False).tobytes())
    return gzip.compress(b''.join(chunks), compresslevel=6)


def encode_field_i16_gz(
    arrays: Sequence[Any],
    scale: float,
    offset: float = 0.0,
    allow_delta: bool = True,
) -> bytes:
    """Quantize and encode 1 or 2 2D arrays."""
    return encode_quantized([quantize(a, scale, offset) for a in arrays], allow_delta)


def half_grid(grid: Dict[str, Any]) -> Dict[str, Any]:
    """Grid made of every second row and column, so its points are a subset of the full grid's."""
    out = {**grid, 'nx': (grid['nx'] + 1) // 2, 'ny': (grid['ny'] + 1) // 2}
    for key in ('step', 'dx', 'dy'):
        if key in out:
            out[key] = out[key] * 2
    return out


def grid_wraps(grid: Dict[str, Any]) -> bool:
    return grid['type'] == 'll' and abs(grid['nx'] * grid['step'] - 360.0) < grid['step'] * 0.5


def point_block_counts(grid: Dict[str, Any], block: int = POINT_BLOCK) -> Tuple[int, int]:
    """(rows, cols) of place files. A global grid wraps, so its last column of cells joins the first."""
    cells_x = grid['nx'] if grid_wraps(grid) else grid['nx'] - 1
    return -(-(grid['ny'] - 1) // block), -(-cells_x // block)


def encode_point_block(stacks: Sequence[Any], row: int, col: int, wraps: bool, block: int = POINT_BLOCK) -> bytes:
    """
    Encode every hour of every component for one block of cells.

    `stacks` holds one int16 array (hours, ny, nx) per component. The result is their (hours, block + 1,
    block + 1) cut-outs in order, each row stored as differences that wrap around at 16 bits (so MISSING needs no special case).
    """
    import numpy as np

    size = block + 1
    r0, c0 = row * block, col * block
    chunks: List[bytes] = []
    for stack in stacks:
        nt, ny, nx = stack.shape
        cols = np.arange(c0, c0 + size)
        cols = cols % nx if wraps else cols[cols < nx]
        cut = stack[:, r0:min(r0 + size, ny)][:, :, cols]
        square = np.full((nt, size, size), MISSING, dtype=np.int16)
        square[:, :cut.shape[1], :cut.shape[2]] = cut
        bits = square.view(np.uint16)
        deltas = bits.copy()
        deltas[:, :, 1:] = bits[:, :, 1:] - bits[:, :, :-1]
        chunks.append(deltas.astype('<u2', copy=False).tobytes())
    return gzip.compress(b''.join(chunks), compresslevel=6)


def pack_bands(q: Any, block: int = POINT_BLOCK) -> List[bytes]:
    """
    Compress an int16 grid in bands of BAND_BLOCKS place files, which overlap by one row as the files do.

    Place files need every hour at once, and a whole NBM run takes about 8 GB unpacked: too much for GitHub's machines.
    """
    import numpy as np

    height = BAND_BLOCKS * block
    bits = q.view(np.uint16)
    deltas = bits.copy()
    deltas[:, 1:] = bits[:, 1:] - bits[:, :-1]
    return [zlib.compress(deltas[r:r + height + 1].tobytes(), 1) for r in range(0, q.shape[0] - 1, height)]


def unpack_band(packed: bytes, nx: int) -> Any:
    import numpy as np

    deltas = np.frombuffer(zlib.decompress(packed), np.uint16).reshape(-1, nx)
    return np.cumsum(deltas, axis=1, dtype=np.uint16).view(np.int16)


def write_point_files(
    layer_grids: Dict[str, List[List[List[bytes]]]],
    grid: Dict[str, Any],
    write: Callable[[str, bytes], None],
    block: int = POINT_BLOCK,
) -> int:
    """
    Write `points/<row>_<col>.i16.gz` for the whole run; returns the number of files.

    `layer_grids` holds, for each layer and hour, the `pack_bands` result of every component.
    """
    import numpy as np

    series = [[hour[comp] for hour in hours] for hours in layer_grids.values() for comp in range(len(hours[0]))]
    rows, cols = point_block_counts(grid, block)
    wraps = grid_wraps(grid)

    # zlib releases the GIL, so threads do run in parallel here
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 2)) as pool:
        for band, first in enumerate(range(0, rows, BAND_BLOCKS)):
            stacks = list(pool.map(
                lambda hours: np.stack([unpack_band(bands[band], grid['nx']) for bands in hours]), series))

            def one(rc: Tuple[int, int]) -> None:
                write(f'points/{rc[0]}_{rc[1]}.i16.gz', encode_point_block(stacks, rc[0] - first, rc[1], wraps, block))

            for _ in pool.map(one, [(r, c) for r in range(first, min(first + BAND_BLOCKS, rows)) for c in range(cols)]):
                pass
    return rows * cols


def decode_field_i16_gz_stdlib(blob: bytes, nx: int, ny: int, scale: float, offset: float = 0.0, vector: bool = False):
    """Reference decoder mirroring src/weather/fieldData.ts decodeField() for self-testing."""
    raw = gzip.decompress(blob)
    comps = 2 if vector else 1
    out = []
    pos = 0
    for _ in range(comps):
        flags = raw[pos:pos + ny]
        pos += ny
        vals = []
        for r in range(ny):
            delta = flags[r] == 0
            acc = 0
            row = []
            base = pos + r * nx * 2
            for c in range(nx):
                (q,) = struct.unpack_from('<h', raw, base + c * 2)
                if q == MISSING:
                    row.append(float('nan'))
                    continue
                acc = (acc + q) if delta else q
                row.append(acc * scale + offset)
            vals.append(row)
        pos += ny * nx * 2
        out.append(vals)
    return out


# ---------------------------------------------------------------------------
# Index parsers & AWS Open Data discovery
# ---------------------------------------------------------------------------

def gfs_steps() -> List[int]:
    return list(range(0, 25, 1)) + list(range(27, 241, 3))


def ecmwf_steps(stream: str = 'oper') -> List[int]:
    if stream == 'oper':
        return list(range(0, 145, 3)) + list(range(150, 361, 6))
    return list(range(0, 145, 3))


def hrrr_steps(max_hour: int = 18) -> List[int]:
    return list(range(0, max_hour + 1))


def aifs_steps() -> List[int]:
    return list(range(0, 361, 6))


def nbm_steps() -> List[int]:
    return list(range(1, NBM_HOURLY_TO + 1)) + list(range(NBM_HOURLY_TO + 3, 193, 3)) + list(range(198, 265, 6))


def wave_steps() -> List[int]:
    return list(range(0, 169, 3))


def aero_steps() -> List[int]:
    return list(range(0, 121, 3))


def outlook_steps() -> List[int]:
    return list(range(0, 241, 6))


def extra_steps(model: str) -> List[int]:
    return {'wave': wave_steps, 'aero': aero_steps, 'outlook': outlook_steps}[model]()


def nbm_amount_window(step: int) -> Tuple[int, int]:
    """(first, last) hour of the rain and snow amount that covers `step`. It is in the file of its last hour."""
    if step <= NBM_HOURLY_TO:
        return step - 1, step
    end = -(-step // 6) * 6
    return end - 6, end


def parse_noaa_idx(text: str) -> List[Dict[str, Any]]:
    """Parse a NOAA GRIB2 `.idx` file into records with exact byte ranges."""
    raw_entries: List[Tuple[int, str, str, str, str]] = []
    for line in text.splitlines():
        parts = line.split(':')
        if len(parts) < 6:
            continue
        try:
            offset = int(parts[1])
        except ValueError:
            continue
        raw_entries.append((offset, parts[3], parts[4], parts[5], ':'.join(parts[6:]).strip(':')))

    out: List[Dict[str, Any]] = []
    for i, (start, var, level, fcst, extra) in enumerate(raw_entries):
        end = raw_entries[i + 1][0] - 1 if i + 1 < len(raw_entries) else None
        out.append({
            'var': var,
            'level': level,
            'fcst': fcst,
            # Which probability, percentile or spread a message holds; empty for the forecast itself
            'extra': extra,
            'start': start,
            'end': end,
            'length': (end - start + 1) if end is not None else 0,
        })
    return out


def match_noaa_records(entries: Sequence[Dict[str, Any]], model: str) -> Dict[str, Dict[str, Any]]:
    """Select the required variables from a GFS or HRRR `.idx` listing."""
    pressure_var = 'MSLMA' if model == 'hrrr' else 'PRMSL'
    want: Dict[str, Tuple[str, str]] = {
        'temp2m': ('TMP', '2 m above ground'),
        'dew2m': ('DPT', '2 m above ground'),
        'u10': ('UGRD', '10 m above ground'),
        'v10': ('VGRD', '10 m above ground'),
        'gust': ('GUST', 'surface'),
        'prate': ('PRATE', 'surface'),
        'radar': ('REFC', 'entire atmosphere'),
        'cloud': ('TCDC', 'entire atmosphere'),
        'lowcloud': ('LCDC', 'low cloud layer'),
        'midcloud': ('MCDC', 'middle cloud layer'),
        'highcloud': ('HCDC', 'high cloud layer'),
        'visibility': ('VIS', 'surface'),
        # The most unstable air in the lowest 255 hPa, which is the closest to what ECMWF publishes
        'cape': ('CAPE', '255-0 mb above ground'),
        'solar': ('DSWRF', 'surface'),
        'pressure': (pressure_var, 'mean sea level'),
        'crain': ('CRAIN', 'surface'),
        'csnow': ('CSNOW', 'surface'),
        'cfrzr': ('CFRZR', 'surface'),
        'cicep': ('CICEP', 'surface'),
        'snod': ('SNOD', 'surface'),
        'apcp': ('APCP', 'surface'),
        'asnow': ('ASNOW', 'surface'),
    }
    since_start = {'apcp', 'asnow'}
    # HRRR has no wind at 100 m
    for height in (80,) if model == 'hrrr' else (80, 100):
        want[f'u{height}'] = ('UGRD', f'{height} m above ground')
        want[f'v{height}'] = ('VGRD', f'{height} m above ground')
    if model == 'hrrr':
        # NOAA's post-processor (UPP) calls these the hourly maxima of lightning threat 3, which is in flashes per km2
        # and 5 minutes, and of HAILCAST's hail size at the ground. The other HAIL levels count soft graupel too.
        want['lightning'] = ('LTNG', 'entire atmosphere')
        want['hail'] = ('HAIL', 'surface')
        want['smoke'] = ('MASSDEN', '8 m above ground')

    def score(rec: Dict[str, Any]) -> int:
        f = rec['fcst'].lower()
        # Prefer instantaneous snapshots over time-averaged/accumulated messages
        if ' ave ' in f or f.endswith('ave fcst'):
            return 2
        if ' acc ' in f or f.endswith('acc fcst'):
            return 3
        return 1

    matched: Dict[str, Tuple[int, Dict[str, Any]]] = {}
    for rec in entries:
        for key, (var, lvl) in want.items():
            if rec['var'] == var and rec['level'] == lvl:
                # Also published for the last few hours only
                if key in since_start and not rec['fcst'].startswith('0-'):
                    continue
                sc = score(rec)
                prev = matched.get(key)
                if prev is None or sc < prev[0]:
                    matched[key] = (sc, rec)
    return {k: v[1] for k, v in matched.items()}


def match_quarter_records(entries: Sequence[Dict[str, Any]]) -> Dict[int, Dict[str, Any]]:
    """HRRR's precipitation amounts over 15 minutes, by the minute (from the start of the run) at which each ends."""
    out: Dict[int, Dict[str, Any]] = {}
    for rec in entries:
        period = re.match(r'(\d+)-(\d+) min acc', rec['fcst'])
        if rec['var'] == 'APCP' and period and int(period[2]) - int(period[1]) == 15:
            out[int(period[2])] = rec
    return out


NBM_FIELDS = {
    ('TMP', '2 m above ground'): 'temp2m',
    ('DPT', '2 m above ground'): 'dew2m',
    ('WIND', '10 m above ground'): 'speed10',
    ('WDIR', '10 m above ground'): 'dir10',
    ('WIND', '80 m above ground'): 'speed80',
    ('WDIR', '80 m above ground'): 'dir80',
    ('GUST', '10 m above ground'): 'gust',
    ('TCDC', 'surface'): 'cloud',
    ('VIS', 'surface'): 'visibility',
    ('CAPE', 'surface'): 'cape',
    ('DSWRF', 'surface'): 'solar',
    ('SNOD', 'surface'): 'snod',
}
# Chance (%) of each kind of precipitation, by the start of its description
NBM_TYPES = {'prob >=1 <2': 'prain', 'prob >=3 <4': 'pfrzr', 'prob >=5 <7': 'psnow', 'prob >=8 <9': 'picep'}


def match_nbm_records(entries: Sequence[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    matched: Dict[str, Dict[str, Any]] = {}
    storm_hours = math.inf
    for rec in entries:
        if not rec['extra']:
            key = NBM_FIELDS.get((rec['var'], rec['level']))
            if key:
                matched.setdefault(key, rec)
        elif rec['var'] == 'PTYPE':
            for prefix, key in NBM_TYPES.items():
                if rec['extra'].startswith(prefix):
                    matched[key] = rec
        elif rec['var'] == 'TSTM':
            # Given for several periods that end now: the shortest says most about this step
            start, end = rec['fcst'].split(' ')[0].split('-')
            if int(end) - int(start) < storm_hours:
                storm_hours = int(end) - int(start)
                matched['pstorm'] = rec
    return matched


def match_nbm_amounts(entries: Sequence[Dict[str, Any]], window: Tuple[int, int]) -> Dict[str, Dict[str, Any]]:
    period = f'{window[0]}-{window[1]} hour acc fcst'
    names = {'APCP': 'apcp', 'ASNOW': 'asnow'}
    return {names[r['var']]: r for r in entries if r['var'] in names and r['fcst'] == period and not r['extra']}


def match_nbm_chance(entries: Sequence[Dict[str, Any]], step: int) -> Optional[Dict[str, Any]]:
    """Chance of at least 0.254 mm in the 6 hours that end at `step`."""
    return next((r for r in entries if r['var'] == 'APCP' and r['fcst'] == f'{step - 6}-{step} hour acc fcst'
                 and r['extra'].startswith('prob >0.254')), None)


WAVE_FIELDS = {
    ('HTSGW', 'surface'): 'wave',
    ('PERPW', 'surface'): 'waveperiod',
    ('DIRPW', 'surface'): 'wavedir',
    ('SWELL', '1 in sequence'): 'swell',
    ('SWPER', '1 in sequence'): 'swellperiod',
    ('SWDIR', '1 in sequence'): 'swelldir',
    ('UGRD', 'surface'): 'u10',
    ('VGRD', 'surface'): 'v10',
}
AERO_FIELDS = {
    ('PMTF', 'aerosol=Total aerosol:aerosol_size <2.5e-06'): 'pm25',
    ('PMTC', 'aerosol=Total aerosol:aerosol_size <1e-05'): 'pm10',
    ('PMTC', 'aerosol=Dust dry:aerosol_size <1e-05'): 'dust',
}


OUTLOOK_FIELDS = {
    ('TMP', '2 m above ground'): 'temp2m',
    ('HGT', 'surface'): 'height',
    ('TOZNE', 'entire atmosphere (considered as a single layer)'): 'ozone',
}


def match_extra_records(entries: Sequence[Dict[str, Any]], model: str) -> Dict[str, Dict[str, Any]]:
    if model == 'outlook':
        found = {OUTLOOK_FIELDS.get((r['var'], r['level'])): r for r in entries}
        want = set(OUTLOOK_FIELDS.values())
    elif model == 'wave':
        found = {WAVE_FIELDS.get((r['var'], r['level'])): r for r in entries}
        want = set(WAVE_FIELDS.values())
    else:
        found = {AERO_FIELDS.get((r['var'], r['extra'])): r for r in entries if r['level'] == 'surface'}
        want = set(AERO_FIELDS.values())
    found.pop(None, None)
    if want - set(found):
        raise RuntimeError(f'{model.upper()} is missing {sorted(want - set(found))}')
    return found


def parse_ecmwf_index(text: str) -> List[Dict[str, Any]]:
    """Parse an ECMWF Open Data JSON-lines `.index` file into records with byte ranges."""
    out: List[Dict[str, Any]] = []
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        rec = json.loads(line)
        if rec.get('levtype') != 'sfc':
            continue
        start = int(rec['_offset'])
        length = int(rec['_length'])
        out.append({
            'param': rec.get('param'),
            'start': start,
            'end': start + length - 1,
            'length': length,
        })
    return out


def match_ecmwf_records(entries: Sequence[Dict[str, Any]]) -> Dict[str, Dict[str, Any]]:
    want = {
        '2t': 'temp2m',
        '2d': 'dew2m',
        '10u': 'u10',
        '10v': 'v10',
        '100u': 'u100',
        '100v': 'v100',
        '10fg': 'gust',
        'tp': 'tp',
        'sf': 'sf',
        'sd': 'sd',
        'rsn': 'rsn',
        'tcc': 'cloud',
        'lcc': 'lowcloud',
        'mcc': 'midcloud',
        'hcc': 'highcloud',
        'mucape': 'cape',
        'ssrd': 'ssrd',
        'msl': 'pressure',
        'ptype': 'ptype',
    }
    matched: Dict[str, Dict[str, Any]] = {}
    for rec in entries:
        key = want.get(rec.get('param', ''))
        if key and key not in matched:
            matched[key] = rec
    return matched


# Models that publish every variable as its own file: our name for each, and theirs
FILE_FIELDS: Dict[str, Dict[str, str]] = {
    'hrdps': {
        'temp2m': '_TMP_AGL-2m',
        'dew2m': '_DPT_AGL-2m',
        'speed10': '_WIND_AGL-10m',
        'dir10': '_WDIR_AGL-10m',
        'speed80': '_WIND_AGL-80m',
        'dir80': '_WDIR_AGL-80m',
        'gust': '_GUST_AGL-10m',
        'pressure': '_PRMSL_MSL',
        'cloud': '_TCDC_Sfc',
        'prate': '_PRATE_Sfc',
        'apcp': '_APCP_Sfc',
        'snowwater': '_WEASN_Sfc',
        'snod': '_SNOD_Sfc',
        'cape': '_CAPE_Sfc',
        'ssrd': '_DSWRF_Sfc',
        'kind': '-WEonG_DMNTPCPNTYPE_Sfc',
    },
    'icon': {
        'temp2m': 'T_2M',
        'dew2m': 'TD_2M',
        'u10': 'U_10M',
        'v10': 'V_10M',
        'gust': 'VMAX_10M',
        'pressure': 'PMSL',
        'cloud': 'CLCT',
        'lowcloud': 'CLCL',
        'midcloud': 'CLCM',
        'highcloud': 'CLCH',
        'apcp': 'TOT_PREC',
        'snowwater': 'SNOW_GSP',
        'snowwater2': 'SNOW_CON',
        'sunmean': 'ASWDIR_S',
        'sunmean2': 'ASWDIFD_S',
        'cape': 'CAPE_ML',
        'snod': 'H_SNOW',
        'ww': 'WW',
    },
}


def file_url(model: str, run_dir: str, step: int, name: str) -> str:
    d, cyc = run_dir[:8], run_dir[8:10]
    if model == 'hrdps':
        return (f'https://dd.weather.gc.ca/{d}/WXO-DD/model_hrdps/continental/2.5km/{cyc}/{step:03d}/'
                f'{d}T{cyc}Z_MSC_HRDPS{name}_RLatLon0.0225_PT{step:03d}H.grib2')
    return (f'https://opendata.dwd.de/weather/nwp/v1/m/icon-eu/p/{name}/r/{d[:4]}-{d[4:6]}-{d[6:]}T{cyc}%3A00/s/'
            f'PT{step:03d}H00M.grib2')


def file_steps(model: str) -> List[int]:
    return list(range(0, 49)) + (list(range(51, 121, 3)) if model == 'icon' else [])


def file_run_is_complete(model: str, run_dir: str, steps: Sequence[int]) -> bool:
    """Checks one variable at every step, and every variable at the last one, instead of about a thousand files."""
    names = list(FILE_FIELDS[model].values())
    return run_is_complete([file_url(model, run_dir, steps[-1], n) for n in names]) and run_is_complete(
        [file_url(model, run_dir, s, names[0]) for s in steps])


def gfs_urls(run_dir: str, step: int) -> Tuple[str, str]:
    d, cyc = run_dir[:8], run_dir[8:10]
    base = f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{d}/{cyc}/atmos/gfs.t{cyc}z.pgrb2.0p25.f{step:03d}'
    return base, base + '.idx'


def hrrr_urls(run_dir: str, step: int) -> Tuple[str, str]:
    d, cyc = run_dir[:8], run_dir[8:10]
    base = f'https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{d}/conus/hrrr.t{cyc}z.wrfsfcf{step:02d}.grib2'
    return base, base + '.idx'


def hrrr_quarter_url(run_dir: str, step: int) -> str:
    """The four quarters of the hour that ends at `step`."""
    return hrrr_urls(run_dir, step)[0].replace('.wrfsfcf', '.wrfsubhf')


def fetch_quarters(run_dir: str, workers: int) -> List[Tuple[float, Any]]:
    """(hours from the start of the run, mm/h) for every 15 minutes ahead; empty when they can't be had."""
    def hour(step: int) -> Dict[int, bytes]:
        url = hrrr_quarter_url(run_dir, step)
        found = match_quarter_records(parse_noaa_idx(http_get_bytes(url + '.idx').decode('utf-8', 'ignore')))
        return {minute: http_get_bytes(url, (rec['start'], rec['end'])) for minute, rec in found.items()}

    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            parts = {k: v for found in pool.map(hour, range(1, QUARTERS_TO_H + 1)) for k, v in found.items()}
        if sorted(parts) != list(range(15, QUARTERS_TO_H * 60 + 1, 15)):
            raise RuntimeError(f'found only minutes {sorted(parts)}')
        return [(minute / 60.0, decode_grib_message(parts[minute])[0] * 4.0) for minute in sorted(parts)]
    except Exception as exc:
        # The rest of the run is worth having without them
        print(f'::warning::HRRR {run_dir} has no 15-minute rain: {exc}')
        return []


def ecmwf_urls(run_dir: str, step: int, stream: str = 'oper') -> Tuple[str, str]:
    d, cyc = run_dir[:8], run_dir[8:10]
    base = f'https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com/{d}/{cyc}z/ifs/0p25/{stream}/{d}{cyc}0000-{step}h-{stream}-fc'
    return base + '.grib2', base + '.index'


def aifs_urls(run_dir: str, step: int) -> Tuple[str, str]:
    d, cyc = run_dir[:8], run_dir[8:10]
    base = f'{ECMWF_S3_PREFIX}{d}/{cyc}z/aifs-single/0p25/oper/{d}{cyc}0000-{step}h-oper-fc'
    return base + '.grib2', base + '.index'


def nbm_urls(run_dir: str, step: int) -> Tuple[str, str]:
    d, cyc = run_dir[:8], run_dir[8:10]
    base = f'https://noaa-nbm-grib2-pds.s3.amazonaws.com/blend.{d}/{cyc}/core/blend.t{cyc}z.core.f{step:03d}.co.grib2'
    return base, base + '.idx'


def wave_urls(run_dir: str, step: int) -> Tuple[str, str]:
    d, cyc = run_dir[:8], run_dir[8:10]
    base = (f'https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{d}/{cyc}/wave/gridded/'
            f'gfswave.t{cyc}z.global.0p25.f{step:03d}.grib2')
    return base, base + '.idx'


def aero_urls(run_dir: str, step: int) -> Tuple[str, str]:
    d, cyc = run_dir[:8], run_dir[8:10]
    base = (f'https://noaa-gefs-pds.s3.amazonaws.com/gefs.{d}/{cyc}/chem/pgrb2ap25/'
            f'gefs.chem.t{cyc}z.a2d_0p25.f{step:03d}.grib2')
    return base, base + '.idx'


def gefs_urls(run_dir: str, member: str, step: int) -> Tuple[str, str]:
    d, cyc = run_dir[:8], run_dir[8:10]
    base = (f'https://noaa-gefs-pds.s3.amazonaws.com/gefs.{d}/{cyc}/atmos/pgrb2sp25/'
            f'{member}.t{cyc}z.pgrb2s.0p25.f{step:03d}')
    return base, base + '.idx'


def gfs_more_urls(run_dir: str, step: int) -> Tuple[str, str]:
    """GFS's less used fields."""
    base = gfs_urls(run_dir, step)[0].replace('.pgrb2.', '.pgrb2b.')
    return base, base + '.idx'


def outlook_parts(run_dir: str, step: int, workers: int) -> Dict[str, Tuple[str, Tuple[int, Optional[int]]]]:
    """Where to find UV-B with and without clouds, and each member's precipitation, for the 6 hours up to `step`."""
    if step == 0:
        return {}
    period = f'{step - 6}-{step} hour'

    def find(url: str, idx_url: str, names: Dict[str, str]) -> Dict[str, Tuple[str, Tuple[int, Optional[int]]]]:
        entries = parse_noaa_idx(http_get_bytes(idx_url).decode('utf-8', 'ignore'))
        found = {names[r['var']]: (url, (r['start'], r['end'])) for r in entries
                 if r['var'] in names and r['level'] == 'surface' and r['fcst'].startswith(period)}
        if len(found) != len(names):
            raise RuntimeError(f'{idx_url} has no {sorted(names)} for hours {period}')
        return found

    jobs = [(*gfs_more_urls(run_dir, step), {'DUVB': 'uvb', 'CDUVB': 'uvbclear'})]
    jobs += [(*gefs_urls(run_dir, m, step), {'APCP': f'member-{m}'}) for m in GEFS_MEMBERS]
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        return {k: v for found in pool.map(lambda job: find(*job), jobs) for k, v in found.items()}


def run_is_complete(index_urls: Sequence[str]) -> bool:
    """True once every step's index is published. The last one is tried first because it usually arrives last."""
    if not url_exists(index_urls[-1]):
        return False
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        return all(pool.map(url_exists, index_urls))


def discover_latest_run(
    model: str,
    hrrr_max_hour: int = 18,
    ecmwf_scda: bool = False,
) -> Tuple[str, str, List[int]]:
    """Return (run_dir YYYYMMDDHH, stream, steps) for the newest complete run on AWS Open Data."""
    now = datetime.now(timezone.utc)
    if model == 'gfs':
        steps = gfs_steps()
        for dh in range(3, 36):
            dt = (now - timedelta(hours=dh)).replace(minute=0, second=0, microsecond=0)
            if dt.hour % 6 != 0:
                continue
            rd = dt.strftime('%Y%m%d%H')
            if run_is_complete([gfs_urls(rd, s)[1] for s in steps]):
                return rd, 'atmos', steps
        raise RuntimeError('No complete GFS run found on AWS Open Data in last 36h.')

    if model == 'ecmwf':
        for dh in range(5, 42):
            dt = (now - timedelta(hours=dh)).replace(minute=0, second=0, microsecond=0)
            if dt.hour % 6 != 0:
                continue
            if not ecmwf_scda and dt.hour not in (0, 12):
                continue
            stream = 'oper' if dt.hour in (0, 12) else 'scda'
            steps = ecmwf_steps(stream)
            rd = dt.strftime('%Y%m%d%H')
            if run_is_complete([ecmwf_urls(rd, s, stream)[1] for s in steps]):
                return rd, stream, steps
        raise RuntimeError('No complete ECMWF run found on AWS Open Data in last 42h.')

    if model == 'hrrr':
        steps = hrrr_steps(hrrr_max_hour)
        for dh in range(1, 16):
            dt = (now - timedelta(hours=dh)).replace(minute=0, second=0, microsecond=0)
            if hrrr_max_hour > 18 and dt.hour % 6 != 0:
                continue
            rd = dt.strftime('%Y%m%d%H')
            if run_is_complete([hrrr_urls(rd, s)[1] for s in steps]):
                return rd, 'conus', steps
        raise RuntimeError('No complete HRRR run found on AWS Open Data in last 16h.')

    if model in ('aifs', 'nbm'):
        # NBM runs every hour, but only these reach beyond two days with every field
        steps, urls = (aifs_steps(), aifs_urls) if model == 'aifs' else (nbm_steps(), nbm_urls)
        for dh in range(1, 36):
            dt = (now - timedelta(hours=dh)).replace(minute=0, second=0, microsecond=0)
            if dt.hour % 6 != 0:
                continue
            rd = dt.strftime('%Y%m%d%H')
            if run_is_complete([urls(rd, s)[1] for s in steps]):
                return rd, 'oper' if model == 'aifs' else 'core', steps
        raise RuntimeError(f'No complete {model.upper()} run found on AWS Open Data in last 36h.')

    if model in EXTRA_TITLES:
        steps = extra_steps(model)
        urls = {'wave': wave_urls, 'aero': aero_urls, 'outlook': gfs_urls}[model]
        for dh in range(2, 42):
            dt = (now - timedelta(hours=dh)).replace(minute=0, second=0, microsecond=0)
            if dt.hour % 6 != 0:
                continue
            rd = dt.strftime('%Y%m%d%H')
            needed = [urls(rd, s)[1] for s in steps]
            if model == 'wave':
                needed = [gfs_urls(rd, s)[1] for s in steps] + needed
            if model == 'outlook':
                # Members run side by side, so the last step of each tells enough
                needed += [gfs_more_urls(rd, s)[1] for s in steps] + [gefs_urls(rd, m, steps[-1])[1] for m in GEFS_MEMBERS]
            if run_is_complete(needed):
                return rd, 'extra', steps
        raise RuntimeError(f'No complete {model.upper()} run found on AWS Open Data in last 42h.')

    if model in FILE_FIELDS:
        steps = file_steps(model)
        for dh in range(2, 36):
            dt = (now - timedelta(hours=dh)).replace(minute=0, second=0, microsecond=0)
            rd = dt.strftime('%Y%m%d%H')
            if dt.hour % 6 == 0 and file_run_is_complete(model, rd, steps):
                return rd, 'files', steps
        raise RuntimeError(f'No complete {model.upper()} run found in last 36h.')

    raise ValueError(f'Unknown model: {model}')


# ---------------------------------------------------------------------------
# Derived meteorology & wind rotation
# ---------------------------------------------------------------------------

def compute_feels_like(temp_c: Any, dew_c: Any, wind_ms: Any) -> Any:
    """NOAA wind chill (T <= 10C, V >= 1.34 m/s) and Rothfusz heat index (T >= 26.7C, RH >= 40%)."""
    import numpy as np

    out = temp_c.copy()
    valid_t = np.isfinite(temp_c)

    # Wind chill
    v_kmh = wind_ms * 3.6
    wc_mask = valid_t & np.isfinite(wind_ms) & (temp_c <= 10.0) & (wind_ms >= 1.34)
    if np.any(wc_mask):
        v_pow = np.power(np.maximum(v_kmh[wc_mask], 0.1), 0.16)
        out[wc_mask] = 13.12 + 0.6215 * temp_c[wc_mask] - 11.37 * v_pow + 0.3965 * temp_c[wc_mask] * v_pow

    # Heat index
    hi_cand = valid_t & np.isfinite(dew_c) & (temp_c >= 26.7)
    if np.any(hi_cand):
        tc = temp_c[hi_cand]
        dc = dew_c[hi_cand]
        rh = 100.0 * np.exp((17.625 * dc) / (243.04 + dc)) / np.exp((17.625 * tc) / (243.04 + tc))
        rh = np.clip(rh, 0.0, 100.0)
        hi_mask = rh >= 40.0
        if np.any(hi_mask):
            tf = tc[hi_mask] * 1.8 + 32.0
            r = rh[hi_mask]
            hi_f = (
                -42.379 + 2.04901523 * tf + 10.14333127 * r
                - 0.22475541 * tf * r - 0.00683783 * tf * tf - 0.05481717 * r * r
                + 0.00122874 * tf * tf * r + 0.00085282 * tf * r * r - 0.00000199 * tf * tf * r * r
            )
            hi_c = (hi_f - 32.0) / 1.8
            tmp = out[hi_cand]
            tmp[hi_mask] = hi_c
            out[hi_cand] = tmp
    return out


def _intensity_tier(precip: Any) -> Any:
    import numpy as np

    return np.where(precip >= 5.0, 3, np.where(precip >= 1.0, 2, 1)).astype(np.float32)


def compute_wx_noaa(precip: Any, radar: Any, crain: Any, csnow: Any, cfrzr: Any, cicep: Any) -> Any:
    import numpy as np

    wx = np.zeros(precip.shape, dtype=np.float32)
    tier = _intensity_tier(np.nan_to_num(precip, nan=0.0))
    wet = np.nan_to_num(precip, nan=0.0) >= 0.05
    if crain is not None:
        wx = np.where(wet & (np.nan_to_num(crain, nan=0.0) >= 0.5), 30.0 + tier, wx)
    else:
        wx = np.where(wet, 30.0 + tier, wx)
    if csnow is not None:
        wx = np.where(wet & (np.nan_to_num(csnow, nan=0.0) >= 0.5), 40.0 + tier, wx)
    if cicep is not None:
        wx = np.where(wet & (np.nan_to_num(cicep, nan=0.0) >= 0.5), 50.0 + tier, wx)
    if cfrzr is not None:
        wx = np.where(wet & (np.nan_to_num(cfrzr, nan=0.0) >= 0.5), 60.0 + tier, wx)
    if radar is not None:
        wx = np.where(np.nan_to_num(radar, nan=-999.0) >= 45.0, 70.0, wx)
    return wx


def compute_wx_ecmwf(precip: Any, ptype: Any, temp_c: Any = None) -> Any:
    import numpy as np

    wx = np.zeros(precip.shape, dtype=np.float32)
    tier = _intensity_tier(np.nan_to_num(precip, nan=0.0))
    wet = np.nan_to_num(precip, nan=0.0) >= 0.05
    if ptype is None:
        return np.where(wet, 30.0 + tier, wx)
    pt = np.rint(np.nan_to_num(ptype, nan=0.0)).astype(np.int32)
    # The amount covers the whole step but the type only its last moment, so it is 0 when it stopped before then
    ended = wet & (pt == 0)
    snow = ended & (np.nan_to_num(temp_c, nan=99.0) <= 1.0) if temp_c is not None else np.zeros_like(ended)
    wx = np.where((wet & (pt == 1)) | (ended & ~snow), 30.0 + tier, wx)
    wx = np.where(snow, 40.0 + tier, wx)
    wx = np.where(wet & ((pt == 5) | (pt == 6)), 40.0 + tier, wx)
    wx = np.where(wet & ((pt == 7) | (pt == 8)), 50.0 + tier, wx)
    wx = np.where(wet & ((pt == 3) | (pt == 12)), 60.0 + tier, wx)
    return wx


def compute_wx_nbm(precip: Any, decoded: Dict[str, Any], temp_c: Any) -> Any:
    """The likeliest kind of precipitation where there is any, and thunder where it is more likely than not."""
    import numpy as np

    kinds = [(code, decoded[key]) for key, code in
             (('prain', 30.0), ('psnow', 40.0), ('picep', 50.0), ('pfrzr', 60.0)) if key in decoded]
    kind = np.where(np.nan_to_num(temp_c, nan=99.0) <= 1.0, 40.0, 30.0)
    best = np.zeros(precip.shape, dtype=np.float32)
    for code, chance in kinds:
        chance = np.nan_to_num(chance, nan=0.0)
        kind = np.where(chance > best, code, kind)
        best = np.maximum(best, chance)
    amount = np.nan_to_num(precip, nan=0.0)
    wx = np.where(amount >= 0.05, kind + _intensity_tier(amount), 0.0)
    if 'pstorm' in decoded:
        wx = np.where(np.nan_to_num(decoded['pstorm'], nan=0.0) > 50.0, 70.0, wx)
    return wx.astype(np.float32)


def compute_wx_hrdps(precip: Any, kind: Any, temp_c: Any) -> Any:
    """From the dominant type: 1xx rain and drizzle, 2xx freezing, 3xx ice pellets, 4xx snow, 0 none."""
    import numpy as np

    group = np.floor(np.nan_to_num(kind, nan=0.0) / 100.0)
    base = np.select([group == 1, group == 2, group == 3, group == 4], [30.0, 60.0, 50.0, 40.0],
                     np.where(np.nan_to_num(temp_c, nan=99.0) <= 1.0, 40.0, 30.0))
    amount = np.nan_to_num(precip, nan=0.0)
    return np.where(amount >= 0.05, base + _intensity_tier(amount), 0.0).astype(np.float32)


def compute_wx_icon(precip: Any, ww: Any, temp_c: Any) -> Any:
    """From WMO present weather codes (table 4677), with the strength taken from the amount as for the other models."""
    import numpy as np

    code = np.rint(np.nan_to_num(ww, nan=0.0))
    freezing = np.isin(code, (56, 57, 66, 67))
    snow = np.isin(code, (68, 69)) | ((code >= 70) & (code <= 79)) | ((code >= 83) & (code <= 88))
    rain = ((code >= 50) & (code <= 65)) | ((code >= 80) & (code <= 82))
    # The code is for this moment and the amount for the time since the last step, so it may already be dry
    dry_kind = np.where(np.nan_to_num(temp_c, nan=99.0) <= 1.0, 40.0, 30.0)
    base = np.select([freezing, snow, rain], [60.0, 40.0, 30.0], dry_kind)
    amount = np.nan_to_num(precip, nan=0.0)
    wx = np.where(amount >= 0.05, base + _intensity_tier(amount), np.where((code >= 45) & (code <= 48), 12.0, 0.0))
    return np.where((code >= 95) & (code <= 99), 70.0, wx).astype(np.float32)


class IconRegridder:
    """Puts ICON's triangles on ICON_GRID: the three nearest weighted by closeness, or the nearest for codes."""

    def __init__(self, lats: Any, lons: Any) -> None:
        import numpy as np
        from scipy.spatial import cKDTree

        def on_sphere(lat: Any, lon: Any) -> Any:
            la, lo = np.radians(lat), np.radians(lon)
            return np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], axis=-1)

        g = ICON_GRID
        lon, lat = np.meshgrid(g['lon0'] + np.arange(g['nx']) * g['step'], g['lat0'] - np.arange(g['ny']) * g['step'])
        gap, self.nearest = cKDTree(on_sphere(lats, lons)).query(on_sphere(lat, lon).reshape(-1, 3), k=3, workers=-1)
        weight = 1.0 / np.maximum(gap, 1e-9)
        self.weight = (weight / weight.sum(axis=1, keepdims=True)).astype(np.float32)
        self.outside = gap[:, 0] > math.radians(ICON_MAX_GAP_DEG)

    def __call__(self, values: Any, codes: bool = False) -> Any:
        import numpy as np

        out = values[self.nearest[:, 0]] if codes else (values[self.nearest] * self.weight).sum(axis=1)
        out = out.astype(np.float32)
        out[self.outside] = np.nan
        return out.reshape(ICON_GRID['ny'], ICON_GRID['nx'])


def wind_components(speed: Any, direction: Any) -> Tuple[Any, Any]:
    """Eastward and northward wind from its speed and the direction it blows from (degrees from true north)."""
    import numpy as np

    rad = np.radians(direction)
    return (-speed * np.sin(rad)).astype(np.float32), (-speed * np.cos(rad)).astype(np.float32)


def wave_layers(decoded: Dict[str, Any]) -> Dict[str, List[Any]]:
    """Layers of the wave model. Land and ice are blank in it, and blank out the water temperature too."""
    import numpy as np

    sea = np.isfinite(decoded['wave'])
    out: Dict[str, List[Any]] = {name: [decoded[name]] for name in ('wave', 'waveperiod', 'swellperiod')}
    # At sea a blank swell means there is none
    out['swell'] = [np.where(sea & ~np.isfinite(decoded['swell']), 0.0, decoded['swell'])]
    for name in ('wavedir', 'swelldir'):
        # Averaging degrees goes wrong at north, so directions are stored like wind
        out[name] = list(wind_components(np.ones_like(decoded[name]), decoded[name]))
    water = decoded['skin'] - 273.15
    out['seatemp'] = [np.where(sea & (water > SEA_FREEZING_C), water, np.nan)]
    out['wind10m'] = [decoded['u10'], decoded['v10']]
    return out


def aero_layers(decoded: Dict[str, Any]) -> Dict[str, List[Any]]:
    """Particles near the ground. The files have micrograms per m3 already, unlike most of NOAA's."""
    import numpy as np

    return {name: [np.maximum(0.0, decoded[name])] for name in ('pm25', 'pm10', 'dust')}


def sun_heights(ms: datetime, lats: Any, lons: Any) -> Any:
    """Sine of the sun's height above the horizon on a (lat, lon) grid, all in degrees. Good to about a quarter degree."""
    import numpy as np

    days = (ms - datetime(2000, 1, 1, 12, tzinfo=timezone.utc)).total_seconds() / 86400.0
    g = math.radians(357.529 + 0.98560028 * days)
    ecl = math.radians(280.459 + 0.98564736 * days + 1.915 * math.sin(g) + 0.02 * math.sin(2 * g))
    tilt = math.radians(23.439)
    ra = math.atan2(math.cos(tilt) * math.sin(ecl), math.cos(ecl))
    decl = math.asin(math.sin(tilt) * math.sin(ecl))
    hour_angle = np.radians(280.46062 + 360.98564737 * days + np.asarray(lons)) - ra
    lat = np.radians(np.asarray(lats))[:, None]
    return np.sin(lat) * math.sin(decl) + np.cos(lat) * math.cos(decl) * np.cos(hour_angle)[None, :]


def uv_base(ozone: Any, height_m: Any, uvb: Any, uvb_clear: Any) -> Any:
    """
    UV index with the sun overhead. Times the sine of the sun's height to the power 2.42 it is the UV index: Madronich's
    formula (2007), with GFS's own share of UV-B that gets through the clouds, and 6% more for each km of height.
    """
    import numpy as np

    lit = uvb_clear > 0.05
    clouds = np.where(lit, np.clip(uvb / np.where(lit, uvb_clear, 1.0), 0.0, 1.1), 1.0)
    return 12.5 * np.power(np.clip(ozone, 100.0, 600.0) / 300.0, -1.23) * (1.0 + 0.00006 * np.maximum(height_m, 0.0)) * clouds


class Climate:
    """The usual temperature (C) for a day and hour, on GFS's grid and at the height of its ground."""

    def __init__(self, height_m: Any) -> None:
        self.chunks: Dict[str, Any] = {}
        self.lift = height_m - self.read(f'{ERA5_URL}/geopotential_at_surface/0.0', (721, 1440)) / 9.80665

    @staticmethod
    def read(url: str, shape: Tuple[int, ...]) -> Any:
        import numpy as np
        from numcodecs import Blosc

        return np.frombuffer(Blosc().decode(http_get_bytes(url, timeout=60)), '<f4').reshape(shape)

    def at(self, when: datetime) -> Any:
        hour, day = when.hour // 6, when.timetuple().tm_yday - 1
        # Stored in blocks of 3 hours by 3 days
        name = f'{hour // 3}.{day // 3}.0.0'
        if name not in self.chunks:
            self.chunks = {k: v for k, v in self.chunks.items() if k.split('.')[1] == str(day // 3)}
            self.chunks[name] = self.read(f'{CLIMATE_URL}/2m_temperature/{name}', (3, 3, 721, 1440))
        return self.chunks[name][hour % 3, day % 3] - 273.15 - LAPSE_RATE * self.lift


def outlook_layers(decoded: Dict[str, Any], run: datetime, step: int, climate: Optional[Climate]) -> Dict[str, List[Any]]:
    import numpy as np

    out: Dict[str, List[Any]] = {}
    when = run + timedelta(hours=step)
    if climate:
        out['anomaly'] = [decoded['temp2m'] - 273.15 - climate.at(when)]
    if step == 0:
        return out
    members = [v for k, v in decoded.items() if k.startswith('member-')]
    out['pop'] = [100.0 * sum((m >= WET_MEMBER_MM).astype(np.float32) for m in members) / len(members)]
    base = uv_base(decoded['ozone'], decoded['height'], decoded['uvb'], decoded['uvbclear'])
    lats, lons = 90.0 - 0.25 * np.arange(721), 0.25 * np.arange(1440)
    highest = np.max([sun_heights(when - timedelta(minutes=30 * i), lats, lons) for i in range(13)], axis=0)
    out['uvbase'] = [base]
    out['uv'] = [base * np.power(np.maximum(highest, 0.0), 2.42)]
    return out


def hrrr_lons_deg() -> Any:
    """Compute HRRR LCC grid longitudes (shape ny x nx) matching src/weather/fieldData.ts."""
    import numpy as np

    g = HRRR_GRID
    nx, ny = g['nx'], g['ny']
    lat0 = math.radians(g['lat0'])
    n = math.sin(lat0)
    t = math.tan(math.pi / 4.0 + lat0 / 2.0)
    f_val = math.cos(lat0) * (t ** n) / n
    rho0 = g['R'] * f_val / (t ** n)

    xs = g['x0'] + np.arange(nx, dtype=np.float64) * g['dx']
    ys = g['y0'] - np.arange(ny, dtype=np.float64) * g['dy']
    xx, yy = np.meshgrid(xs, ys)
    theta = np.arctan2(xx, rho0 - yy)
    return g['lon0'] + np.degrees(theta / n)


def rotate_hrrr_wind(u_g: Any, v_g: Any, lons_deg: Any) -> Tuple[Any, Any]:
    import numpy as np

    dlon = ((lons_deg - HRRR_GRID['lon0'] + 180.0) % 360.0) - 180.0
    th = np.radians(math.sin(math.radians(HRRR_GRID['lat1'])) * dlon)
    ct = np.cos(th)
    st = np.sin(th)
    return (u_g * ct + v_g * st).astype(np.float32), (-u_g * st + v_g * ct).astype(np.float32)


# ---------------------------------------------------------------------------
# GRIB2 decoding (eccodes)
# ---------------------------------------------------------------------------

def straighten_rows(arr: Any) -> Any:
    """Undo a layout where every second row runs the other way (NBM's), which ecCodes leaves as it is."""
    out = arr.copy()
    out[1::2] = arr[1::2, ::-1]
    return out


def decode_grib_message(raw: bytes) -> Tuple[Any, Dict[str, Any]]:
    import eccodes
    import numpy as np

    gid = eccodes.codes_new_from_message(raw)
    try:
        # A mesh of triangles has no rows
        mesh = eccodes.codes_get(gid, 'gridType') == 'unstructured_grid'
        ni = 0 if mesh else int(eccodes.codes_get(gid, 'Ni'))
        nj = 0 if mesh else int(eccodes.codes_get(gid, 'Nj'))
        vals = eccodes.codes_get_values(gid).astype(np.float32)
        try:
            if int(eccodes.codes_get(gid, 'bitmapPresent')):
                miss = float(eccodes.codes_get(gid, 'missingValue'))
                vals[vals == miss] = np.nan
        except eccodes.CodesInternalError:
            pass
        if mesh:
            return vals, {}
        arr = vals.reshape(nj, ni)
        if int(eccodes.codes_get(gid, 'alternativeRowScanning')):
            arr = straighten_rows(arr)
        j_pos = int(eccodes.codes_get(gid, 'jScansPositively')) if eccodes.codes_is_defined(gid, 'jScansPositively') else 0
        if j_pos == 1:
            arr = arr[::-1, :].copy()
        meta: Dict[str, Any] = {
            'ni': ni,
            'nj': nj,
            'uv_rel': int(eccodes.codes_get(gid, 'uvRelativeToGrid')) if eccodes.codes_is_defined(gid, 'uvRelativeToGrid') else 0,
        }
        for k in ('latitudeOfFirstGridPointInDegrees', 'longitudeOfFirstGridPointInDegrees', 'iDirectionIncrementInDegrees'):
            if eccodes.codes_is_defined(gid, k):
                meta[k] = float(eccodes.codes_get(gid, k))
        return arr, meta
    finally:
        eccodes.codes_release(gid)


# ---------------------------------------------------------------------------
# R2 & Local output helpers
# ---------------------------------------------------------------------------

def make_r2_client():
    import boto3

    account = os.environ['R2_ACCOUNT_ID']
    return boto3.client(
        's3',
        endpoint_url=f'https://{account}.r2.cloudflarestorage.com',
        aws_access_key_id=os.environ['R2_ACCESS_KEY_ID'],
        aws_secret_access_key=os.environ['R2_SECRET_ACCESS_KEY'],
        region_name='auto',
    )


def fetch_http_latest(base_url: str, model: str) -> Optional[dict]:
    """Public latest.json (e.g. on Cloudflare Pages); None if nothing is published. Raises if that is unknown."""
    url = f"{base_url.rstrip('/')}/forecast/{model}/latest.json"
    try:
        return json.loads(http_get_bytes(url, timeout=12, retries=3).decode('utf-8'))
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return None
        raise
    except RuntimeError as exc:
        # Every try got Cloudflare's 522, its answer for a project whose first publish never finished
        if getattr(exc.__cause__, 'code', None) == 522:
            return None
        raise


def should_publish(run_dir: str, live: Optional[dict], min_gap_h: int = 0) -> bool:
    """Whether `run_dir` should replace the published run, which must be at least `min_gap_h` hours older."""
    if not live:
        return True
    live_dir = str(live.get('dir', ''))
    if int(live.get('format', 1)) < FORMAT:
        return run_dir >= live_dir
    if run_dir <= live_dir:
        return False
    gap = datetime.strptime(run_dir, '%Y%m%d%H') - datetime.strptime(live_dir, '%Y%m%d%H')
    return gap >= timedelta(hours=min_gap_h)


def github_api(path: str) -> dict:
    """Read from this repository's Actions API (needs GITHUB_TOKEN with `actions: read`)."""
    req = urllib.request.Request(
        f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/actions/{path}",
        headers={'Authorization': f"Bearer {os.environ['GITHUB_TOKEN']}", 'Accept': 'application/vnd.github+json',
                 'User-Agent': USER_AGENT},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.load(resp)


def refusal_ages_h(caches: Sequence[dict], now: datetime) -> Dict[str, float]:
    """Hours since Cloudflare last refused each model's upload, from the entries the workflow leaves behind."""
    ages: Dict[str, float] = {}
    for entry in caches:
        model = entry['key'][len(REFUSED_KEY):].split('-')[0]
        made = datetime.fromisoformat(entry['created_at'][:19]).replace(tzinfo=timezone.utc)
        ages[model] = min(ages.get(model, math.inf), (now - made).total_seconds() / 3600.0)
    return ages


def running_ingests() -> Set[str]:
    """Models that another run of this workflow is ingesting now. Starting them again would publish them twice."""
    busy: Set[str] = set()
    for run in github_api('workflows/ingest-weather.yml/runs?status=in_progress&per_page=20')['workflow_runs']:
        if str(run['id']) == os.environ.get('GITHUB_RUN_ID'):
            continue
        for job in github_api(f"runs/{run['id']}/jobs?per_page=50")['jobs']:
            if job['name'].startswith('ingest-') and job['status'] != 'completed':
                busy.add(job['name'][len('ingest-'):])
    return busy


def check_models(models: Sequence[str], url_template: str, force: Sequence[str]) -> List[str]:
    """Models with a complete run that is not published yet. A model that cannot be checked is left for next time."""
    refused: Dict[str, float] = {}
    busy: Set[str] = set()
    if os.environ.get('GITHUB_TOKEN'):
        try:
            caches = github_api(f'caches?key={REFUSED_KEY}&per_page=100')['actions_caches']
            refused = refusal_ages_h(caches, datetime.now(timezone.utc))
            busy = running_ingests()
        except Exception as exc:
            print(f'::warning::Could not read earlier jobs: {exc}')
    slow = min(refused.values(), default=math.inf) < SLOW_FOR_H
    if slow:
        print('::warning::Cloudflare refused an upload in the last day, so HRRR updates less often.')
    due = []
    for model in models:
        if model in busy:
            logging.info('%s: another job is already on it', model.upper())
            continue
        forced = model in force
        if not forced and refused.get(model, math.inf) < REFUSED_WAIT_H:
            logging.info('%s: upload refused %.1f h ago, waiting', model.upper(), refused[model])
            continue
        try:
            run_dir = discover_latest_run(model)[0]
            live = None if forced else fetch_http_latest(url_template.format(model=model), model)
        except Exception as exc:
            print(f'::warning::Could not check {model}: {exc}')
            continue
        publish = should_publish(run_dir, live, SLOW_RUN_GAP_H.get(model, 0) if slow else 0)
        logging.info('%s: newest complete run %s, live %s -> %s', model.upper(), run_dir,
                     live.get('dir') if live else None, 'publish' if publish else 'nothing to do')
        if publish:
            due.append(model)
    return due


def fetch_remote_latest(client, bucket: str, model: str) -> Optional[dict]:
    key = f'forecast/{model}/latest.json'
    try:
        resp = client.get_object(Bucket=bucket, Key=key)
        return json.loads(resp['Body'].read().decode('utf-8'))
    except Exception as exc:
        code = getattr(exc, 'response', {}).get('Error', {}).get('Code', '')
        status = getattr(exc, 'response', {}).get('ResponseMetadata', {}).get('HTTPStatusCode')
        if code in ('NoSuchKey', '404', 'NotFound') or status == 404:
            return None
        raise


def prune_old_runs(client, bucket: str, model: str, keep_run: str, keep_runs: int) -> int:
    existing: Set[str] = set()
    paginator = client.get_paginator('list_objects_v2')
    for page in paginator.paginate(Bucket=bucket, Prefix=f'forecast/{model}/'):
        for obj in page.get('Contents', []):
            existing.add(obj['Key'])
    run_names = sorted({k.split('/')[2] for k in existing if len(k.split('/')) >= 4} | {keep_run}, reverse=True)
    stale_runs = set(run_names[keep_runs:])
    stale_keys = [k for k in existing if len(k.split('/')) >= 4 and k.split('/')[2] in stale_runs]
    deleted = 0
    for i in range(0, len(stale_keys), 1000):
        batch = [{'Key': k} for k in stale_keys[i:i + 1000]]
        client.delete_objects(Bucket=bucket, Delete={'Objects': batch})
        deleted += len(batch)
    return deleted


def make_writer(
    model: str,
    run_dir: str,
    out_dir: Optional[Path],
    client: Any,
    bucket: str,
) -> Callable[[str, bytes, str, str], None]:
    if out_dir is not None:
        def write_local(rel_key: str, data: bytes, _ctype: str, _cache: str) -> None:
            target = out_dir / rel_key
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        return write_local

    def write_r2(rel_key: str, data: bytes, ctype: str, cache: str) -> None:
        extra: Dict[str, Any] = {
            'Bucket': bucket,
            'Key': rel_key,
            'Body': data,
            'ContentType': ctype,
            'CacheControl': cache,
        }
        if rel_key.endswith('.gz'):
            extra['ContentEncoding'] = 'gzip'
        client.put_object(**extra)

    return write_r2


# ---------------------------------------------------------------------------
# Main ingestion loop
# ---------------------------------------------------------------------------

def _run_ingest(args: argparse.Namespace) -> None:
    model = args.model
    if args.run:
        run_dir = args.run
        if model == 'gfs':
            stream, steps = 'atmos', gfs_steps()
        elif model == 'ecmwf':
            cyc = int(run_dir[8:10])
            stream = 'oper' if cyc in (0, 12) else 'scda'
            steps = ecmwf_steps(stream)
        elif model == 'aifs':
            stream, steps = 'oper', aifs_steps()
        elif model == 'nbm':
            stream, steps = 'core', nbm_steps()
        elif model in EXTRA_TITLES:
            stream, steps = 'extra', extra_steps(model)
        elif model in FILE_FIELDS:
            stream, steps = 'files', file_steps(model)
        else:
            stream, steps = 'conus', hrrr_steps(args.hrrr_max_hour)
    else:
        run_dir, stream, steps = discover_latest_run(
            model,
            hrrr_max_hour=args.hrrr_max_hour,
            ecmwf_scda=args.ecmwf_scda,
        )

    def urls_for(step: int) -> Tuple[str, str]:
        if model == 'gfs':
            return gfs_urls(run_dir, step)
        if model == 'ecmwf':
            return ecmwf_urls(run_dir, step, stream)
        if model == 'aifs':
            return aifs_urls(run_dir, step)
        if model == 'nbm':
            return nbm_urls(run_dir, step)
        if model in EXTRA_TITLES:
            return {'wave': wave_urls, 'aero': aero_urls, 'outlook': gfs_urls}[model](run_dir, step)
        return hrrr_urls(run_dir, step)

    from_ecmwf = model in ('ecmwf', 'aifs')

    def match_records(idx_text: str) -> Dict[str, Dict[str, Any]]:
        if from_ecmwf:
            return match_ecmwf_records(parse_ecmwf_index(idx_text))
        if model == 'nbm':
            return match_nbm_records(parse_noaa_idx(idx_text))
        if model in EXTRA_TITLES:
            return match_extra_records(parse_noaa_idx(idx_text), model)
        return match_noaa_records(parse_noaa_idx(idx_text), model)

    if args.discover_only and model in FILE_FIELDS:
        logging.info('[discover-only] %s run=%s steps=%d (%d..%dh)', model.upper(), run_dir, len(steps), steps[0], steps[-1])
        return
    if args.discover_only:
        sample_step = 3 if 3 in steps else steps[min(1, len(steps) - 1)]
        _, idx_url = urls_for(sample_step)
        idx_text = http_get_bytes(idx_url).decode('utf-8', 'ignore')
        matched = match_records(idx_text)
        sample_bytes = sum(int(r.get('length', 0)) for r in matched.values())
        est_total_mb = (sample_bytes * len(steps)) / (1024 * 1024)
        logging.info(
            '[discover-only] %s run=%s stream=%s steps=%d (%d..%dh) sample_step=%dh matched=%s '
            'step_download=%.2f MB est_total_download=%.1f MB',
            model.upper(), run_dir, stream, len(steps), steps[0], steps[-1], sample_step,
            sorted(matched.keys()), sample_bytes / (1024 * 1024), est_total_mb,
        )
        return

    import numpy as np

    client = None if args.out_dir else make_r2_client()
    bucket = os.environ.get('R2_BUCKET', 'the-weather-probably')

    if not args.force and (args.check_url or client is not None):
        live = (fetch_http_latest(args.check_url.format(model=model), model) if args.check_url
                else fetch_remote_latest(client, bucket, model))
        if not should_publish(run_dir, live):
            logging.info('Skipping %s %s: %s is already published.', model.upper(), run_dir, (live or {}).get('dir'))
            return

    writer = make_writer(model, run_dir, args.out_dir, client, bucket)
    hrrr_lons = hrrr_lons_deg() if model == 'hrrr' else None

    grid_meta: Optional[Dict[str, Any]] = {
        'hrrr': HRRR_GRID, 'nbm': NBM_GRID, 'hrdps': HRDPS_GRID, 'icon': ICON_GRID}.get(model)
    layer_hours: Dict[str, List[float]] = {}
    # Kept packed for the place files, which need every hour at once. They are too many small uploads for R2's free
    # write quota, so only local output gets them.
    layer_grids: Dict[str, List[List[List[bytes]]]] = {}
    with_points = args.out_dir is not None
    point_block = POINT_BLOCKS.get(model, POINT_BLOCK)
    # Compressing takes most of the time, and zlib releases the GIL
    packers = concurrent.futures.ThreadPoolExecutor(max_workers=min(8, os.cpu_count() or 2))
    packing: List[concurrent.futures.Future] = []
    immutable = 'public, max-age=604800, immutable'
    uploaded_files = 0
    prev_ecmwf_tp: Any = None
    prev_ecmwf_ssrd: Any = None
    prev_step: Optional[int] = None
    prev_total: Any = None
    prev_csnow: Any = None
    gfs_snow: Any = 0.0
    prev_sf: Any = None
    nbm_window: Optional[Tuple[int, int]] = None
    nbm_hourly: Dict[str, Any] = {}
    nbm_totals: Dict[str, Any] = {'apcp': 0.0, 'asnow': 0.0}
    # AIFS gives rain and snow in mm of water, ECMWF's other model in metres
    water_mm = 1.0 if model == 'aifs' else 1000.0

    prev_sums: Dict[str, Any] = {}
    icon_grid: Optional[IconRegridder] = None
    if model == 'icon':
        lats, lons = (decode_grib_message(http_get_bytes(file_url(model, run_dir, 0, n)))[0] for n in ('CLAT', 'CLON'))
        icon_grid = IconRegridder(lats, lons)

    climate: Optional[Climate] = None
    run_time = datetime.strptime(run_dir, '%Y%m%d%H').replace(tzinfo=timezone.utc)

    title = EXTRA_TITLES.get(model, model.upper())
    resolution = {'hrrr': '3 km', 'nbm': '2.5 km', 'hrdps': '2.5 km', 'icon': '7 km'}.get(model, '0.25° (~25 km)')

    def record_and_upload(layer: str, step: float, arrays: Sequence[Any]) -> None:
        nonlocal uploaded_files
        spec = LAYER_SPECS[layer]
        quantized = [quantize(a, float(spec['scale']), float(spec.get('offset', 0.0))) for a in arrays]
        allow_delta = not bool(spec.get('categorical', False))
        base = f'forecast/{model}/{run_dir}'
        # NBM's chances are for places in the US; the map shows the worldwide ones
        sizes = () if layer in POINT_ONLY_LAYERS or (model == 'nbm' and layer == 'pop') else (('', quantized), ('half/', [q[::2, ::2] for q in quantized]))
        for prefix, comps in sizes:
            packing.append(packers.submit(
                lambda key, comps: writer(key, encode_quantized(comps, allow_delta), 'application/octet-stream', immutable),
                f'{base}/{prefix}{layer}/{int(step):03d}.i16.gz', comps))
            uploaded_files += 1
        layer_hours.setdefault(layer, []).append(step)
        # The wave model's wind only drives the streamlines; places have the weather models' wind
        if with_points and layer not in MAP_ONLY_LAYERS and not (model == 'wave' and layer == 'wind10m'):
            hour: List[List[bytes]] = [[] for _ in quantized]
            layer_grids.setdefault(layer, []).append(hour)
            for comp, q in enumerate(quantized):
                packing.append(packers.submit(lambda comp, q: hour[comp].extend(pack_bands(q, point_block)), comp, q))

    def finish_packing() -> None:
        """Wait for the step's files. Also stops the run if one could not be written."""
        for job in packing:
            job.result()
        packing.clear()

    logging.info('Ingesting %s %s (%s, %d steps %d..%dh)...',
                 model.upper(), run_dir, stream, len(steps), steps[0], steps[-1])

    for i, step in enumerate(steps):
        parts: Dict[str, Tuple[str, Optional[Tuple[int, Optional[int]]]]] = {}
        idx_text = ''
        if model in FILE_FIELDS:
            parts = {key: (file_url(model, run_dir, step, name), None) for key, name in FILE_FIELDS[model].items()}
        else:
            grib_url, idx_url = urls_for(step)
            idx_text = http_get_bytes(idx_url).decode('utf-8', 'ignore')
            parts = {key: (grib_url, (rec['start'], rec['end'])) for key, rec in match_records(idx_text).items()}
            if model == 'wave':
                gfs_url, gfs_idx = gfs_urls(run_dir, step)
                skin = next(r for r in parse_noaa_idx(http_get_bytes(gfs_idx).decode('utf-8', 'ignore'))
                            if r['var'] == 'TMP' and r['level'] == 'surface')
                parts['skin'] = (gfs_url, (skin['start'], skin['end']))
            if model == 'outlook':
                parts.update(outlook_parts(run_dir, step, args.workers))
            if model == 'nbm' and step % 6 == 0:
                chance = match_nbm_chance(parse_noaa_idx(idx_text), step)
                if chance:
                    parts['pop'] = (grib_url, (chance['start'], chance['end']))

        # Fetch all matched variable byte ranges in parallel for this single step
        decoded: Dict[str, Any] = {}
        first_meta: Optional[Dict[str, Any]] = None
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            futs = {
                pool.submit(http_get_bytes, url, byte_range): key
                for key, (url, byte_range) in parts.items()
            }
            for fut in concurrent.futures.as_completed(futs):
                k = futs[fut]
                try:
                    raw = fut.result()
                except urllib.error.HTTPError as exc:
                    # Amounts since the start have no file for hour 0
                    if exc.code == 404 and step == 0 and model in FILE_FIELDS:
                        continue
                    raise
                arr, meta = decode_grib_message(raw)
                decoded[k] = arr
                if first_meta is None:
                    first_meta = meta

        if model == 'nbm':
            if (first_meta or {}).get('ni') != NBM_GRID['nx'] or (first_meta or {}).get('nj') != NBM_GRID['ny']:
                raise RuntimeError(f'NBM has a new grid: {first_meta}')
            for arr in decoded.values():
                arr[arr == NBM_MISSING] = np.nan
            window = nbm_amount_window(step)
            if window != nbm_window:
                amount_url, amount_idx = urls_for(window[1])
                text = idx_text if window[1] == step else http_get_bytes(amount_idx).decode('utf-8', 'ignore')
                nbm_hourly = {}
                for name, rec in match_nbm_amounts(parse_noaa_idx(text), window).items():
                    amount = decode_grib_message(http_get_bytes(amount_url, (rec['start'], rec['end'])))[0]
                    amount[amount == NBM_MISSING] = np.nan
                    nbm_hourly[name] = amount / (window[1] - window[0])
                if 'apcp' not in nbm_hourly:
                    raise RuntimeError(f'NBM {run_dir} has no rain for hours {window}')
                nbm_window = window

        if grid_meta is None and first_meta is not None:
            lon0 = first_meta.get('longitudeOfFirstGridPointInDegrees', 0.0)
            if lon0 > 180.0:
                lon0 -= 360.0
            lat0 = first_meta.get('latitudeOfFirstGridPointInDegrees', 90.0)
            step_deg = first_meta.get('iDirectionIncrementInDegrees', 0.25)
            grid_meta = {
                'type': 'll',
                'lon0': round(lon0, 4),
                'lat0': round(lat0, 4),
                'step': round(step_deg, 4),
                'nx': int(first_meta['ni']),
                'ny': int(first_meta['nj']),
            }

        if model == 'hrdps' and first_meta and (first_meta['ni'], first_meta['nj']) != (HRDPS_GRID['nx'], HRDPS_GRID['ny']):
            raise RuntimeError(f'HRDPS has a new grid: {first_meta}')
        if icon_grid is not None:
            decoded = {k: icon_grid(v, codes=k == 'ww') for k, v in decoded.items()}
        for height in (10, 80):
            if f'speed{height}' in decoded and f'dir{height}' in decoded:
                decoded[f'u{height}'], decoded[f'v{height}'] = wind_components(
                    decoded.pop(f'speed{height}'), decoded.pop(f'dir{height}'))

        if model in EXTRA_TITLES:
            if model == 'outlook':
                if step == 0:
                    try:
                        climate = Climate(decoded['height'])
                        climate.at(run_time)
                    except Exception as exc:
                        # The rest of the run is worth having without it
                        climate = None
                        print(f'::warning::OUTLOOK {run_dir} has no usual temperatures: {exc}')
                layers = outlook_layers(decoded, run_time, step, climate)
            else:
                layers = (wave_layers if model == 'wave' else aero_layers)(decoded)
            for name, arrays in layers.items():
                record_and_upload(name, step, arrays)
            finish_packing()
            logging.info('  %s %s: %d/%d steps done', model.upper(), run_dir, i + 1, len(steps))
            continue

        # Convert units & emit base fields
        temp_c = decoded['temp2m'] - 273.15 if 'temp2m' in decoded else None
        dew_c = decoded['dew2m'] - 273.15 if 'dew2m' in decoded else None
        if temp_c is not None:
            record_and_upload('temp2m', step, [temp_c])
        if dew_c is not None:
            record_and_upload('dew2m', step, [dew_c])

        u10 = decoded.get('u10')
        v10 = decoded.get('v10')
        wind_spd = None
        if u10 is not None and v10 is not None:
            if model == 'hrrr' and hrrr_lons is not None:
                u10, v10 = rotate_hrrr_wind(u10, v10, hrrr_lons)
            wind_spd = np.hypot(u10, v10)
            record_and_upload('wind10m', step, [u10, v10])

        for height in (80, 100):
            u, v = decoded.get(f'u{height}'), decoded.get(f'v{height}')
            if u is not None and v is not None:
                if hrrr_lons is not None:
                    u, v = rotate_hrrr_wind(u, v, hrrr_lons)
                record_and_upload(f'wind{height}m', step, [u, v])

        if temp_c is not None:
            feels = compute_feels_like(
                temp_c,
                dew_c if dew_c is not None else np.full_like(temp_c, np.nan),
                wind_spd if wind_spd is not None else np.full_like(temp_c, np.nan),
            )
            record_and_upload('feels', step, [feels])

        if 'gust' in decoded:
            record_and_upload('gust', step, [np.maximum(0.0, decoded['gust'])])

        if 'pressure' in decoded:
            record_and_upload('pressure', step, [decoded['pressure'] / 100.0])

        for name in ('cloud', 'lowcloud', 'midcloud', 'highcloud'):
            if name in decoded:
                cloud = decoded[name]
                if from_ecmwf and float(np.nanmax(cloud)) <= 1.5:
                    cloud = cloud * 100.0
                record_and_upload(name, step, [np.clip(cloud, 0.0, 100.0)])

        if 'visibility' in decoded:
            record_and_upload('visibility', step, [np.minimum(decoded['visibility'] / 1000.0, MAX_VISIBILITY_KM)])

        if 'cape' in decoded:
            record_and_upload('cape', step, [np.maximum(0.0, decoded['cape'])])

        # In flashes, metres and kilograms per m3. The hourly maxima mean nothing at the start of the run.
        for name, factor in (('lightning', 1.0), ('hail', 100.0), ('smoke', 1e9)):
            if name in decoded and (step > 0 or name == 'smoke'):
                record_and_upload(name, step, [np.maximum(0.0, decoded[name] * factor)])

        radar = None
        if 'radar' in decoded:
            radar = np.where(decoded['radar'] < -10.0, np.nan, decoded['radar'])
            record_and_upload('radar', step, [radar])

        precip = None
        if from_ecmwf:
            dt_h = (step - prev_step) if prev_step is not None and step > prev_step else 0
            if 'tp' in decoded:
                tp = decoded['tp']
                if prev_ecmwf_tp is not None and dt_h > 0:
                    precip = np.maximum(0.0, (tp - prev_ecmwf_tp) * water_mm / dt_h)
                else:
                    precip = np.zeros_like(tp)
                prev_ecmwf_tp = tp
                if step > 0:
                    record_and_upload('precip', step, [precip])
            if 'ssrd' in decoded:
                ssrd = decoded['ssrd']
                if prev_ecmwf_ssrd is not None and dt_h > 0:
                    solar = np.maximum(0.0, (ssrd - prev_ecmwf_ssrd) / (dt_h * 3600.0))
                else:
                    solar = np.zeros_like(ssrd)
                prev_ecmwf_ssrd = ssrd
                if step > 0:
                    record_and_upload('solar', step, [solar])
            if precip is not None:
                ptype = decoded.get('ptype')
                if ptype is None and 'sf' in decoded:
                    # AIFS has no precipitation type, but says how much of it fell as snow: 5 is snow, 1 is rain
                    sf = decoded['sf']
                    fell = (sf - prev_sf) * water_mm / dt_h if prev_sf is not None and dt_h > 0 else np.zeros_like(sf)
                    ptype = np.where(fell * 2.0 >= precip, 5.0, 1.0)
                    prev_sf = sf
                wx = compute_wx_ecmwf(precip, ptype, temp_c)
                record_and_upload('wx', step, [wx])
        elif model in FILE_FIELDS:
            dt_h = step - (prev_step or 0)
            since: Dict[str, Any] = {}
            # Energy (J/m2) and amounts since the start; ICON gives sunshine as the mean power since the start instead
            sums = {k: decoded[k] for k in ('ssrd', 'apcp') if k in decoded}
            if 'sunmean' in decoded and 'sunmean2' in decoded:
                sums['ssrd'] = (decoded['sunmean'] + decoded['sunmean2']) * step * 3600.0
            for name, amount in sums.items():
                if dt_h > 0:
                    since[name] = np.maximum(0.0, amount - prev_sums.get(name, 0.0)) / dt_h
                prev_sums[name] = amount
            if 'prate' in decoded:
                precip = np.maximum(0.0, decoded['prate'] * 3600.0)
            else:
                precip = since.get('apcp')
            if 'ssrd' in since:
                record_and_upload('solar', step, [since['ssrd'] / 3600.0])
            if precip is not None:
                record_and_upload('precip', step, [precip])
                if model == 'hrdps':
                    wx = compute_wx_hrdps(precip, decoded.get('kind'), temp_c)
                else:
                    wx = compute_wx_icon(precip, decoded['ww'], temp_c)
                record_and_upload('wx', step, [wx])
        elif model == 'nbm':
            precip = np.maximum(0.0, nbm_hourly['apcp'])
            record_and_upload('precip', step, [precip])
            if 'solar' in decoded:
                record_and_upload('solar', step, [np.maximum(0.0, decoded['solar'])])
            if 'pop' in decoded:
                record_and_upload('pop', step, [np.clip(decoded['pop'], 0.0, 100.0)])
            record_and_upload('wx', step, [compute_wx_nbm(precip, decoded, temp_c)])
            for name, rate in nbm_hourly.items():
                nbm_totals[name] = nbm_totals[name] + rate * (step - (prev_step or 0))
        else:
            if 'prate' in decoded:
                precip = np.maximum(0.0, decoded['prate'] * 3600.0)
                record_and_upload('precip', step, [precip])
            if 'solar' in decoded:
                record_and_upload('solar', step, [np.maximum(0.0, decoded['solar'])])
            if precip is not None:
                wx = compute_wx_noaa(
                    precip,
                    radar,
                    decoded.get('crain'),
                    decoded.get('csnow'),
                    decoded.get('cfrzr'),
                    decoded.get('cicep'),
                )
                record_and_upload('wx', step, [wx])

        # Totals since the start of the run; the app subtracts two of them for the last 3 or 24 hours
        total = decoded['tp'] * water_mm if 'tp' in decoded else decoded.get('apcp')
        if model == 'nbm':
            total = nbm_totals['apcp']
        if total is None and step == 0 and temp_c is not None:
            total = np.zeros_like(temp_c)
        snow = None
        if model == 'hrrr':
            snow = decoded['asnow'] * 100.0 if 'asnow' in decoded else None
        elif model == 'nbm':
            snow = nbm_totals['asnow'] * 100.0 if 'asnow' in nbm_hourly else None
        elif model in FILE_FIELDS:
            snow = decoded['snowwater'] + decoded.get('snowwater2', 0.0) if 'snowwater' in decoded else None
            if snow is None and step == 0:
                snow = np.zeros_like(temp_c)
        elif from_ecmwf:
            # New snow is taken as ten times as deep as its water, so 1 mm of water is 1 cm of snow
            snow = decoded['sf'] * water_mm if 'sf' in decoded else None
        elif total is not None and 'csnow' in decoded:
            csnow = np.nan_to_num(decoded['csnow'], nan=0.0)
            if prev_total is not None:
                gfs_snow = gfs_snow + np.maximum(0.0, total - prev_total) * (csnow + prev_csnow) / 2.0
            prev_total, prev_csnow = total, csnow
            snow = gfs_snow + np.zeros_like(total)
        depth = None
        if 'snod' in decoded:
            depth = decoded['snod'] * 100.0
        elif 'sd' in decoded and 'rsn' in decoded:
            # Metres of water, and density in kg/m3
            depth = decoded['sd'] * 1000.0 / np.maximum(decoded['rsn'], 50.0) * 100.0
        for name, amount in (('raintotal', total), ('snowtotal', snow), ('snowdepth', depth)):
            if amount is not None:
                record_and_upload(name, step, [np.maximum(0.0, amount)])

        finish_packing()
        prev_step = step
        if (i + 1) % 10 == 0 or (i + 1) == len(steps):
            logging.info('  %s %s: %d/%d steps done (%d files written)',
                         model.upper(), run_dir, i + 1, len(steps), uploaded_files)

    if grid_meta is None:
        raise RuntimeError(f'No grid messages decoded for {model} {run_dir}.')

    if model == 'hrrr' and with_points:
        for hour, rate in fetch_quarters(run_dir, args.workers):
            record_and_upload('rain15', hour, [np.maximum(0.0, rate)])
        finish_packing()

    packers.shutdown()
    point_layers = list(layer_grids)
    if with_points:
        uploaded_files += write_point_files(
            layer_grids,
            grid_meta,
            lambda name, blob: writer(
                f'forecast/{model}/{run_dir}/{name}', blob, 'application/octet-stream', immutable),
            point_block,
        )
        logging.info('  %s %s: place files written', model.upper(), run_dir)

    run_iso = f'{run_dir[:4]}-{run_dir[4:6]}-{run_dir[6:8]}T{run_dir[8:10]}:00Z'
    manifest = {
        'model': model,
        'title': title,
        'resolution': resolution,
        'run': run_iso,
        'dir': None,
        'grid': grid_meta,
        'steps': steps,
        'hours': {k: sorted(v) for k, v in layer_hours.items()},
        'layers': {k: LAYER_SPECS[k] for k in layer_hours},
        'half': {'grid': half_grid(grid_meta)},
        **({'points': {'block': point_block, 'layers': point_layers}} if with_points else {}),
        'complete': True,
        'updated': datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'),
    }
    latest = {
        'run': run_iso,
        'dir': run_dir,
        'format': FORMAT,
        'synced_files': uploaded_files,
    }

    # Upload manifest.json and latest.json last so clients only see complete runs
    writer(
        f'forecast/{model}/{run_dir}/manifest.json',
        json.dumps(manifest, separators=(',', ':')).encode('utf-8'),
        'application/json; charset=utf-8',
        'public, max-age=300',
    )
    writer(
        f'forecast/{model}/latest.json',
        json.dumps(latest, separators=(',', ':')).encode('utf-8'),
        'application/json; charset=utf-8',
        'public, max-age=120',
    )

    deleted = 0
    if client is not None:
        deleted = prune_old_runs(client, bucket, model, run_dir, args.keep_runs)
    elif args.out_dir is not None:
        # Pages allows one `*` per rule; `:name` matches a single path segment
        headers_text = (
            '/*\n'
            '  Access-Control-Allow-Origin: *\n'
            '  Access-Control-Allow-Methods: GET, HEAD, OPTIONS\n\n'
            '/forecast/:model/latest.json\n'
            '  Cache-Control: public, max-age=120\n\n'
            '/forecast/:model/:run/manifest.json\n'
            '  Cache-Control: public, max-age=300\n\n'
            '/forecast/:model/:run/:layer/:file\n'
            f'  Cache-Control: {immutable}\n\n'
            '/forecast/:model/:run/half/:layer/:file\n'
            f'  Cache-Control: {immutable}\n'
        )
        (args.out_dir / '_headers').write_text(headers_text, encoding='utf-8')
        (args.out_dir / '.ingested').write_text(run_dir, encoding='utf-8')

    if sys.platform == 'linux':
        import resource
        # Shown on the run's page: a job that runs out of memory dies without saying why
        print(f'::notice::{model.upper()} needed {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1048576:.1f} GB of memory')
    logging.info(
        'DONE %s %s: %d files uploaded, %d stale files pruned, grid=%s',
        model.upper(), run_dir, uploaded_files + 2, deleted, grid_meta,
    )


def run_self_test() -> None:
    """Verify `.i16.gz` wire compatibility with src/weather/fieldData.ts (plus the numpy encoder when installed)."""
    # Scalar grid with missing values and a row containing a jump > 32767 (forces raw fallback)
    scalar = [
        [10.0, 10.5, 11.0, 12.0],
        [float('nan'), 20.0, 20.5, 21.0],
        [-1500.0, 1500.0, -1500.0, 1500.0],
    ]
    blob_s = gzip.compress(_encode_component_stdlib(scalar, scale=0.05, offset=0.0, allow_delta=True))
    dec_s = decode_field_i16_gz_stdlib(blob_s, nx=4, ny=3, scale=0.05, offset=0.0, vector=False)[0]
    for r in range(3):
        for c in range(4):
            a, b = scalar[r][c], dec_s[r][c]
            if math.isnan(a):
                assert math.isnan(b), f'Expected NaN at ({r},{c}), got {b}'
            else:
                assert abs(a - b) <= 0.026, f'Mismatch at ({r},{c}): {a} vs {b}'

    # Vector grid (u, v) with offset
    u = [[1.0, 2.5, -3.0], [0.0, float('nan'), 5.0]]
    v = [[-2.0, 0.5, 4.0], [1.5, -1.5, 0.0]]
    blob_v = gzip.compress(
        _encode_component_stdlib(u, 0.05, 0.0, True) + _encode_component_stdlib(v, 0.05, 0.0, True)
    )
    dec_u, dec_v = decode_field_i16_gz_stdlib(blob_v, nx=3, ny=2, scale=0.05, offset=0.0, vector=True)
    for comp_src, comp_dec in ((u, dec_u), (v, dec_v)):
        for r in range(2):
            for c in range(3):
                a, b = comp_src[r][c], comp_dec[r][c]
                if math.isnan(a):
                    assert math.isnan(b)
                else:
                    assert abs(a - b) <= 0.026

    # Pressure offset check (hPa with offset=1000, scale=0.1)
    pres = [[980.4, 1013.2, 1038.7]]
    blob_p = gzip.compress(_encode_component_stdlib(pres, scale=0.1, offset=1000.0, allow_delta=True))
    dec_p = decode_field_i16_gz_stdlib(blob_p, nx=3, ny=1, scale=0.1, offset=1000.0, vector=False)[0]
    for c in range(3):
        assert abs(pres[0][c] - dec_p[0][c]) <= 0.051

    # The numpy encoder is the one used in production: it must match the reference byte for byte
    try:
        import numpy  # noqa: F401
    except ImportError:
        print('SELF-TEST OK (reference encoder only; numpy not installed, production encoder NOT tested)')
        return
    big_jump = [[-1638.35, 1638.35, 0.0], [1.0, 2.0, 3.0]]
    cases = [
        ([scalar], 0.05, 0.0, True),
        ([u, v], 0.05, 0.0, True),
        ([pres], 0.1, 1000.0, True),
        ([big_jump], 0.05, 0.0, True),
        ([[[0.0, 31.0, 70.0]]], 1.0, 0.0, False),
    ]
    for arrays, scale, offset, allow_delta in cases:
        want = b''.join(_encode_component_stdlib(a, scale, offset, allow_delta) for a in arrays)
        got = gzip.decompress(encode_field_i16_gz(arrays, scale, offset, allow_delta))
        assert got == want, f'Production encoder differs from reference for {arrays}'

    _self_test_places()
    _self_test_publish_rules()
    _self_test_new_models()
    print('SELF-TEST OK: reference round-trips, production encoder, place files, half grids, publish rules and newer models verified.')


def _self_test_places() -> None:
    """Every cell of a wrapping and a non-wrapping grid must read back unchanged from its place file."""
    import numpy as np

    rng = np.random.default_rng(1)
    grids = [
        {'type': 'll', 'lon0': 0.0, 'lat0': 90.0, 'step': 7.5, 'nx': 48, 'ny': 25},
        {'type': 'lcc', 'nx': 40, 'ny': 21, 'dx': 3000.0, 'dy': 3000.0},
        {'type': 'll', 'lon0': 0.0, 'lat0': 50.0, 'step': 1.0, 'nx': 32, 'ny': 17},
    ]
    for grid, block in zip(grids, (POINT_BLOCK, 24, POINT_BLOCK)):
        size = block + 1
        ny, nx = grid['ny'], grid['nx']
        source = {
            'a': [[rng.integers(-32768, 32768, (ny, nx)).astype(np.int16)] for _ in range(3)],
            'w': [[rng.integers(-99, 99, (ny, nx)).astype(np.int16) for _ in range(2)] for _ in range(2)],
        }
        want = [np.stack([h[0] for h in source['a']])] + [np.stack([h[k] for h in source['w']]) for k in (0, 1)]
        files: Dict[str, bytes] = {}
        packed = {k: [[pack_bands(q, block) for q in hour] for hour in hours] for k, hours in source.items()}
        count = write_point_files(packed, grid, files.__setitem__, block)
        assert count == len(files)
        wraps = grid_wraps(grid)
        for r in range(ny - 1):
            for c in range(nx if wraps else nx - 1):
                br, bc = r // block, c // block
                raw = np.frombuffer(gzip.decompress(files[f'points/{br}_{bc}.i16.gz']), '<u2')
                pos = 0
                for stack in want:
                    n = len(stack) * size * size
                    square = np.cumsum(raw[pos:pos + n].reshape(-1, size, size), axis=2, dtype=np.uint16).view(np.int16)
                    pos += n
                    lr, lc = r - br * block, c - bc * block
                    c1 = (c + 1) % nx
                    got = square[:, lr:lr + 2, lc:lc + 2]
                    assert np.array_equal(got, stack[:, r:r + 2][:, :, [c, c1]]), f'Place file wrong at {r},{c}'
                assert pos == raw.size

    half = half_grid({'type': 'll', 'lon0': 0.0, 'lat0': 90.0, 'step': 0.25, 'nx': 1440, 'ny': 721})
    assert (half['nx'], half['ny'], half['step']) == (720, 361, 0.5)
    assert half_grid(HRRR_GRID)['nx'] == HRRR_GRID['nx'] // 2 + 1 and half_grid(HRRR_GRID)['dx'] == 6000.0


def _self_test_publish_rules() -> None:
    real_get = globals()['http_get_bytes']
    try:
        for code, unpublished in ((522, True), (500, False)):
            def refuse(url: str, **_: Any) -> bytes:
                raise RuntimeError(url) from urllib.error.HTTPError(url, code, '', None, None)  # type: ignore[arg-type]

            globals()['http_get_bytes'] = refuse
            try:
                assert fetch_http_latest('https://example.com', 'nbm') is None and unpublished
            except RuntimeError:
                assert not unpublished
    finally:
        globals()['http_get_bytes'] = real_get

    # ECMWF retries should alternate S3 and data.ecmwf.int, and report the last attempted URL on failure
    import time
    seen: List[str] = []
    real_open, real_sleep = urllib.request.urlopen, time.sleep
    try:
        def fake_open(req: urllib.request.Request, timeout: int = 30) -> Any:
            seen.append(req.full_url)
            raise OSError('boom')

        urllib.request.urlopen = fake_open  # type: ignore[assignment]
        time.sleep = lambda _s: None  # type: ignore[assignment]
        s3 = f'{ECMWF_S3_PREFIX}20261229/12z/test.grib2'
        cdn = f'{ECMWF_CDN_PREFIX}20261229/12z/test.grib2'
        try:
            http_get_bytes(s3, retries=4)
            assert False, 'expected RuntimeError'
        except RuntimeError as exc:
            assert seen == [s3, cdn, s3, cdn], seen
            assert cdn in str(exc), str(exc)
    finally:
        urllib.request.urlopen, time.sleep = real_open, real_sleep

    live = {'dir': '2026010106', 'format': FORMAT}
    assert should_publish('2026010106', None)
    assert should_publish('2026010107', live)
    assert not should_publish('2026010106', live)
    assert not should_publish('2026010100', live)
    assert not should_publish('2026010109', live, 4)
    assert should_publish('2026010110', live, 4)
    old_format = {'dir': '2026010106'}
    assert should_publish('2026010106', old_format, 4)
    assert not should_publish('2026010105', old_format)

    now = datetime(2026, 1, 1, 12, tzinfo=timezone.utc)
    ages = refusal_ages_h([
        {'key': 'deploy-refused-gfs-1-1', 'created_at': '2026-01-01T02:00:00.123456789Z'},
        {'key': 'deploy-refused-gfs-2-1', 'created_at': '2026-01-01T11:00:00Z'},
        {'key': 'deploy-refused-hrrr-1-1', 'created_at': '2025-12-31T12:00:00Z'},
    ], now)
    assert ages == {'gfs': 1.0, 'hrrr': 24.0}


def _self_test_new_models() -> None:
    """NBM's record picking and rain periods, and the wind and weather types of the newer models."""
    import numpy as np

    lines = [
        'TMP:2 m above ground:39 hour fcst:', 'TMP:2 m above ground:39 hour fcst:ens std dev',
        'PTYPE:surface:39 hour fcst:prob >=5 <7:prob fcst 1/1',
        'TSTM:surface:30-42 hour acc fcst:probability forecast', 'TSTM:surface:39-42 hour acc fcst:probability forecast',
        'APCP:surface:41-42 hour acc fcst:', 'APCP:surface:36-42 hour acc fcst:prob >0.254:prob fcst 255/255',
        'APCP:surface:36-42 hour acc fcst:',
    ]
    entries = parse_noaa_idx('\n'.join(f'{i + 1}:{i * 10}:d=2026010100:{line}' for i, line in enumerate(lines)))
    matched = match_nbm_records(entries)
    assert {k: v['start'] for k, v in matched.items()} == {'temp2m': 0, 'psnow': 20, 'pstorm': 40}
    assert match_nbm_amounts(entries, (36, 42))['apcp']['start'] == 70
    assert match_nbm_chance(entries, 42)['start'] == 60 and match_nbm_chance(entries, 48) is None
    assert [nbm_amount_window(s) for s in (1, 36, 39, 42, 45, 198)] == [
        (0, 1), (35, 36), (36, 42), (36, 42), (42, 48), (192, 198)]
    # Every step lies inside one period, and none is counted twice
    steps = [0] + nbm_steps()
    assert all(nbm_amount_window(b)[0] <= a < b <= nbm_amount_window(b)[1] for a, b in zip(steps, steps[1:]))

    assert straighten_rows(np.array([[1, 2, 3], [6, 5, 4], [7, 8, 9]])).tolist() == [[1, 2, 3], [4, 5, 6], [7, 8, 9]]
    u, v = wind_components(np.array([5.0, 5.0]), np.array([270.0, 0.0]))
    assert np.allclose(u, [5, 0], atol=1e-5) and np.allclose(v, [0, -5], atol=1e-5)
    chances = {'prain': np.array([60.0, 10, 0, 0, 0]), 'psnow': np.array([30.0, 80, 0, 0, 0]),
               'pstorm': np.array([0.0, 0, 0, 0, 90])}
    wx = compute_wx_nbm(np.array([2.0, 0.2, 0.2, 0.0, 0.0]), chances, np.array([5.0, 0, -5, 5, 25]))
    assert wx.tolist() == [32, 41, 41, 0, 70], wx

    kinds = compute_wx_hrdps(np.array([2.0, 0.2, 0.2, 0.2, 6.0, 0.0]), np.array([101.0, 212, 308, 405, 0, 405]),
                             np.array([5.0, -2, -2, -5, 9, -5]))
    assert kinds.tolist() == [32, 61, 51, 41, 33, 0], kinds
    icon = compute_wx_icon(np.array([2.0, 0.2, 0.2, 0.0, 0.0, 0.2]), np.array([63.0, 66, 85, 45, 95, 3]),
                           np.array([5.0, -1, -1, 3, 20, -4]))
    assert icon.tolist() == [32, 61, 41, 12, 70, 41], icon

    lines = [
        'APCP:surface:60-75 min acc fcst:', 'PRATE:surface:75 min fcst:', 'APCP:surface:75-90 min acc fcst:',
        'APCP:surface:0-90 min acc fcst:', 'HAIL:entire atmosphere:5-6 hour max fcst:', 'HAIL:surface:5-6 hour max fcst:',
        'LTNG:entire atmosphere:6 hour fcst:', 'MASSDEN:8 m above ground:6 hour fcst:',
    ]
    entries = parse_noaa_idx('\n'.join(f'{i + 1}:{i * 10}:d=2026010100:{line}' for i, line in enumerate(lines)))
    assert {k: v['start'] for k, v in match_quarter_records(entries).items()} == {75: 0, 90: 20}
    storm = match_noaa_records(entries, 'hrrr')
    assert {k: storm[k]['start'] for k in ('hail', 'lightning', 'smoke')} == {'hail': 50, 'lightning': 60, 'smoke': 70}
    assert 'smoke' not in match_noaa_records(entries, 'gfs')
    assert hrrr_quarter_url('2026010106', 2).endswith('/hrrr.t06z.wrfsubhf02.grib2')

    lines = [
        'PMTC:surface:24 hour fcst:aerosol=Dust dry:aerosol_size <1e-05:',
        'PMTF:surface:24 hour fcst:aerosol=Sea salt dry:aerosol_size <2.5e-06:',
        'PMTC:surface:24 hour fcst:aerosol=Total aerosol:aerosol_size <1e-05:',
        'PMTF:surface:24 hour fcst:aerosol=Total aerosol:aerosol_size <2.5e-06:',
        'COLMD:entire atmosphere:24 hour fcst:aerosol=Total aerosol:aerosol_size <1e-05:',
    ]
    entries = parse_noaa_idx('\n'.join(f'{i + 1}:{i * 10}:d=2026010100:{line}' for i, line in enumerate(lines)))
    matched = match_extra_records(entries, 'aero')
    assert {k: v['start'] for k, v in matched.items()} == {'dust': 0, 'pm10': 20, 'pm25': 30}, matched

    assert aero_layers({k: np.array([44.1]) for k in ('pm25', 'pm10', 'dust')})['pm25'][0].tolist() == [44.1]

    # Noon in midsummer in Sydney, where the UV index is about 12 under a clear sky, and midnight there
    sydney = ([-33.9], [151.2])
    noon, night = (sun_heights(datetime(2026, 12, 21, h, tzinfo=timezone.utc), *sydney)[0][0] for h in (2, 14))
    clear, half = uv_base(np.array([290.0, 290]), np.array([0.0, 0]), np.array([4.0, 2]), np.array([4.0, 4]))
    assert 11 < clear * noon ** 2.42 < 13.5 and abs(half / clear - 0.5) < 1e-6 and night < 0
    dark = uv_base(np.array([300.0]), np.array([1000.0]), np.array([0.0]), np.array([0.0]))
    assert abs(dark[0] - 12.5 * 1.06) < 1e-3
    world = {k: np.full((721, 1440), v, np.float32) for k, v in
             (('temp2m', 283.15), ('height', 0.0), ('ozone', 300.0), ('uvb', 1.0), ('uvbclear', 1.0))}
    for i, member in enumerate(GEFS_MEMBERS):
        world[f'member-{member}'] = np.full((721, 1440), 0.6 if i < 10 else 0.4, np.float32)

    class Usual:
        def at(self, when: datetime) -> Any:
            assert (when.day, when.hour) == (1, 12)
            return np.full((721, 1440), 7.0)

    outlook = outlook_layers(world, datetime(2026, 1, 1, 6, tzinfo=timezone.utc), 6, Usual())  # type: ignore[arg-type]
    assert abs(outlook['pop'][0][0, 0] - 1000 / 31) < 0.01 and abs(outlook['anomaly'][0][0, 0] - 3) < 0.01
    assert outlook['uv'][0].max() > 10 and outlook['uv'][0][0].max() == 0, 'no sun at the north pole in January'

    nan = np.nan
    sea = wave_layers({
        'wave': np.array([1.0, 2.0, nan, 1.0]), 'waveperiod': np.array([8.0, 9, nan, 8]),
        'wavedir': np.array([350.0, 10, nan, 90]), 'swell': np.array([0.5, nan, nan, nan]),
        'swellperiod': np.array([9.0, nan, nan, nan]), 'swelldir': np.array([0.0, nan, nan, nan]),
        'skin': np.array([283.15, 288.15, 300, 250]), 'u10': np.zeros(4), 'v10': np.zeros(4),
    })
    assert np.allclose(sea['swell'][0], [0.5, 0, nan, 0], equal_nan=True)
    assert np.allclose(sea['seatemp'][0], [10, 15, nan, nan], equal_nan=True), 'land and ice have no water temperature'
    assert abs(sea['wavedir'][0][0] + sea['wavedir'][0][1]) < 1e-6 and sea['wavedir'][1][0] < 0


def main() -> None:
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(levelname)s %(message)s')
    parser = argparse.ArgumentParser(description='Standalone GRIB2 -> .i16.gz -> Cloudflare R2 ingester')
    parser.add_argument('--model', choices=('gfs', 'ecmwf', 'hrrr', 'aifs', 'nbm', 'hrdps', 'icon', 'wave', 'aero', 'outlook'),
                        default='gfs')
    parser.add_argument('--run', default=None, help='Explicit run dir YYYYMMDDHH (optional)')
    parser.add_argument('--keep-runs', type=int, default=2)
    parser.add_argument('--hrrr-max-hour', type=int, default=18)
    parser.add_argument('--ecmwf-scda', action='store_true', help='Also ingest ECMWF 06/18z scda runs')
    parser.add_argument('--workers', type=int, default=8)
    parser.add_argument('--out-dir', type=Path, default=None, help='Write locally instead of uploading to R2')
    parser.add_argument('--check-url', default=None,
                        help='Public base URL whose latest.json is checked before downloading; may contain {model}')
    parser.add_argument('--check', default=None, metavar='MODELS',
                        help='Only report which of these comma-separated models have a new run (stdlib only)')
    parser.add_argument('--force-models', default='', metavar='MODELS',
                        help='With --check: report these comma-separated models whatever is published')
    parser.add_argument('--discover-only', action='store_true', help='Probe AWS Open Data and print matched vars/size')
    parser.add_argument('--force', action='store_true', help='Re-ingest even if R2 already has this run')
    parser.add_argument('--self-test', action='store_true', help='Run stdlib encoder/decoder round-trip check')
    args = parser.parse_args()

    if args.self_test:
        run_self_test()
        return
    if args.check:
        if not args.check_url:
            parser.error('--check needs --check-url')
        due = check_models([m for m in args.check.split(',') if m], args.check_url, args.force_models.split(','))
        print(f'models={json.dumps(due)}')
        if os.environ.get('GITHUB_OUTPUT'):
            with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as fh:
                fh.write(f'models={json.dumps(due)}\n')
        return
    _run_ingest(args)


if __name__ == '__main__':
    main()
