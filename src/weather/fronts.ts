import type { FeatureCollection, LineString } from 'geojson';

export type FrontKind = 'cold' | 'warm' | 'stationary' | 'occluded';

export interface FrontChart {
  /** The moment the chart shows. */
  timeMs: number;
  fronts: FeatureCollection<LineString, { kind: FrontKind }>;
}

/** Charts are up to 6 hours apart; one further than this from the selected time would show fronts in the wrong place. */
const MAX_GAP_MS = 3 * 3600e3;
const PRODUCTS_URL = 'https://api.weather.gov/products';
const KINDS: Record<string, FrontKind> = { COLD: 'cold', WARM: 'warm', STNRY: 'stationary', OCFNT: 'occluded' };

/** "4082" is 40N 82W, "39105" 39N 105W, and "4481204" 44.8N 120.4W. Past 180 the longitude runs on westwards. */
function parsePoint(token: string): [number, number] | null {
  if (/^\d{4,5}$/.test(token)) return [-Number(token.slice(2)), Number(token.slice(0, 2))];
  if (/^\d{7}$/.test(token)) return [-Number(token.slice(3)) / 10, Number(token.slice(0, 3)) / 10];
  return null;
}

/** Analyses write MMDDHH, forecasts DDHHMM. The month or year left out is the one closest to when it was issued. */
function parseValidTime(token: string, forecast: boolean, issuedMs: number): number {
  const [a, b, c] = [0, 2, 4].map((i) => Number(token.slice(i, i + 2)));
  const issued = new Date(issuedMs);
  const [year, month] = [issued.getUTCFullYear(), issued.getUTCMonth()];
  const options = [-1, 0, 1].map((k) =>
    forecast ? Date.UTC(year, month + k, a, b, c) : Date.UTC(year + k, a - 1, b, c),
  );
  return options.reduce((best, ms) => (Math.abs(ms - issuedMs) < Math.abs(best - issuedMs) ? ms : best));
}

/** Curve through the points, which are often a degree or more apart. */
export function smoothLine(points: Array<[number, number]>): Array<[number, number]> {
  if (points.length < 3) return points;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    for (let s = 0; s < 6; s += 1) {
      const u = s / 6;
      const at = (k: 0 | 1) =>
        0.5 *
        (2 * p1[k] +
          (p2[k] - p0[k]) * u +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u +
          (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u);
      out.push([at(0), at(1)]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Charts in one NWS "coded surface frontal positions" bulletin. Forecast bulletins hold two. */
export function parseFronts(text: string, issuedMs: number): FrontChart[] {
  const charts: FrontChart[] = [];
  let kind: FrontKind | null = null;
  let points: Array<[number, number]> = [];
  const finish = () => {
    if (kind && points.length > 1) {
      charts[charts.length - 1]?.fronts.features.push({
        type: 'Feature',
        properties: { kind },
        geometry: { type: 'LineString', coordinates: smoothLine(points) },
      });
    }
    kind = null;
    points = [];
  };
  const tokens = text.split(/\s+/);
  tokens.forEach((token, i) => {
    const valid = tokens[i - 1] === 'VALID' && /^(\d{6})Z$/.exec(token);
    if (valid) {
      finish();
      const timeMs = parseValidTime(valid[1], tokens[i - 2] === 'PROG', issuedMs);
      charts.push({ timeMs, fronts: { type: 'FeatureCollection', features: [] } });
      return;
    }
    const point = kind && parsePoint(token);
    if (point) {
      const last = points[points.length - 1];
      if (!last || last[0] !== point[0] || last[1] !== point[1]) points.push(point);
    } else if (/^[A-Z$]+$/.test(token)) {
      finish();
      kind = KINDS[token] ?? null;
    }
  });
  finish();
  return charts.filter((c) => c.fronts.features.length);
}

/** The chart closest to a moment, or null when none is close enough. */
export function chartAt(charts: FrontChart[], timeMs: number): FrontChart | null {
  let best: FrontChart | null = null;
  for (const c of charts) {
    if (Math.abs(c.timeMs - timeMs) < Math.abs((best?.timeMs ?? Infinity) - timeMs)) best = c;
  }
  return best && Math.abs(best.timeMs - timeMs) <= MAX_GAP_MS ? best : null;
}

interface Bulletin {
  id: string;
  issuedMs: number;
}

/** Bulletins never change once issued, so each is downloaded once. */
const parsed = new Map<string, FrontChart[]>();

async function getJson(path: string, signal: AbortSignal): Promise<Record<string, any>> {
  const res = await fetch(`${PRODUCTS_URL}/${path}`, { headers: { Accept: 'application/ld+json' }, signal });
  if (!res.ok) throw new Error(`NWS front charts unavailable (${res.status})`);
  return res.json();
}

async function newestBulletins(location: 'SUS' | 'SRP', wmoId: string, count: number, signal: AbortSignal): Promise<Bulletin[]> {
  const list = (await getJson(`types/COD/locations/${location}`, signal))['@graph'];
  if (!Array.isArray(list)) throw new Error('NWS front chart list was malformed');
  const out: Bulletin[] = [];
  for (const p of list) {
    const issuedMs = Date.parse(p?.issuanceTime);
    if (p?.wmoCollectiveId !== wmoId || out.some((b) => b.issuedMs === issuedMs)) continue;
    out.push({ id: String(p.id), issuedMs });
    if (out.length === count) break;
  }
  return out;
}

/**
 * Fronts drawn by forecasters at the US Weather Prediction Center for North America and the oceans beside it: the last
 * analyses, then forecasts up to 2 days ahead. Free NWS API, no key.
 */
export async function fetchFrontCharts(signal: AbortSignal): Promise<FrontChart[]> {
  const [analyses, forecasts] = await Promise.all([
    newestBulletins('SUS', 'ASUS02', 4, signal),
    newestBulletins('SRP', 'FSUS02', 6, signal),
  ]);
  const load = async ({ id, issuedMs }: Bulletin) => {
    let charts = parsed.get(id);
    if (!charts) {
      charts = parseFronts(String((await getJson(id, signal)).productText ?? ''), issuedMs);
      parsed.set(id, charts);
    }
    return charts;
  };
  const byTime = new Map<number, FrontChart>();
  // First one wins: an analysis over a forecast, and a newer forecast over an older one
  for (const charts of await Promise.all([...analyses, ...forecasts].map(load))) {
    for (const c of charts) if (!byTime.has(c.timeMs)) byTime.set(c.timeMs, c);
  }
  if (!byTime.size) throw new Error('NWS front charts were empty');
  return [...byTime.values()];
}
