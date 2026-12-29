/** Sun, moon and aurora for one place, worked out in the app. Good to a minute or two for rise and set times. */

const RAD = Math.PI / 180;
const DAY_MS = 86400e3;
const MIN_MS = 60e3;
const HOUR_MS = 3600e3;
/** Arc seconds in a radian. */
const ARCS = 3600 / RAD;

/** Days since 2000-01-01 12:00 UTC. */
const daysOf = (ms: number) => ms / DAY_MS - 10957.5;
const turn = (v: number) => 2 * Math.PI * (v - Math.floor(v));

/** Longitude of the sun along the ecliptic (radians). */
function sunLongitude(days: number): number {
  const g = (357.529 + 0.98560028 * days) * RAD;
  return (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
}

/** Position of the moon on the sky (radians), after the short series in Montenbruck & Pfleger. */
function moonPosition(days: number): { lon: number; lat: number } {
  const T = days / 36525;
  const { sin } = Math;
  const l = turn(0.374897 + 1325.55241 * T);
  const ls = turn(0.993133 + 99.997361 * T);
  const D = turn(0.827361 + 1236.853086 * T);
  const F = turn(0.259086 + 1342.227825 * T);
  const dL =
    22640 * sin(l) - 4586 * sin(l - 2 * D) + 2370 * sin(2 * D) + 769 * sin(2 * l) - 668 * sin(ls) - 412 * sin(2 * F) -
    212 * sin(2 * l - 2 * D) - 206 * sin(l + ls - 2 * D) + 192 * sin(l + 2 * D) - 165 * sin(ls - 2 * D) -
    125 * sin(D) - 110 * sin(l + ls) + 148 * sin(l - ls) - 55 * sin(2 * F - 2 * D);
  const S = F + (dL + 412 * sin(2 * F) + 541 * sin(ls)) / ARCS;
  const h = F - 2 * D;
  const N =
    -526 * sin(h) + 44 * sin(l + h) - 31 * sin(h - l) - 23 * sin(ls + h) + 11 * sin(h - ls) - 25 * sin(F - 2 * l) +
    21 * sin(F - l);
  return { lon: turn(0.606433 + 1336.855225 * T + dL / 1296000), lat: (18520 * sin(S) + N) / ARCS };
}

/** Height above the horizon (degrees) of a point given by its place on the ecliptic. */
function altitude(eclLon: number, eclLat: number, days: number, lat: number, lon: number): number {
  const { sin, cos } = Math;
  const tilt = 23.439 * RAD;
  const x = cos(eclLat) * cos(eclLon);
  const y = cos(tilt) * cos(eclLat) * sin(eclLon) - sin(tilt) * sin(eclLat);
  const z = sin(tilt) * cos(eclLat) * sin(eclLon) + cos(tilt) * sin(eclLat);
  const hourAngle = (280.46062 + 360.98564737 * days + lon) * RAD - Math.atan2(y, x);
  return Math.asin(sin(lat * RAD) * z + cos(lat * RAD) * Math.hypot(x, y) * cos(hourAngle)) / RAD;
}

export function sunAltitude(lat: number, lon: number, ms: number): number {
  const days = daysOf(ms);
  return altitude(sunLongitude(days), 0, days, lat, lon);
}

/** Seen from the centre of the Earth: the moon looks up to a degree lower from its surface. */
export function moonAltitude(lat: number, lon: number, ms: number): number {
  const days = daysOf(ms);
  const moon = moonPosition(days);
  return altitude(moon.lon, moon.lat, days, lat, lon);
}

/** Heights at which the upper edge touches the horizon, with the air's bending of light (and, for the moon, parallax). */
const SUN_EDGE = -0.833;
const MOON_EDGE = 0.125;

export type MoonPhase = 'new' | 'waxingCrescent' | 'firstQuarter' | 'waxingGibbous' | 'full' | 'waningGibbous' | 'lastQuarter' | 'waningCrescent';
const PHASES: MoonPhase[] = [
  'new', 'waxingCrescent', 'firstQuarter', 'waxingGibbous', 'full', 'waningGibbous', 'lastQuarter', 'waningCrescent',
];

/** `lit`: part of the disc that shines, 0 to 1. The four main phases last about two days, the ones between fill the rest. */
export function moonPhase(ms: number): { phase: MoonPhase; lit: number; waxing: boolean } {
  const days = daysOf(ms);
  const moon = moonPosition(days);
  const angle = moon.lon - sunLongitude(days);
  const part = turn(angle / (2 * Math.PI)) / (2 * Math.PI);
  const nearest = Math.round(part * 4);
  const main = Math.abs(part * 4 - nearest) * 90 < 12.2;
  const index = main ? (nearest % 4) * 2 : Math.floor(part * 4) * 2 + 1;
  return { phase: PHASES[index], lit: (1 - Math.cos(moon.lat) * Math.cos(angle)) / 2, waxing: part < 0.5 };
}

export interface Crossing {
  ms: number;
  up: boolean;
}

const SCAN_MS = 10 * MIN_MS;

/** When `height` passes `level` between two times, to the nearest second or so. */
export function crossings(height: (ms: number) => number, level: number, from: number, to: number): Crossing[] {
  const out: Crossing[] = [];
  let before = height(from) - level;
  for (let t = from; t < to; t += SCAN_MS) {
    const end = Math.min(t + SCAN_MS, to);
    const after = height(end) - level;
    if (before < 0 !== after < 0) {
      let [low, high] = [t, end];
      while (high - low > 1000) {
        const mid = (low + high) / 2;
        if (height(mid) - level < 0 === before < 0) low = mid;
        else high = mid;
      }
      out.push({ ms: high, up: after >= 0 });
    }
    before = after;
  }
  return out;
}

export const sunCrossings = (lat: number, lon: number, from: number, to: number) =>
  crossings((ms) => sunAltitude(lat, lon, ms), SUN_EDGE, from, to);
export const moonCrossings = (lat: number, lon: number, from: number, to: number) =>
  crossings((ms) => moonAltitude(lat, lon, ms), MOON_EDGE, from, to);

export interface Span {
  from: number;
  to: number;
}

/** Less of a night than this isn't worth planning for: the next one is shown instead. */
const MIN_NIGHT_MS = HOUR_MS;

/** The night going on at `nowMs`, or the next one; null when the sun doesn't set. */
export function nextNight(lat: number, lon: number, nowMs: number): Span | null {
  const events = sunCrossings(lat, lon, nowMs, nowMs + 2 * DAY_MS);
  if (sunAltitude(lat, lon, nowMs) < SUN_EDGE) {
    const rise = events.find((e) => e.up);
    // The sun stays down for days: look at the next 24 hours
    if (!rise || rise.ms > nowMs + DAY_MS) return { from: nowMs, to: nowMs + DAY_MS };
    if (rise.ms - nowMs >= MIN_NIGHT_MS) return { from: nowMs, to: rise.ms };
  }
  const set = events.find((e) => !e.up);
  if (!set || set.ms > nowMs + 1.25 * DAY_MS) return null;
  const rise = events.find((e) => e.up && e.ms > set.ms);
  return { from: set.ms, to: rise ? Math.min(rise.ms, set.ms + DAY_MS) : set.ms + DAY_MS };
}

/** How far down the sun is when the sky is fully dark, dark enough for bright stars, and for planets only. */
const DARKNESS = [
  { level: 'full', below: -18 },
  { level: 'partial', below: -12 },
  { level: 'twilight', below: -6 },
] as const;
export type Darkness = (typeof DARKNESS)[number]['level'];

/** The longest darkest part of a night; null when it stays bright. */
export function darkest(lat: number, lon: number, night: Span): (Span & { level: Darkness }) | null {
  for (const { level, below } of DARKNESS) {
    const events = crossings((ms) => sunAltitude(lat, lon, ms), below, night.from, night.to);
    const edges = [night.from, ...events.map((e) => e.ms), night.to];
    const spans = edges
      .slice(1)
      .map((to, i) => ({ from: edges[i], to }))
      .filter((s) => sunAltitude(lat, lon, (s.from + s.to) / 2) < below && s.to - s.from >= HOUR_MS / 2);
    if (spans.length) return { ...spans.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a)), level };
  }
  return null;
}

