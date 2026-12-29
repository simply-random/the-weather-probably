"""
Build the app's place lists (src/weather/cities*.txt) from GeoNames (https://www.geonames.org, CC BY 4.0).

    python pipeline/build_cities.py [--cache DIR]

Rerun it by hand to refresh the lists. Needs `pip install opencc-python-reimplemented` (Chinese names are often only
given in traditional characters); downloads about 200 MB, kept in --cache if given.

cities.txt, tab-separated UTF-8:
    line 1    every region as "State, Country;extra search words"
    others    names (";" between the main name and other names), region number, latitude, longitude,
              from the most to the least populous
cities.<language>.txt has the names in one of the app's languages, line for line the same places:
    line 1    state of each region, tab-separated (the browser knows country names)
    others    the city's name
An empty entry means GeoNames has no name in that language, or it is the same as the main one.
"""

from __future__ import annotations

import argparse
import io
import tempfile
import unicodedata
import urllib.request
import zipfile
from pathlib import Path
from typing import Dict, Iterator, List, Tuple

from opencc import OpenCC

BASE = 'https://download.geonames.org/export/dump/'
OUT = Path(__file__).resolve().parent.parent / 'src' / 'weather' / 'cities.txt'
# Abandoned, historical and destroyed places
SKIP_CODES = {'PPLH', 'PPLQ', 'PPLW'}
# Local-language names are only worth their size for larger cities; English ones are kept for all
LOCAL_NAMES_MIN_POPULATION = 50_000
MAX_OTHER_NAMES = 4
# Languages of the app besides English (src/i18n), and the GeoNames codes for each, best first
APP_LANGUAGES = {
    'de': ['de'],
    'es': ['es'],
    'fr': ['fr'],
    'it': ['it'],
    'ja': ['ja'],
    'ko': ['ko'],
    'pt': ['pt-BR', 'pt'],
    'zh': ['zh-Hans', 'zh-CN', 'zh'],
}
# Character ranges a name must use at least once: kana and ideographs, hangul
IDEOGRAPHS = ('\u4e00', '\u9fff')
SCRIPTS = {'ja': [('\u3041', '\u30ff'), IDEOGRAPHS], 'ko': [('\uac00', '\ud7a3')], 'zh': [IDEOGRAPHS]}


def fetch(name: str, cache: Path) -> Path:
    path = cache / name
    if not path.exists():
        part = path.with_suffix('.part')
        req = urllib.request.Request(BASE + name, headers={'User-Agent': 'TheWeatherProbably-Cities/1.0'})
        with urllib.request.urlopen(req, timeout=60) as resp, open(part, 'wb') as fh:
            while chunk := resp.read(1 << 20):
                fh.write(chunk)
        part.replace(path)
    return path


def zip_rows(path: Path, member: str) -> Iterator[List[str]]:
    with zipfile.ZipFile(path) as zf, zf.open(member) as fh:
        for line in io.TextIOWrapper(fh, encoding='utf-8'):
            yield line.rstrip('\n').split('\t')


def text_rows(path: Path) -> Iterator[List[str]]:
    for line in path.read_text(encoding='utf-8').splitlines():
        if line and not line.startswith('#'):
            yield line.split('\t')


def plain(name: str) -> str:
    """Comparison form: names equal after this are found by the same search."""
    decomposed = unicodedata.normalize('NFD', name.lower())
    return ''.join(c for c in decomposed if c.isalnum())


def fits(name: str, lang: str) -> bool:
    """False for names in the wrong script, such as romanised Japanese."""
    return lang not in SCRIPTS or any(first <= c <= last for c in name for first, last in SCRIPTS[lang])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--cache', type=Path, default=None)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        cache = args.cache or Path(tmp)
        cache.mkdir(parents=True, exist_ok=True)
        build(cache)


