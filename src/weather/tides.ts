import tidesUrl from './tides.txt?url';

/** NOAA's tide predictions for the US and its territories, and a few places beyond. */

const HOUR_MS = 3600e3;
const DAY_MS = 24 * HOUR_MS;
/** Tides differ a lot along a coast, so a station further off than this says little. */
const MAX_KM = 40;
const KM_PER_DEG = 111.2;

export interface TideStation {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

/** A high or low water. */
export interface TideTurn {
  t: number;
  /** Metres above the mean of the daily lowest waters, which US charts count from. */
  height: number;
  high: boolean;
}

export interface Tides {
  station: TideStation;
  km: number;
  turns: TideTurn[];
}

/** Rough boxes around the stations (west, south, east, north), so that nobody else downloads their list. */
const AREAS = [
  [-180, 7, -59, 73],
  [130, -16, 180, 25],
  [-180, -16, -140, 25],
];

export const inTideArea = (lon: number, lat: number) =>
  AREAS.some(([w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n);

/** Read the file written by pipeline/build_tides.py. */
export function parseStations(text: string): TideStation[] {
  return text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [id, lat, lon, name] = line.split('\t');
      return { id, name, lat: Number(lat), lon: Number(lon) };
    });
}

export function nearestStation(stations: TideStation[], lon: number, lat: number): { station: TideStation; km: number } | null {
  let best: { station: TideStation; km: number } | null = null;
  const shrink = Math.cos((lat * Math.PI) / 180);
  for (const station of stations) {
    const east = ((((station.lon - lon + 180) % 360) + 360) % 360) - 180;
    const km = KM_PER_DEG * Math.hypot(station.lat - lat, east * shrink);
    if (km <= MAX_KM && !(best && best.km <= km)) best = { station, km };
  }
  return best;
}

export function parseTurns(data: unknown): TideTurn[] {
  const rows = (data as { predictions?: Array<{ t: string; v: string; type: string }> } | null)?.predictions;
  if (!Array.isArray(rows)) throw new Error('Tide predictions were malformed');
  return rows.map(({ t, v, type }) => ({ t: Date.parse(`${t.replace(' ', 'T')}Z`), height: Number(v), high: type.startsWith('H') }));
}

let stationList: Promise<TideStation[]> | null = null;

function loadStations(): Promise<TideStation[]> {
  stationList ??= fetch(tidesUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`Tide stations unavailable (${res.status})`);
      return res.text();
    })
    .then(parseStations);
  stationList.catch(() => (stationList = null));
  return stationList;
}

/** Whole days are asked for, so that stepping through the hours of one doesn't ask again. */
export const tideDay = (ms: number) => Math.floor(ms / DAY_MS);

/** Highs and lows from the day before `day` (days since 1970 in UTC) to two after; null away from the stations. */
export async function fetchTides(lon: number, lat: number, day: number): Promise<Tides | null> {
  if (!inTideArea(lon, lat)) return null;
  const near = nearestStation(await loadStations(), lon, lat);
  if (!near) return null;
  const params = new URLSearchParams({
    product: 'predictions',
    begin_date: new Date((day - 1) * DAY_MS).toISOString().slice(0, 10).replaceAll('-', ''),
    range: '96',
    datum: 'MLLW',
    station: near.station.id,
    time_zone: 'gmt',
    units: 'metric',
    interval: 'hilo',
    format: 'json',
  });
  const res = await fetch(`https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?${params}`);
  if (!res.ok) throw new Error(`Tide predictions unavailable (${res.status})`);
  return { ...near, turns: parseTurns(await res.json()) };
}

/** Height between two turns, which the water follows about like a cosine; NaN outside them. */
export function tideAt(turns: TideTurn[], ms: number): number {
  const i = turns.findIndex((turn) => turn.t > ms);
  if (i < 1) return NaN;
  const [a, b] = [turns[i - 1], turns[i]];
  const share = (1 - Math.cos((Math.PI * (ms - a.t)) / (b.t - a.t))) / 2;
  return a.height + (b.height - a.height) * share;
}
