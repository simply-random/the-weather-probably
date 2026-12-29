import { t } from '../i18n';
import type { PointForecastHourly } from './pointForecast';
import { convertTemp, type UserSettings } from './units';
import { localTime } from './zone';

export interface DailyRow {
  /** Local date, like 2026-12-28. */
  dayKey: string;
  /** First forecast time of the day, and the one closest to 1 PM. */
  startMs: number;
  middayMs: number;
  /** Weather code that sums the day up; 0 when it is about dry. */
  wx: number;
  /** Mean cloud cover while people are up. */
  cloud: number;
  minTemp: number;
  maxTemp: number;
  totalPrecip: number;
  maxWind: number;
  windDir: number;
  /** Covers morning to evening, so its high can be compared with other days and models. */
  whole: boolean;
}

const HOUR_MS = 3600e3;
/** A day with less than this (mm of water) is not called wet; snow and ice matter sooner than rain. */
const WET_DAY_MM = 1;
const WET_DAY_FROZEN_MM = 0.5;

/** Weather code for a whole day, from the amount that fell as each kind, so one damp hour doesn't decide it. */
function dayCode(samples: PointForecastHourly[], amountByKind: Map<number, number>, total: number): number {
  let kind = 0;
  let most = 0;
  for (const [k, mm] of amountByKind) {
    if (mm > most) {
      kind = k;
      most = mm;
    }
  }
  if (total >= (kind >= 4 ? WET_DAY_FROZEN_MM : WET_DAY_MM)) {
    if (samples.some((s) => s.wx >= 70)) return 70;
    return (kind || 3) * 10 + 2;
  }
  const foggy = samples.filter((s) => s.wx >= 11 && s.wx <= 22);
  return foggy.length * 2 > samples.length ? foggy[0].wx : 0;
}

/**
 * One row per local day from today on. A last day that stops before the evening is dropped: its high would be wrong.
 * `meanPrecip`: precipitation is the mean rate since the previous step instead of the rate at that moment.
 */
export function placeDaily(hourly: PointForecastHourly[], meanPrecip: boolean, nowMs: number, zone?: string): DailyRow[] {
  const today = localTime(nowMs, zone).day;
  interface Day { samples: PointForecastHourly[]; hours: number[]; total: number; byKind: Map<number, number> }
  const days = new Map<string, Day>();
  const dayOf = (key: string): Day => {
    let day = days.get(key);
    if (!day) days.set(key, (day = { samples: [], hours: [], total: 0, byKind: new Map() }));
    return day;
  };
  hourly.forEach((pt, i) => {
    const local = localTime(pt.t, zone);
    const day = dayOf(local.day);
    day.samples.push(pt);
    day.hours.push(local.hour);
    const prev = hourly[i - 1];
    if (!prev || !Number.isFinite(pt.precip)) return;
    const rate = meanPrecip || !Number.isFinite(prev.precip) ? pt.precip : (prev.precip + pt.precip) / 2;
    const mm = (rate * (pt.t - prev.t)) / HOUR_MS;
    // What fell up to midnight belongs to the day before
    const fell = dayOf(localTime((prev.t + pt.t) / 2, zone).day);
    fell.total += mm;
    const wx = pt.wx >= 31 ? pt.wx : prev.wx;
    if (wx >= 31 && wx < 70) {
      const kind = Math.floor(wx / 10);
      fell.byKind.set(kind, (fell.byKind.get(kind) ?? 0) + mm);
    }
  });

  const keys = [...days.keys()].filter((k) => k >= today).sort();
  const rows = keys.flatMap((dayKey): DailyRow[] => {
    const { samples, hours, total, byKind } = days.get(dayKey)!;
    const temps = samples.map((s) => s.temp).filter(Number.isFinite);
    if (!temps.length) return [];
    const windiest = samples.reduce<PointForecastHourly | null>(
      (best, s) => (Number.isFinite(s.windSpeed) && !(best && best.windSpeed >= s.windSpeed) ? s : best),
      null,
    );
    const awake = samples.filter((_, i) => hours[i] >= 7 && hours[i] <= 20);
    const clouds = (awake.length ? awake : samples).map((s) => s.cloud).filter(Number.isFinite);
    const midday = hours.reduce((best, h, i) => (Math.abs(h - 13) < Math.abs(hours[best] - 13) ? i : best), 0);
    return [{
      dayKey,
      startMs: samples[0].t,
      middayMs: samples[midday].t,
      wx: dayCode(samples, byKind, total),
      cloud: clouds.length ? clouds.reduce((a, b) => a + b, 0) / clouds.length : NaN,
      minTemp: Math.min(...temps),
      maxTemp: Math.max(...temps),
      totalPrecip: total,
      maxWind: windiest?.windSpeed ?? NaN,
      windDir: windiest?.windDir ?? NaN,
      whole: hours[0] <= 11 && hours[hours.length - 1] >= 18,
    }];
  });
  const last = days.get(keys[keys.length - 1]);
  if (rows.length > 1 && last && last.hours[last.hours.length - 1] < 18) rows.pop();
  return rows;
}