/** Cloud cover (%) at a time between two forecast hours; NaN outside the forecast or in a gap of more than 6 hours. */
export function cloudAt(hourly: Array<{ t: number; cloud: number }>, ms: number): number {
  const next = hourly.findIndex((p) => p.t >= ms);
  if (next < 0) return NaN;
  const b = hourly[next];
  if (b.t === ms) return b.cloud;
  const a = hourly[next - 1];
  if (!a || b.t - a.t > 6 * HOUR_MS) return NaN;
  return a.cloud + ((b.cloud - a.cloud) * (ms - a.t)) / (b.t - a.t);
}

/** Cloud cover (%) up to which a sky counts as clear, and as good enough between the clouds. */
const CLEAR = 25;
const BROKEN = 55;
const SAMPLE_MS = 15 * MIN_MS;

export type SkyVerdict = 'good' | 'fair' | 'poor' | 'bright' | 'unknown';

export interface SkyTonight {
  night: Span | null;
  /** The 24 hours with the whole night in the middle, or the next 24 when the sun doesn't set. */
  day: Span;
  dark: (Span & { level: Darkness }) | null;
  /** The whole night stays short of full darkness, not just what is left of it. */
  neverFull: boolean;
  verdict: SkyVerdict;
  /** The longest clear stretch while it is dark, or the longest with broken cloud. */
  best: Span | null;
  /** Mean cloud cover over `best`, or over the dark hours when there is none. */
  cloud: number;
  moon: ReturnType<typeof moonPhase>;
  /** Bright moon above the horizon for most of `best`. */
  moonlight: boolean;
  /** During `day`. */
  moonEvents: Crossing[];
  moonUp: boolean;
}

