import type { Place } from './home';

/** What the app and the notification server (notify/) both need to know. */

/** The server reads the alerts and forecast of each place, and may make 50 requests per check. */
export const MAX_PLACES = 10;

/** Hours of the morning to choose from for the summary of the day. */
export const SUMMARY_HOURS = [5, 6, 7, 8, 9];

/** At most this many custom threshold rules per device. */
export const MAX_RULES = 5;

export const RULE_KINDS = ['tempBelow', 'tempAbove', 'windAbove', 'precipAbove', 'snowAbove'] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

/** Physical bounds in canonical SI units (°C, m/s, mm/h, cm/24h). */
export const RULE_BOUNDS: Record<RuleKind, [number, number]> = {
  tempBelow: [-60, 60],
  tempAbove: [-60, 60],
  windAbove: [1, 60],
  precipAbove: [0.2, 200],
  snowAbove: [2, 200],
};

export interface CustomRule {
  id: string;
  kind: RuleKind;
  /** Stored in canonical SI units: °C for temp, m/s for wind, mm/h for precip. */
  value: number;
}

export function isValidRule(r: unknown): r is CustomRule {
  if (!r || typeof r !== 'object') return false;
  const { id, kind, value } = r as Partial<CustomRule>;
  if (typeof id !== 'string' || !id.length || id.length > 40) return false;
  if (!RULE_KINDS.includes(kind as RuleKind)) return false;
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  const [min, max] = RULE_BOUNDS[kind as RuleKind];
  return value >= min && value <= max;
}

export interface NotifyPlace {
  name: string;
  lat: number;
  lon: number;
  /** Where the device was when the app was last open. */
  located?: boolean;
}

/** What the service worker receives. */
export interface PushMessage {
  title: string;
  body: string;
  /** A later message with the same tag replaces this one. */
  tag: string;
  place: NotifyPlace;
}

export interface NotifySettings {
  on: boolean;
  alerts: boolean;
  rain: boolean;
  /** One message every morning about the first place. */
  summary: boolean;
  summaryHour: number;
  /** Ids of the places the user doesn't want to hear about. */
  muted: string[];
  /** Custom threshold alerts evaluated against the hourly forecast. */
  rules: CustomRule[];
}

const NOTIFY_KEY = 'twp.notify.v1';

export function loadNotify(): NotifySettings {
  let saved: Partial<NotifySettings> | null = null;
  try {
    saved = JSON.parse(window.localStorage.getItem(NOTIFY_KEY) ?? 'null');
  } catch {
    // unreadable: start over
  }
  return {
    on: saved?.on === true,
    alerts: saved?.alerts !== false,
    rain: saved?.rain !== false,
    summary: saved?.summary === true,
    summaryHour: SUMMARY_HOURS.includes(saved?.summaryHour ?? NaN) ? saved!.summaryHour! : 7,
    muted: Array.isArray(saved?.muted) ? saved.muted.filter((id) => typeof id === 'string') : [],
    rules: Array.isArray(saved?.rules) ? saved.rules.filter(isValidRule).slice(0, MAX_RULES) : [],
  };
}

export function saveNotify(settings: NotifySettings): void {
  try {
    window.localStorage.setItem(NOTIFY_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

const isPlace = (p: Partial<NotifyPlace> | null | undefined): p is NotifyPlace =>
  Boolean(p) && typeof p!.name === 'string' && Number.isFinite(p!.lat) && Number.isFinite(p!.lon);

const asPlace = ({ name, lat, lon, located }: NotifyPlace): Place => ({ label: name, lat, lon, ...(located && { located }) });

/** The place of a tapped notification, from the address the app was opened with; null when it wasn't one. */
export function placeFromHash(hash: string): Place | null {
  if (!hash.startsWith('#place=')) return null;
  try {
    const p = JSON.parse(decodeURIComponent(hash.slice(7)));
    return isPlace(p) ? asPlace(p) : null;
  } catch {
    return null;
  }
}

/** The same, from the service worker's message to an app that is already open. */
export function placeFromMessage(data: unknown): Place | null {
  const p = (data as { openPlace?: NotifyPlace } | null)?.openPlace;
  return isPlace(p) ? asPlace(p) : null;
}
