import type { Messages } from '../src/i18n/en';
import { modelsFor } from '../src/weather/auto';
import { fetchManifest, fetchRunFile } from '../src/weather/client';
import { outlookDays, readOutlook, roundChance, uvLevel, type Outlook } from '../src/weather/outlook';
import { alertLevel, inNwsArea } from '../src/weather/overlays';
import { decodeCell, decodePlace, placeCell } from '../src/weather/place';
import type { PointForecastHourly } from '../src/weather/pointForecast';
import type { CustomRule, NotifyPlace, PushMessage } from '../src/weather/push';
import { UNUSUAL_C, precipSpell, runAge } from '../src/weather/summary';
import type { WeatherManifest } from '../src/weather/types';
import { convertTemp, convertWind, precipKey, tempDifference, windUnitLabel } from '../src/weather/units';
import { localTime } from '../src/weather/zone';
import type { Subscriber } from './subscriber';

const HOUR_MS = 3600e3;
const DAY_MS = 24 * HOUR_MS;

/** What a device has been told already, by key, until when to remember it. */
export interface Told {
  alerts: Record<string, number>;
  rain: Record<string, number>;
  /** Custom rules already sent, by `ruleId|placeKey`, until when to stay quiet. */
  rules?: Record<string, number>;
  /** The day, on the device's clock, of the last morning summary. */
  summary?: string;
}

export interface Due {
  message: PushMessage;
  ttlS: number;
  urgent: boolean;
  /** Notes that it was sent, so it isn't sent again. */
  done: (told: Told) => void;
}

/** About 1 km: a place saved again, or located again, is still the same one. */
const placeKey = (p: NotifyPlace) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

export const isNight = (nowMs: number, zone: string): boolean => {
  const { hour } = localTime(nowMs, zone);
  return hour >= 22 || hour < 7;
};

export function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name) => values[name] ?? whole);
}

function clock(ms: number, who: Subscriber, zone: string, nowMs: number): string {
  const sameDay = localTime(ms, zone).day === localTime(nowMs, zone).day;
  return new Intl.DateTimeFormat(who.locale, {
    timeZone: zone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: !who.hour24,
    ...(!sameDay && { weekday: 'short' }),
  }).format(ms);
}

// --- Official alerts ------------------------------------------------------------------------------------------------

export interface NwsAlert {
  /** The same for every update to one alert. */
  keys: string[];
  event: string;
  severity: string;
  urgency: string;
  endMs: number;
}

const SEVERITIES = ['Extreme', 'Severe', 'Moderate', 'Minor'];
const rank = (a: NwsAlert) => (SEVERITIES.indexOf(a.severity) + SEVERITIES.length + 1) % (SEVERITIES.length + 1);