export const isWetDay = (row: DailyRow) => row.wx >= 31;

/** What the models say about one day. */
export interface Agreement {
  models: number;
  /** How many of them call it a wet day. */
  wet: number;
  /** Lowest and highest daily high (°C). */
  low: number;
  high: number;
}

export interface ModelDays {
  hourly: PointForecastHourly[];
  rows: DailyRow[];
}

/** Highs closer than this (°C) count as the same forecast. */
const SAME_HIGH_C = 3;

/** Compare the days shown with the same days in other models. Days only one model covers in full are left out. */
export function compareDays(shown: ModelDays, others: ModelDays[], zone?: string): Map<string, Agreement> {
  const out = new Map<string, Agreement>();
  const tempsAt = others.map((o) => new Map(o.hourly.map((p) => [p.t, p.temp])));
  const rowsOf = others.map((o) => new Map(o.rows.map((r) => [r.dayKey, r])));
  const byDay = new Map<string, PointForecastHourly[]>();
  for (const p of shown.hourly) {
    const { day } = localTime(p.t, zone);
    byDay.set(day, [...(byDay.get(day) ?? []), p]);
  }
  for (const row of shown.rows) {
    if (!row.whole) continue;
    const highs = [row.maxTemp];
    let wet = isWetDay(row) ? 1 : 0;
    others.forEach((_, i) => {
      const other = rowsOf[i].get(row.dayKey);
      if (!other?.whole) return;
      // Models step by 1, 3 or 6 hours: compare only times both have, or the coarser one would always look cooler
      let own = -Infinity;
      let their = -Infinity;
      for (const p of byDay.get(row.dayKey) ?? []) {
        const v = tempsAt[i].get(p.t);
        if (v === undefined || !Number.isFinite(v) || !Number.isFinite(p.temp)) continue;
        own = Math.max(own, p.temp);
        their = Math.max(their, v);
      }
      if (!Number.isFinite(own)) return;
      highs.push(row.maxTemp + their - own);
      if (isWetDay(other)) wet += 1;
    });
    if (highs.length > 1) {
      out.set(row.dayKey, { models: highs.length, wet, low: Math.min(...highs), high: Math.max(...highs) });
    }
  }
  return out;
}

/** Where the models differ on a day, or that they agree. */
export function agreementText(a: Agreement, settings: UserSettings): { text: string; differ: boolean } {
  const parts: string[] = [];
  if (a.high - a.low >= SAME_HIGH_C) {
    const deg = (c: number) => `${Math.round(convertTemp(c, settings.temp))}°`;
    parts.push(t('modelsHigh', { low: deg(a.low), high: deg(a.high) }));
  }
  if (a.wet > 0 && a.wet < a.models) parts.push(t('modelsWet', { n: a.wet, total: a.models }));
  return parts.length ? { text: parts.join(' · '), differ: true } : { text: t('modelsAgree'), differ: false };
}