/** What there is to see from a place tonight. */
export function skyTonight(
  lat: number,
  lon: number,
  nowMs: number,
  hourly: Array<{ t: number; cloud: number }>,
): SkyTonight {
  const night = nextNight(lat, lon, nowMs);
  const span = night ?? { from: nowMs, to: nowMs + DAY_MS };
  const dark = night && darkest(lat, lon, night);
  // Late in the night the darkest part may be over
  const sunset = night && sunCrossings(lat, lon, night.from - DAY_MS, night.from).filter((e) => !e.up).pop();
  const whole = night && { from: Math.min(night.from, sunset?.ms ?? night.from), to: night.to };
  const neverFull = Boolean(whole) && darkest(lat, lon, whole!)?.level !== 'full';
  const middle = (span.from + span.to) / 2;
  // Days without a sunrise have no middle: the night then runs for 24 hours by itself
  const centre = whole && whole.to - whole.from <= DAY_MS ? (whole.from + whole.to) / 2 : middle;
  const day = { from: centre - DAY_MS / 2, to: centre + DAY_MS / 2 };
  const moon = moonPhase(middle);
  const result: SkyTonight = {
    night, day, dark, neverFull, moon, verdict: 'bright', best: null, cloud: NaN, moonlight: false,
    moonEvents: moonCrossings(lat, lon, day.from, day.to),
    moonUp: moonAltitude(lat, lon, middle) > MOON_EDGE,
  };
  if (!dark) return result;

  const samples: Array<{ ms: number; cloud: number }> = [];
  for (let ms = dark.from; ms <= dark.to; ms += SAMPLE_MS) samples.push({ ms, cloud: cloudAt(hourly, ms) });
  const known = samples.filter((s) => Number.isFinite(s.cloud));
  if (known.length < samples.length / 2) return { ...result, verdict: 'unknown' };
  const mean = (list: typeof samples) => list.reduce((sum, s) => sum + s.cloud, 0) / list.length;

  for (const [verdict, limit] of [['good', CLEAR], ['fair', BROKEN]] as const) {
    let longest: typeof samples = [];
    let current: typeof samples = [];
    for (const s of samples) {
      current = s.cloud <= limit ? [...current, s] : [];
      if (current.length > longest.length) longest = current;
    }
    const from = longest[0]?.ms;
    const to = longest[longest.length - 1]?.ms;
    // Half an hour is all the darkness some summer nights have
    if (longest.length && to - from >= Math.min(HOUR_MS, dark.to - dark.from - SAMPLE_MS)) {
      const lit = longest.filter((s) => moonAltitude(lat, lon, s.ms) > MOON_EDGE).length;
      // The last sample can fall up to 15 minutes before the end of darkness
      const best = { from, to: dark.to - to < SAMPLE_MS ? dark.to : to };
      return { ...result, verdict, best, cloud: mean(longest), moonlight: moon.lit > 0.4 && lit > longest.length / 2 };
    }
  }
  return { ...result, verdict: 'poor', cloud: mean(known) };
}

/** Where the Earth's magnetic axis comes out in the north (2025). */
const POLE = { lat: 80.8, lon: -72.8 };

/** Degrees from the magnetic equator, which decide who sees the aurora. */
export function magneticLatitude(lat: number, lon: number): number {
  const { sin, cos } = Math;
  return (
    Math.asin(
      sin(lat * RAD) * sin(POLE.lat * RAD) + cos(lat * RAD) * cos(POLE.lat * RAD) * cos((lon - POLE.lon) * RAD),
    ) / RAD
  );
}

export type AuroraChance = 'likely' | 'possible' | 'unlikely';

/** NOAA's rule of thumb: aurora reaches overhead down to about 66.5° at Kp 0 and 2° further for each step up. */
export function auroraChance(lat: number, lon: number, kp: number): AuroraChance {
  const margin = Math.abs(magneticLatitude(lat, lon)) - (66.5 - 2.05 * kp);
  // Further away it can still be seen low on the horizon
  return margin >= 0 ? 'likely' : margin >= -5 ? 'possible' : 'unlikely';
}

const KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';
/** Each value covers this long from its time. */
const KP_MS = 3 * HOUR_MS;

export interface KpPeriod {
  ms: number;
  kp: number;
}

export function parseKp(rows: unknown): KpPeriod[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r: { time_tag?: unknown; kp?: unknown }) => ({ ms: Date.parse(`${r?.time_tag}Z`), kp: Number(r?.kp ?? NaN) }))
    .filter((p) => Number.isFinite(p.ms) && Number.isFinite(p.kp));
}

/** NOAA's forecast of how disturbed the magnetic field is, which drives the aurora: about three days ahead. */
export async function fetchKp(signal?: AbortSignal): Promise<KpPeriod[]> {
  const res = await fetch(KP_URL, { signal });
  if (!res.ok) throw new Error(`Aurora forecast unavailable (${res.status})`);
  return parseKp(await res.json());
}

/** The strongest activity forecast during a span; NaN when it isn't covered. */
export function peakKp(periods: KpPeriod[], span: Span): number {
  const inside = periods.filter((p) => p.ms < span.to && p.ms + KP_MS > span.from).map((p) => p.kp);
  return inside.length ? Math.max(...inside) : NaN;
}
