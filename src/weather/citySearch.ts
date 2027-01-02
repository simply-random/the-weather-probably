import { cityName, currentLanguage, type Language } from '../i18n';
import { MAP_CITIES } from './cities';
import citiesUrl from './cities.txt?url';

/** Names in the other languages, by path; built together with cities.txt and line for line the same places. */
const NAME_URLS = import.meta.glob<string>('./cities.*.txt', { query: '?url', import: 'default', eager: true });

export interface CityResult {
  name: string;
  subtitle: string;
  lon: number;
  lat: number;
}

interface City {
  /** Main name first; `plain` holds the same names in comparison form. */
  names: string[];
  plain: string[];
  region: Region;
  lat: number;
  lon: number;
}

interface Region {
  label: string;
  words: string[];
}

const MAX_RESULTS = 6;

/** Lower case without accents or punctuation, so "Sao Paulo", "são paulo" and "St. Louis"/"Saint Louis" all match. */
export function plainText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/['’.]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^st /, 'saint ');
}

/** "State, Country" in another language. `codes` ends with the country's two and three letter codes. */
function localRegion(english: string, codes: string, localState: string, countryNames: Intl.DisplayNames): string {
  const code = codes.match(/(?:^| )([A-Z]{2}) [A-Z]{3}(?: UK)?$/)?.[1];
  const comma = english.lastIndexOf(', ');
  const state = localState || (comma < 0 ? '' : english.slice(0, comma));
  const country = (code && countryNames.of(code)) || english.slice(comma < 0 ? 0 : comma + 2);
  return state ? `${state}, ${country}` : country;
}

/** Read the files written by pipeline/build_cities.py; cities come most populous first. */
export function parseCities(text: string, localNames = '', language: Language = 'en'): City[] {
  const [head, ...lines] = text.split(/\r?\n/);
  const [localHead, ...localLines] = localNames.split(/\r?\n/);
  const localStates = localHead.split('\t');
  const countryNames = language === 'en' ? null : new Intl.DisplayNames(language, { type: 'region' });
  const regions = head.split('\t').map((r, i): Region => {
    const [english, extra = ''] = r.split(';');
    const label = countryNames ? localRegion(english, extra, localStates[i], countryNames) : english;
    return { label, words: plainText(`${label} ${english} ${extra}`).split(' ') };
  });
  return lines.map((line, i) => {
    const [field, region, lat, lon] = line.split('\t');
    const names = field.split(';');
    const localName = localLines[i];
    if (localName) names.unshift(localName);
    return { names, plain: names.map(plainText), region: regions[Number(region)], lat: Number(lat), lon: Number(lon) };
  });
}

/** How far down a match ranks relative to its place by population: whole names first, then beginnings of names. */
function matchWeight(name: string, query: string): number {
  if (name === query) return 0.2;
  if (name.startsWith(query)) return 1;
  return name.includes(` ${query}`) ? 4 : Infinity;
}

/** Search by name, optionally followed by a state or country: "portland", "Portland, ME", "paris texas". */
export function findCities(cities: City[], query: string): CityResult[] {
  const comma = query.indexOf(',');
  const nameWords = plainText(comma < 0 ? query : query.slice(0, comma)).split(' ').filter(Boolean);
  const hint = comma < 0 ? [] : plainText(query.slice(comma)).split(' ').filter(Boolean);
  // Without a comma, trailing words may belong to the region instead of the name
  const fewest = comma < 0 ? 1 : nameWords.length;
  for (let n = nameWords.length; n >= Math.max(1, fewest); n -= 1) {
    const name = nameWords.slice(0, n).join(' ');
    const regionWords = [...nameWords.slice(n), ...hint];
    const hits: Array<{ rank: number; city: City; nameIdx: number }> = [];
    cities.forEach((city, i) => {
      let nameIdx = 0;
      let weight = Infinity;
      city.plain.forEach((p, k) => {
        const w = matchWeight(p, name);
        if (w < weight) {
          weight = w;
          nameIdx = k;
        }
      });
      if (weight === Infinity) return;
      if (!regionWords.every((w) => city.region.words.some((r) => r.startsWith(w)))) return;
      hits.push({ rank: (i + 1) * weight, city, nameIdx });
    });
    if (hits.length) {
      return hits
        .sort((a, b) => a.rank - b.rank)
        .slice(0, MAX_RESULTS)
        .map(({ city, nameIdx }) => ({
          name: city.names[nameIdx],
          subtitle: city.region.label,
          lon: city.lon,
          lat: city.lat,
        }));
    }
  }
  return [];
}

const lists = new Map<Language, Promise<City[]>>();

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`City list unavailable (${res.status})`);
  return res.text();
}

/** Download the city list (about 1 MB, once); call early so it is ready when the user has typed something. */
export function loadCities(): Promise<City[]> {
  const language = currentLanguage();
  const known = lists.get(language);
  if (known) return known;
  const namesUrl = NAME_URLS[`./cities.${language}.txt`];
  const list = Promise.all([fetchText(citiesUrl), namesUrl ? fetchText(namesUrl) : ''])
    .then(([cities, names]) => parseCities(cities, names, language));
  lists.set(language, list);
  list.catch(() => lists.delete(language));
  return list;
}

/** Cities matching `query`, from our own list, or from the few built into the app if that can't be loaded. */
export async function searchCities(query: string): Promise<CityResult[]> {
  if (plainText(query).length < 2) return [];
  const cities = await loadCities().catch(() =>
    MAP_CITIES.map((c): City => ({
      names: [cityName(c.name), c.name],
      plain: [plainText(cityName(c.name)), plainText(c.name)],
      region: { label: '', words: [] },
      lat: c.lat,
      lon: c.lon,
    })),
  );
  return findCities(cities, query);
}

/** Photon result types that are places with their own weather, rather than addresses or buildings. */
const PLACE_TYPES = new Set(['city', 'district', 'locality', 'county', 'state', 'other']);

/** The app's languages that Photon can answer in. */
const PHOTON_LANGUAGES = new Set<Language>(['en', 'de', 'fr']);

/**
 * Optional self-hosted Photon geocoder (set via `VITE_PHOTON_BASE_URL`).
 * When unset, stays 100% local using the bundled GeoNames list (CC BY 4.0) with no third-party API calls.
 */
export async function searchMorePlaces(query: string, signal?: AbortSignal): Promise<CityResult[]> {
  const photonBase = (import.meta.env.VITE_PHOTON_BASE_URL || '').replace(/\/+$/, '');
  if (!photonBase) return searchCities(query);
  const language = currentLanguage();
  const lang = PHOTON_LANGUAGES.has(language) ? language : 'en';
  const params = new URLSearchParams({ q: query.trim(), lang, limit: '15' });
  const res = await fetch(`${photonBase}/api/?${params.toString()}`, { signal });
  if (!res.ok) throw new Error(`Place search unavailable (${res.status})`);
  const data = await res.json();
  const byLabel = new Map<string, CityResult>();
  for (const f of data?.features ?? []) {
    const [lon, lat] = f.geometry?.coordinates ?? [];
    const p = f.properties ?? {};
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || !p.name || !PLACE_TYPES.has(p.type)) continue;
    const subtitle = [p.state, p.country].filter(Boolean).join(', ');
    const label = `${p.name}|${subtitle}`;
    if (!byLabel.has(label)) byLabel.set(label, { name: p.name, subtitle, lon, lat });
  }
  return Array.from(byLabel.values()).slice(0, MAX_RESULTS);
}
