"""Phase 0 source verification for The Season, Probably.

Checks that every upstream data source (NOAA S3, CPC NMME/GIS, NCEI OISST,
NOAA PSL MJO, NSIDC Sea Ice v4 & IMS Snow, USDM, Copernicus C3S) is reachable
and reports its HTTP status and approximate size.

Usage:
    python3 pipeline/check_longrange_sources.py
"""

from __future__ import annotations

import datetime as dt
import sys
import urllib.error
import urllib.request
from typing import List, Tuple

UA = 'the-season-probably-probe/0.1'


def probe(name: str, url: str, method: str = 'HEAD') -> Tuple[str, bool, str]:
    req = urllib.request.Request(url, method=method, headers={'User-Agent': UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            size = resp.headers.get('Content-Length') or '?'
            return name, 200 <= resp.status < 300, f'HTTP {resp.status} ({size} bytes)'
    except urllib.error.HTTPError as exc:
        return name, False, f'HTTP {exc.code}'
    except Exception as exc:  # noqa: BLE001
        return name, False, str(exc)


def main() -> int:
    yesterday = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=1)).strftime('%Y%m%d')
    ym = yesterday[:6]
    year = yesterday[:4]

    checks: List[Tuple[str, str, str]] = [
        ('GEFS 35-day 00Z (.idx f840)',
         f'https://noaa-gefs-pds.s3.amazonaws.com/gefs.{yesterday}/00/atmos/pgrb2ap5/gep01.t00z.pgrb2a.0p50.f840.idx',
         'HEAD'),
        ('GEFSv12 reforecast (2010-01-06 tmp_2m .idx)',
         'https://noaa-gefs-retrospective.s3.amazonaws.com/GEFSv12/reforecast/2010/2010010600/c00/Days%3A10-35/tmp_2m_2010010600_c00.grib2.idx',
         'HEAD'),
        ('CFSv2 monthly flxf (.idx)',
         f'https://noaa-cfs-pds.s3.amazonaws.com/cfs.{yesterday}/00/monthly_grib_01/flxf.01.{yesterday}00.{ym}.avrg.grib.grb2.idx',
         'HEAD'),
        ('CPC NMME CFSv2 climatology (tmp2m Jan)',
         'https://ftp.cpc.ncep.noaa.gov/NMME/clim/CFSv2.tmp2m.01.mon.clim.nc',
         'HEAD'),
        ('CPC NMME calibrated seasonal probs',
         f'https://ftp.cpc.ncep.noaa.gov/NMME/prob/netcdf/tmp2m.{ym}.prob.adj.seas.nc',
         'HEAD'),
        ('Copernicus C3S seasonal catalogue',
         'https://cds.climate.copernicus.eu/api/catalogue/v1/collections/seasonal-postprocessed-single-levels',
         'GET'),
        ('CPC weekly ENSO SST indices',
         'https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for',
         'HEAD'),
        ('CPC ONI index',
         'https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt',
         'HEAD'),
        ('CPC ENSO discussion',
         'https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso_advisory/ensodisc.shtml',
         'HEAD'),
        ('NOAA PSL MJO ROMI (CPC OLR)',
         'https://psl.noaa.gov/mjo/mjoindex/romi.cpcolr.1x.txt',
         'HEAD'),
        ('NCEI OISST v2.1 daily directory',
         f'https://www.ncei.noaa.gov/data/sea-surface-temperature-optimum-interpolation/v2.1/access/avhrr/{ym}/',
         'HEAD'),
        ('NSIDC Sea Ice Index v4.0 (North daily)',
         'https://noaadata.apps.nsidc.org/NOAA/G02135/north/daily/data/N_seaice_extent_daily_v4.0.csv',
         'HEAD'),
        ('NSIDC Sea Ice Index v4.0 (South daily)',
         'https://noaadata.apps.nsidc.org/NOAA/G02135/south/daily/data/S_seaice_extent_daily_v4.0.csv',
         'HEAD'),
        ('NOAA IMS Snow 24 km directory',
         f'https://noaadata.apps.nsidc.org/NOAA/G02156/24km/{year}/',
         'HEAD'),
        ('US Drought Monitor GeoJSON',
         'https://droughtmonitor.unl.edu/data/json/usdm_current.json',
         'HEAD'),
        ('CPC Global Soil Moisture GeoTIFFs',
         'https://ftp.cpc.ncep.noaa.gov/wd51yf/global_monthly/GeoTIFF/monthly/',
         'HEAD'),
        ('CPC official outlooks (Week 3-4 temp KML)',
         'https://ftp.cpc.ncep.noaa.gov/GIS/us_tempprcpfcst/wk34temp_latest.kml',
         'HEAD'),
    ]

    failed = 0
    for name, url, method in checks:
        _, ok, detail = probe(name, url, method)
        mark = 'OK  ' if ok else 'FAIL'
        print(f'[{mark}] {name:<44} {detail}')
        if not ok:
            failed += 1
    print(f'\n{len(checks) - failed}/{len(checks)} sources reachable.')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
