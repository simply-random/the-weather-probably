"""Write src/weather/tides.txt: NOAA's tide prediction stations, one per line (id, latitude, longitude, name).

    python pipeline/build_tides.py
"""
import json
import urllib.request
from pathlib import Path

URL = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions'
OUT = Path(__file__).resolve().parent.parent / 'src' / 'weather' / 'tides.txt'


def main() -> None:
    with urllib.request.urlopen(URL, timeout=120) as res:
        stations = json.load(res)['stations']
    lines = []
    for s in sorted(stations, key=lambda s: s['id']):
        name = ' '.join(s['name'].split())
        lines.append(f"{s['id']}\t{round(s['lat'], 3):g}\t{round(s['lng'], 3):g}\t{name}")
    if len(lines) < 3000:
        raise SystemExit(f'Only {len(lines)} stations: not written')
    OUT.write_text('\n'.join(lines) + '\n', encoding='utf-8', newline='\n')
    print(f'{len(lines)} stations, {OUT.stat().st_size // 1024} KB')


if __name__ == '__main__':
    main()
