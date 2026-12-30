"""
Fail when live forecast data is too old or can't be read, so GitHub emails the owner.

Usage:
    python pipeline/check_age.py 'https://theweatherprobably-{model}.pages.dev'
    python pipeline/check_age.py --season 'https://theseasonprobably-{model}.pages.dev'
    python pipeline/check_age.py --self-test
"""

import argparse
import json
import sys
import time
import urllib.request
from datetime import datetime, timezone
from typing import Dict, Optional, Tuple

# Hours since the run's start time. Healthy data peaks at about 3 (HRRR), 8 (NBM), 11 (HRDPS, ICON, wave), 12 (GFS, AIFS),
# 14 (aero, outlook) and 22 (ECMWF); the rest is slack for jobs that start late, and for HRRR slowing down when uploads are refused.
# Looser than STALE_AFTER_H in src/weather/summary.ts, which only marks the run as late.
MAX_AGE_H = {
    'gfs': 20, 'ecmwf': 32, 'hrrr': 12, 'aifs': 20, 'nbm': 16,
    'hrdps': 19, 'icon': 19, 'wave': 19, 'aero': 21, 'outlook': 21,
}

# Season app endpoints: project -> (relative path, JSON timestamp key, max age in hours)
# GEFS 35-day (f840) 00Z files land on NOAA S3 at ~03:15 UTC the *next* day (~27 h after initTime),
# so a healthy daily ingest peaks at ~53–58 h old right before the next day's run.
SEASON_CHECKS: Dict[str, Tuple[str, str, int]] = {
    's2s': ('longrange/gefs/latest.json', 'initTime', 72),
    'seasonal': ('longrange/cfs/latest.json', 'initTime', 48),
    'signals': ('signals/enso_status.json', 'updated', 48),
}

TRIES = 3


def parse_timestamp(raw: str) -> datetime:
    if len(raw) == 10 and raw.isdigit():
        return datetime.strptime(raw, '%Y%m%d%H').replace(tzinfo=timezone.utc)
    return datetime.fromisoformat(raw.replace('Z', '+00:00')).astimezone(timezone.utc)


def fetch_run(base_url: str, model: str) -> datetime:
    req = urllib.request.Request(f'{base_url}/forecast/{model}/latest.json', headers={'User-Agent': 'weather-check/1.0'})
    with urllib.request.urlopen(req, timeout=20) as resp:
        run_dir = json.load(resp)['dir']
    return parse_timestamp(run_dir)


def fetch_season_time(base_url: str, rel_path: str, key: str) -> datetime:
    req = urllib.request.Request(f'{base_url}/{rel_path}', headers={'User-Agent': 'season-check/1.0'})
    with urllib.request.urlopen(req, timeout=20) as resp:
        data = json.load(resp)
    return parse_timestamp(data[key])


def find_problem(name: str, run: datetime, now: datetime, max_age_h: int) -> Optional[str]:
    age_h = (now - run).total_seconds() / 3600
    if age_h <= max_age_h:
        return None
    return f'{name.upper()} data is {age_h:.0f} h old (limit {max_age_h} h). Updates may have stopped.'


def check_with_retries(name: str, fetcher, max_age_h: int) -> Optional[str]:
    for attempt in range(1, TRIES + 1):
        try:
            run = fetcher()
            break
        except Exception as err:  # any failure to read it means the app can't either
            if attempt == TRIES:
                return f'{name.upper()} data could not be read: {err}'
            time.sleep(5 * attempt)
    print(f'{name}: live run {run:%Y-%m-%d %H:%M} UTC')
    return find_problem(name, run, datetime.now(timezone.utc), max_age_h)


def run_self_test() -> None:
    now = datetime(2026, 12, 29, 12, 0, tzinfo=timezone.utc)
    assert parse_timestamp('2026122900') == datetime(2026, 12, 29, 0, 0, tzinfo=timezone.utc)
    assert parse_timestamp('2026-12-28T13:30:00Z') == datetime(2026, 12, 28, 13, 30, tzinfo=timezone.utc)
    assert find_problem('s2s', datetime(2026, 12, 27, 6, 0, tzinfo=timezone.utc), now, 72) is None
    assert find_problem('s2s', datetime(2026, 12, 26, 6, 0, tzinfo=timezone.utc), now, 72) is not None
    print('check_age self-test passed.')


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('url_template', nargs='?', default='https://theweatherprobably-{model}.pages.dev')
    ap.add_argument('--season', action='store_true', help='Check The Season, Probably data projects instead of weather')
    ap.add_argument('--self-test', action='store_true')
    args = ap.parse_args()

    if args.self_test:
        run_self_test()
        return

    problems = []
    if args.season:
        for proj, (rel_path, key, limit) in SEASON_CHECKS.items():
            base = args.url_template.format(model=proj)
            if p := check_with_retries(proj, lambda b=base, r=rel_path, k=key: fetch_season_time(b, r, k), limit):
                problems.append(p)
    else:
        for m, limit in MAX_AGE_H.items():
            base = args.url_template.format(model=m)
            if p := check_with_retries(m, lambda b=base, mod=m: fetch_run(b, mod), limit):
                problems.append(p)

    for problem in problems:
        print(f'::error title=Forecast data::{problem}')
    sys.exit(1 if problems else 0)


if __name__ == '__main__':
    main()
