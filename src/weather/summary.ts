import { t } from '../i18n';
import { isWetDay, type DailyRow } from './daily';
import type { PointForecastHourly } from './pointForecast';
import { categoryName } from './ramps';
import type { WeatherManifest } from './types';
import { formatBySettings, precipType, tempDifference, type UserSettings } from './units';

const HOUR_MS = 3600e3;
/** Lighter rates than this (mm/h) are model drizzle nobody would call rain. */
const WET_MM_H = 0.1;
const HEADLINE_HOURS = 12;
/** How far ahead to look for the end of rain that starts in those hours. */
const END_HOURS = 24;
/** Difference between two days' highs that people notice (°C). */
const NOTABLE_CHANGE_C = 3;
/** Normal time from a run's start until the next one has replaced it, plus some slack. */
const STALE_AFTER_H: Record<string, number> = {
  hrrr: 7, nbm: 10, hrdps: 13, icon: 13, gfs: 14, aifs: 15, ecmwf: 24, wave: 14, aero: 15, outlook: 15,
};

const precipName = (wx: number) => precipType(wx) ?? t('rain');

/** When rain or snow starts or stops over the next hours; empty when the forecast doesn't cover them. */
export function precipHeadline(hourly: PointForecastHourly[], nowMs: number, clock: (ms: number) => string): string {
  return precipOutlook(hourly, nowMs, clock).text;
}

/** The one statement that matters most: rain or snow in the coming hours, else a change tomorrow, else that it stays dry. */
export function briefHeadline(
  hourly: PointForecastHourly[],
  days: DailyRow[],
  nowMs: number,
  settings: UserSettings,
  clock: (ms: number) => string,
): string {
  const { text, wet, span } = precipOutlook(hourly, nowMs, clock);
  return wet ? text : tomorrowHeadline(days, settings) || (text && t('precipNoneShort', { n: span }));
}

export interface PrecipSpell {
  /** The first hour with rain or snow, and the first dry one after it; null when there is none in the hours covered. */
  start: PointForecastHourly | null;
  end: PointForecastHourly | null;
  /** It is falling now. */
  already: boolean;
  /** Hours ahead that the forecast covers: of the ones to look for a start in, and of those for an end. */
  span: number;
  endSpan: number;
}

/** The next rain or snow. `span` is 0 when the forecast doesn't cover the coming hours. */
export function precipSpell(hourly: PointForecastHourly[], nowMs: number): PrecipSpell {
  const none = { start: null, end: null, already: false, span: 0, endSpan: 0 };
  const covered = hourly.filter(
    (p) => p.t > nowMs - HOUR_MS && p.t <= nowMs + (END_HOURS + 0.5) * HOUR_MS && Number.isFinite(p.precip),
  );
  const ahead = covered.filter((p) => p.t <= nowMs + (HEADLINE_HOURS + 0.5) * HOUR_MS);
  if (ahead.length < 2 || ahead[0].t > nowMs + 3 * HOUR_MS) return none;
  const hoursTo = (list: PointForecastHourly[]) => Math.round((list[list.length - 1].t - nowMs) / HOUR_MS);
  const span = hoursTo(ahead);
  if (span < 2) return none;
  const wet = (p: PointForecastHourly) => p.precip >= WET_MM_H;
  const start = ahead.find(wet) ?? null;
  // A single dry hour is a break, not the end
  const end =
    (start && covered.find((p, i) => p.t > start.t && !wet(p) && !(covered[i + 1] && wet(covered[i + 1])))) ?? null;
  return { start, end, already: start === ahead[0], span, endSpan: hoursTo(covered) };
}

function precipOutlook(
  hourly: PointForecastHourly[],
  nowMs: number,
  clock: (ms: number) => string,
): { text: string; wet: boolean; span: number } {
  const { start, end, already, span, endSpan } = precipSpell(hourly, nowMs);
  if (!span) return { text: '', wet: false, span };
  if (!start) return { text: t('precipNone', { n: span }), wet: false, span };
  const what = precipName(start.wx);
  if (!already) {
    const time = clock(start.t);
    const text = end ? t('precipFromUntil', { what, time, end: clock(end.t) }) : t('precipFrom', { what, time });
    return { text, wet: true, span };
  }
  const text = end ? t('precipUntil', { what, time: clock(end.t) }) : t('precipFor', { what, n: endSpan });
  return { text, wet: true, span };
}

/** How tomorrow differs from today; empty when it doesn't, or when a day isn't covered well enough to tell. */
export function tomorrowHeadline(days: DailyRow[], settings: UserSettings): string {
  const [today, tomorrow] = days;
  if (!today?.whole || !tomorrow?.whole) return '';
  const change = tomorrow.maxTemp - today.maxTemp;
  const temp = formatBySettings('temp2m', settings, tomorrow.maxTemp);
  if (change >= NOTABLE_CHANGE_C) return t('warmerTomorrow', { temp });
  if (change <= -NOTABLE_CHANGE_C) return t('colderTomorrow', { temp });
  return isWetDay(tomorrow) && !isWetDay(today) ? t('wetTomorrow', { what: precipName(tomorrow.wx) }) : '';
}

/** Nearer than this (°C) to the average of the date counts as usual, and only days this far off are worth a headline. */
const USUAL_C = 2;
export const UNUSUAL_C = 4;

const degrees = (c: number, settings: Pick<UserSettings, 'temp'>) => `${Math.round(Math.abs(tempDifference(c, settings.temp)))}°`;

/** That today is unusually warm or cold for the time of year; empty when it isn't. */
export function unusualHeadline(c: number | undefined, settings: UserSettings): string {
  if (c === undefined || Math.abs(c) < UNUSUAL_C) return '';
  return t(c > 0 ? 'warmerThanUsual' : 'colderThanUsual', { temp: degrees(c, settings) });
}

export function unusualWord(c: number): string {
  return t(Math.abs(c) < USUAL_C ? 'aboutUsual' : c > 0 ? 'warmer' : 'colder');
}

export function conditionText(p: { wx: number; cloud: number }): string {
  if (Number.isFinite(p.wx) && Math.round(p.wx) >= 1) return categoryName(p.wx);
  if (!Number.isFinite(p.cloud)) return '';
  if (p.cloud >= 80) return t('overcast');
  if (p.cloud >= 55) return t('mostlyCloudy');
  if (p.cloud >= 25) return t('partlyCloudy');
  return t('clear');
}

/** How long ago a run started, and whether a newer one should have replaced it by now. */
export function runAge(m: Pick<WeatherManifest, 'model' | 'run'>, nowMs: number): { text: string; stale: boolean } {
  const hours = Math.max(0, Math.round((nowMs - Date.parse(m.run)) / HOUR_MS));
  return {
    text: hours >= 48 ? t('daysOld', { n: Math.floor(hours / 24) }) : t('hoursOld', { n: hours }),
    stale: hours > (STALE_AFTER_H[m.model] ?? 24),
  };
}

export function minutesAgo(ms: number, nowMs: number): string {
  const min = Math.round((nowMs - ms) / 60e3);
  if (min < 0) return t('inMinutes', { n: -min });
  return min < 1 ? t('justNow') : t('minutesAgo', { n: min });
}