/** Of an NWS answer, the alerts worth a notification: warnings, watches and anything extreme. */
export function parseAlerts(data: unknown, nowMs: number): NwsAlert[] {
  const features = (data as { features?: Array<{ properties?: Record<string, any> }> } | null)?.features;
  if (!Array.isArray(features)) throw new Error('NWS alerts response was malformed');
  return features.flatMap(({ properties: p = {} }) => {
    const event = String(p.event ?? '');
    const level = alertLevel(event);
    if (p.messageType === 'Cancel' || !event) return [];
    if (level !== 'warning' && level !== 'watch' && p.severity !== 'Extreme') return [];
    // Office, hazard, level and number stay the same from the first issue to the last update
    const codes = ((p.parameters?.VTEC ?? []) as string[]).map((v) => v.replace(/\//g, '').split('.'));
    const live = codes.filter(([, action]) => !['CAN', 'EXP', 'UPG'].includes(action));
    if (codes.length && !live.length) return [];
    const endMs = Date.parse(p.ends ?? p.expires ?? '');
    if (endMs <= nowMs) return [];
    const keys = live.length
      ? live.map((c) => c.slice(2, 6).join('.'))
      : [p.id, ...((p.references ?? []) as Array<{ identifier?: string }>).map((r) => r.identifier)].filter(Boolean).map(String);
    return keys.length ? [{ keys, event, severity: String(p.severity), urgency: String(p.urgency), endMs }] : [];
  });
}

export async function fetchAlerts(place: NotifyPlace): Promise<unknown> {
  const url = `https://api.weather.gov/alerts/active?status=actual&point=${place.lat.toFixed(3)},${place.lon.toFixed(3)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/geo+json', 'User-Agent': 'weather-notify' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`NWS answered ${res.status}`);
  return res.json();
}

/** Alerts stay known this long after they were last seen. */
const REMEMBER_MS = 10 * DAY_MS;

/** One message per new alert, naming every place it covers; the most serious first. */
export function dueAlerts(
  found: Array<{ place: NotifyPlace; alerts: NwsAlert[] }>,
  who: Subscriber,
  told: Told,
  text: Messages,
  zoneOf: (p: NotifyPlace) => string,
  nowMs: number,
): Due[] {
  const night = isNight(nowMs, who.zone);
  const fresh = new Map<string, { alert: NwsAlert; places: NotifyPlace[]; keys: string[] }>();
  for (const { place, alerts } of found) {
    for (const alert of alerts) {
      const keys = alert.keys.map((k) => `${k}|${placeKey(place)}`);
      if (keys.some((k) => told.alerts[k])) {
        // Known, and still going: don't forget it. Rewritten rarely, as writes are limited
        for (const k of keys) if (!(told.alerts[k] > nowMs + REMEMBER_MS / 2)) told.alerts[k] = nowMs + REMEMBER_MS;
        continue;
      }
      // What isn't about the next hours can wait for the morning
      const urgent = alert.urgency === 'Immediate' && (alert.severity === 'Extreme' || alert.severity === 'Severe');
      if (night && !urgent) continue;
      const known = fresh.get(alert.keys[0]);
      if (known) {
        if (!known.places.includes(place)) known.places.push(place);
        known.keys.push(...keys);
      } else fresh.set(alert.keys[0], { alert, places: [place], keys });
    }
  }
  return [...fresh.values()]
    .sort((a, b) => rank(a.alert) - rank(b.alert))
    .map(({ alert, places, keys }) => {
      const ends = Number.isFinite(alert.endMs);
      const until = ends && fill(text.untilTime, { time: clock(alert.endMs, who, zoneOf(places[0]), nowMs) });
      return {
        message: {
          title: alert.event,
          body: [places.map((p) => p.name).join(', '), until].filter(Boolean).join(' · '),
          tag: alert.keys[0],
          place: places[0],
        },
        ttlS: ends ? Math.min((alert.endMs - nowMs) / 1000, 12 * 3600) : 3600,
        urgent: true,
        done: (t) => {
          for (const k of keys) t.alerts[k] = nowMs + REMEMBER_MS;
        },
      };
    });
}

// --- Rain and snow --------------------------------------------------------------------------------------------------

const LEAD_MS = 2 * HOUR_MS;
/** Rain that never gets past this (mm/h) isn't worth a notification. */
const NOTABLE_MM_H = 0.3;
/** Rain that returns sooner than this is the same rain. */
const BREAK_MS = 3 * HOUR_MS;

/** Rain or snow about to start at a place that is dry now; null when there is none, or when it is known. */
export function dueRain(
  place: NotifyPlace,
  hourly: PointForecastHourly[],
  who: Subscriber,
  told: Told,
  text: Messages,
  zone: string,
  nowMs: number,
): Due | null {
  if (isNight(nowMs, who.zone)) return null;
  const { start, end, already } = precipSpell(hourly, nowMs);
  if (!start || already || start.t <= nowMs || start.t > nowMs + LEAD_MS) return null;
  const key = placeKey(place);
  if (told.rain[key] > start.t) return null;
  const peak = Math.max(...hourly.filter((p) => p.t >= start.t && p.t < (end?.t ?? Infinity)).map((p) => p.precip || 0));
  if (peak < NOTABLE_MM_H) return null;
  const values = { what: text[precipKey(start.wx) ?? 'rain'], time: clock(start.t, who, zone, nowMs) };
  return {
    message: {
      title: end
        ? fill(text.precipFromUntil, { ...values, end: clock(end.t, who, zone, nowMs) })
        : fill(text.precipFrom, values),
      body: place.name,
      tag: `rain|${key}`,
      place,
    },
    ttlS: (start.t - nowMs) / 1000,
    urgent: false,
    done: (t) => {
      t.rain[key] = (end?.t ?? start.t + 6 * HOUR_MS) + BREAK_MS;
    },
  };
}

// --- Custom condition rules -----------------------------------------------------------------------------------------

const RULE_LOOKAHEAD_MS = 12 * HOUR_MS;
const RULE_COOLDOWN_MS = 18 * HOUR_MS;

function ruleMatches(rule: CustomRule, pt: PointForecastHourly): boolean {
  switch (rule.kind) {
    case 'tempBelow':
      return Number.isFinite(pt.temp) && pt.temp <= rule.value;
    case 'tempAbove':
      return Number.isFinite(pt.temp) && pt.temp >= rule.value;
    case 'windAbove':
      return Number.isFinite(pt.windSpeed) && pt.windSpeed >= rule.value;
    case 'precipAbove':
      return Number.isFinite(pt.precip) && pt.precip >= rule.value;
    case 'snowAbove':
      return false;
  }
}

function snowHit24h(hourly: PointForecastHourly[], nowMs: number, thresholdCm: number): PointForecastHourly | null {
  const snowWindow = hourly.filter((p) => p.t >= nowMs - 30 * 60e3 && p.t <= nowMs + DAY_MS);
  if (!snowWindow.length) return null;
  let totalCm = 0;
  let firstSnow: PointForecastHourly | null = null;
  for (let i = 0; i < snowWindow.length; i += 1) {
    const pt = snowWindow[i];
    const dtH = i > 0 ? Math.max(1, Math.min(6, (pt.t - snowWindow[i - 1].t) / HOUR_MS)) : 1;
    const rate = Number.isFinite(pt.precip) ? Math.max(0, pt.precip) : 0;
    const isSnow = (pt.wx >= 41 && pt.wx <= 53) || (Number.isFinite(pt.temp) && pt.temp <= 1);
    if (!isSnow || rate <= 0) continue;
    const slr = Number.isFinite(pt.temp) && pt.temp <= -4 ? 1.4 : 1.0;
    totalCm += rate * dtH * slr;
    if (!firstSnow) firstSnow = pt;
  }
  return totalCm >= thresholdCm ? firstSnow : null;
}

function formatRuleValue(rule: CustomRule, who: Subscriber): string {
  if (rule.kind === 'tempBelow' || rule.kind === 'tempAbove') {
    const u = who.temp ?? 'C';
    return `${Math.round(convertTemp(rule.value, u))}°${u}`;
  }
  if (rule.kind === 'windAbove') {
    const u = who.wind ?? 'kmh';
    const v = convertWind(rule.value, u);
    return `${u === 'ms' ? v.toFixed(1) : Math.round(v)} ${windUnitLabel(u)}`;
  }
  if (rule.kind === 'snowAbove') {
    const p = who.precip ?? 'mm';
    return p === 'in' ? `${(rule.value / 2.54).toFixed(1)} in` : `${Math.round(rule.value)} cm`;
  }
  const p = who.precip ?? 'mm';
  return p === 'in' ? `${(rule.value / 25.4).toFixed(2)} in/h` : `${rule.value.toFixed(1)} mm/h`;
}

/** Custom threshold rules triggered within the next 12 hours at a place. */
export function dueRules(
  place: NotifyPlace,
  hourly: PointForecastHourly[],
  who: Subscriber,
  told: Told,
  text: Messages,
  zone: string,
  nowMs: number,
): Due[] {
  const rules = who.rules;
  if (!rules?.length || isNight(nowMs, who.zone)) return [];
  const pKey = placeKey(place);
  const windowHours = hourly.filter((p) => p.t >= nowMs - 30 * 60e3 && p.t <= nowMs + RULE_LOOKAHEAD_MS);
  if (!windowHours.length) return [];
  const out: Due[] = [];
  for (const rule of rules) {
    const key = `${rule.id}|${pKey}`;
    if ((told.rules?.[key] ?? 0) > nowMs) continue;
    const hit = rule.kind === 'snowAbove' ? snowHit24h(hourly, nowMs, rule.value) : windowHours.find((p) => ruleMatches(rule, p));
    if (!hit) continue;
    const value = formatRuleValue(rule, who);
    const time = clock(hit.t, who, zone, nowMs);
    out.push({
      message: {
        title: fill(text[`ruleHit.${rule.kind}`], { value, time }),
        body: place.name,
        tag: `rule|${key}`,
        place,
      },
      ttlS: Math.max(1800, Math.min((hit.t - nowMs) / 1000 + 3600, 12 * 3600)),
      urgent: false,
      done: (t) => {
        t.rules ??= {};
        t.rules[key] = nowMs + RULE_COOLDOWN_MS;
      },
    });
  }
  return out;
}

// --- Morning summary ------------------------------------------------------------------------------------------------

/** A summary that couldn't be sent on time is still worth sending for this many hours. */
const SUMMARY_LATE_H = 2;

export function summaryDue(who: Subscriber, told: Told, nowMs: number): boolean {
  if (typeof who.summary !== 'number') return false;
  const { hour, day } = localTime(nowMs, who.zone);
  return hour >= who.summary && hour <= who.summary + SUMMARY_LATE_H && told.summary !== day;
}

/** The next time that hour starts on the device's clock. */
export function nextSummary(hour: number, zone: string, nowMs: number): number {
  const quarter = 15 * 60e3;
  // In steps, so that the days with 23 and 25 hours come out right
  for (let ms = (Math.floor(nowMs / quarter) + 1) * quarter; ms <= nowMs + 26 * HOUR_MS; ms += quarter) {
    const at = localTime(ms, zone);
    if (at.hour === hour && at.minute === 0) return ms;
  }
  return nowMs + DAY_MS;
}

/** The day ahead at one place: temperatures, when it rains, and what is out of the ordinary. */
export function dueSummary(
  place: NotifyPlace,
  hourly: PointForecastHourly[],
  outlook: Outlook | null,
  who: Subscriber,
  text: Messages,
  zone: string,
  nowMs: number,
): Due | null {
  const temps = hourly.filter((p) => p.t > nowMs - HOUR_MS && p.t <= nowMs + DAY_MS).map((p) => p.temp).filter(Number.isFinite);
  if (!temps.length) return null;
  const unit = who.temp ?? 'C';
  const degrees = (c: number) => `${Math.round(convertTemp(c, unit))}°`;

  const { start, end, already, span, endSpan } = precipSpell(hourly, nowMs);
  const what = text[precipKey(start?.wx ?? NaN) ?? 'rain'];
  const time = (ms: number) => clock(ms, who, zone, nowMs);
  const rain = !span
    ? ''
    : !start
      ? fill(text.precipNoneShort, { n: String(span) })
      : already
        ? end ? fill(text.precipUntil, { what, time: time(end.t) }) : fill(text.precipFor, { what, n: String(endSpan) })
        : end
          ? fill(text.precipFromUntil, { what, time: time(start.t), end: time(end.t) })
          : fill(text.precipFrom, { what, time: time(start.t) });

  const today = outlookDays(outlook, place.lat, place.lon, zone, nowMs).get(localTime(nowMs, zone).day);
  const chance = roundChance(today?.chance ?? 0);
  const uv = Math.round(today?.uv?.value ?? 0);
  const off = today?.unusual ?? 0;
  const body = [
    rain,
    chance >= 20 && fill(text.chanceValue, { n: String(chance) }),
    uv >= 3 && `${fill(text.uvValue, { n: String(uv) })} (${text[`uv.${uvLevel(uv)}`]})`,
    Math.abs(off) >= UNUSUAL_C &&
      fill(off > 0 ? text.warmerThanUsual : text.colderThanUsual, { temp: `${Math.round(Math.abs(tempDifference(off, unit)))}°` }),
  ];
  return {
    message: {
      title: `${place.name}: ${fill(text.summaryTemps, { high: degrees(Math.max(...temps)), low: degrees(Math.min(...temps)) })}`,
      body: body.filter(Boolean).join(' · '),
      tag: 'summary',
      place,
    },
    ttlS: 4 * 3600,
    urgent: false,
    done: (t) => {
      t.summary = localTime(nowMs, who.zone).day;
    },
  };
}

/** Chances of rain, UV and usual temperatures; null when they can't be read, which the summary can do without. */
export async function fetchPlaceOutlook(place: NotifyPlace): Promise<Outlook | null> {
  const read = async (id: string) => {
    try {
      const run = await fetchManifest(id, AbortSignal.timeout(15_000));
      const cell = run.points?.layers.includes('pop') ? placeCell(run.grid, run.points.block, place.lon, place.lat) : null;
      const raw = cell && (await fetchRunFile(run, cell.path, AbortSignal.timeout(15_000)));
      return raw ? { run, layers: decodeCell(raw, run, cell) } : null;
    } catch (e) {
      console.warn(`${id}: ${e}`);
      return null;
    }
  };
  const world = await read('outlook');
  const nbm = await read('nbm');
  return world || nbm ? readOutlook(world, nbm) : null;
}

/** The place's hours from the first of Auto's models that reaches `untilMs`; null when none can be read. */
export async function fetchHourly(place: NotifyPlace, nowMs: number, untilMs = 0): Promise<PointForecastHourly[] | null> {
  // With a signal, so that nothing waits for another device's download: Workers don't allow that
  const read = async (m: WeatherManifest) => {
    const cell = m.points ? placeCell(m.grid, m.points.block, place.lon, place.lat) : null;
    const raw = cell && (await fetchRunFile(m, cell.path, AbortSignal.timeout(15_000)));
    return raw ? decodePlace(raw, m, cell) : null;
  };
  const late: WeatherManifest[] = [];
  for (const id of modelsFor(null, place, {}, 0)) {
    try {
      const run = await fetchManifest(id, AbortSignal.timeout(15_000));
      if (runAge(run, nowMs).stale) {
        late.push(run);
        continue;
      }
      const hourly = await read(run);
      if (hourly && hourly[hourly.length - 1].t >= untilMs) return hourly;
    } catch (e) {
      console.warn(`${id}: ${e}`);
    }
  }
  return late.length ? read(late[0]).catch(() => null) : null;
}

export { inNwsArea };

/** Drop what no longer has to be remembered. */
export function forgetOld(told: Told, nowMs: number): void {
  for (const list of [told.alerts, told.rain, told.rules].filter(Boolean) as Record<string, number>[]) {
    for (const key of Object.keys(list)) if (list[key] < nowMs) delete list[key];
  }
}