def build(cache: Path) -> None:
    countries = {r[0]: r for r in text_rows(fetch('countryInfo.txt', cache))}
    states = {r[0]: r[1] for r in text_rows(fetch('admin1CodesASCII.txt', cache))}
    cities = [r for r in zip_rows(fetch('cities5000.zip', cache), 'cities5000.txt') if r[7] not in SKIP_CODES]
    cities.sort(key=lambda r: -int(r[14]))

    wanted: Dict[str, set] = {}
    for r in cities:
        langs = {'en'}
        if int(r[14]) >= LOCAL_NAMES_MIN_POPULATION and r[8] in countries:
            langs.add(countries[r[8]][15].split(',')[0].split('-')[0])
        wanted[r[0]] = langs
    others: Dict[str, List[str]] = {}
    state_ids = {r[0]: r[3] for r in text_rows(fetch('admin1CodesASCII.txt', cache))}
    localized = {r[0] for r in cities} | set(state_ids.values()) 
    codes = {code: (lang, i) for lang, group in APP_LANGUAGES.items() for i, code in enumerate(group)}
    main_names = {r[0]: r[1] for r in cities}
    # (geonameid, language) -> (rank, name). Editors add a name where it differs, so the main name is the last choice.
    local: Dict[Tuple[str, str], Tuple[Tuple[int, bool, bool, bool], str]] = {}
    to_simplified = OpenCC('t2s').convert
    for alt in zip_rows(fetch('alternateNamesV2.zip', cache), 'alternateNamesV2.txt'):
        # id, geonameid, language, name, preferred, short, colloquial, historic
        if alt[2] in codes and alt[1] in localized and '1' not in alt[6:8]:
            lang, order = codes[alt[2]]
            name = to_simplified(alt[3]) if lang == 'zh' else alt[3].replace('\t', ' ')
            found = ((order, alt[5] == '1', alt[4] != '1', name == main_names.get(alt[1])), name)
            if fits(name, lang) and ((alt[1], lang) not in local or found[0] < local[alt[1], lang][0]):
                local[alt[1], lang] = found
        if alt[2] in wanted.get(alt[1], ()) and not (alt[6:7] == ['1'] or alt[7:8] == ['1']):
            names = others.setdefault(alt[1], [])
            names.insert(0, alt[3]) if alt[4] == '1' else names.append(alt[3])

    def local_name(place_id: str, lang: str, default: str) -> str:
        return local.get((place_id, lang), (None, default))[1]

    regions: Dict[str, int] = {}
    region_states: List[Tuple[str, str]] = []
    lines = []
    for r in cities:
        country = countries.get(r[8])
        state = states.get(f'{r[8]}.{r[10]}', '')
        words = [r[8]] + ([country[1]] if country else []) + (['UK'] if r[8] == 'GB' else [])
        if r[10].isalpha():
            words.insert(0, r[10])
        region = ', '.join(p for p in (state, country[4] if country else '') if p) + ';' + ' '.join(words)
        if region not in regions:
            region_states.append((state_ids.get(f'{r[8]}.{r[10]}', ''), state))
        names, seen = [r[1]], {plain(r[1])}
        for name in others.get(r[0], []):
            if plain(name) and plain(name) not in seen and len(names) <= MAX_OTHER_NAMES:
                seen.add(plain(name))
                names.append(name)
        field = ';'.join(n.replace(';', ',').replace('\t', ' ') for n in names)
        lines.append(f'{field}\t{regions.setdefault(region, len(regions))}\t{float(r[4]):.2f}\t{float(r[5]):.2f}')
    OUT.write_bytes('\n'.join(['\t'.join(regions)] + lines).encode('utf-8'))
    print(f'{OUT}: {len(lines)} places, {len(regions)} regions, {OUT.stat().st_size / 1e6:.2f} MB')
    for lang in APP_LANGUAGES:
        labels = [local_name(place_id, lang, state) for place_id, state in region_states]
        labels = ['' if label == state else label for label, (_, state) in zip(labels, region_states)]
        names = [local_name(r[0], lang, r[1]) for r in cities]
        lines = ['' if name == r[1] else name for name, r in zip(names, cities)]
        path = OUT.with_name(f'cities.{lang}.txt')
        path.write_bytes('\n'.join(['\t'.join(labels)] + lines).encode('utf-8'))
        print(f'{path.name}: {sum(map(bool, lines))} names, {path.stat().st_size / 1e6:.2f} MB')


if __name__ == '__main__':
    main()
