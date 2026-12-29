"""
Fail when the live forecast data is too old or can't be read, so GitHub emails the owner.

Usage:
    python pipeline/check_age.py 'https://theweatherprobably-{model}.pages.dev'
"""

import json
import sys
import time
import urllib.request
from datetime import datetime, timezone
from typing import Optional

# Hours since the run's start time. Healthy data peaks at about 3 (HRRR), 8 (NBM), 11 (HRDPS, ICON, wave), 12 (GFS, AIFS),
# 14 (aero, outlook) and 22 (ECMWF); the rest is slack for jobs that start late, and for HRRR slowing down when uploads are refused.
# Looser than STALE_AFTER_H in src/weather/summary.ts, which only marks the run as late.
MAX_AGE_H = {'gfs': 20, 'ecmwf': 32, 'hrrr': 12, 'aifs': 20, 'nbm': 16, 'hrdps': 19, 'icon': 19, 'wave': 19, 'aero': 21, 'outlook': 21}
TRIES = 3


def fetch_run(base_url: str, model: str) -> datetime:
    req = urllib.request.Request(f'{base_url}/forecast/{model}/latest.json', headers={'User-Agent': 'weather-check/1.0'})
    with urllib.request.urlopen(req, timeout=20) as resp:
        run_dir = json.load(resp)['dir']
    return datetime.strptime(run_dir, '%Y%m%d%H').replace(tzinfo=timezone.utc)


def find_problem(model: str, run: datetime, now: datetime) -> Optional[str]:
    age_h = (now - run).total_seconds() / 3600
    if age_h <= MAX_AGE_H[model]:
        return None
    return f'{model.upper()} data is {age_h:.0f} h old (limit {MAX_AGE_H[model]} h). Updates may have stopped.'


def check(base_url: str, model: str) -> Optional[str]:
    for attempt in range(1, TRIES + 1):
        try:
            run = fetch_run(base_url, model)
            break
        except Exception as err:  # any failure to read it means the app can't either
            if attempt == TRIES:
                return f'{model.upper()} data could not be read: {err}'
            time.sleep(5 * attempt)
    print(f'{model}: live run {run:%Y-%m-%d %H:%M} UTC')
    return find_problem(model, run, datetime.now(timezone.utc))


def main() -> None:
    problems = [p for m in MAX_AGE_H if (p := check(sys.argv[1].format(model=m), m))]
    for problem in problems:
        print(f'::error title=Forecast data::{problem}')
    sys.exit(1 if problems else 0)


if __name__ == '__main__':
    main()
