import { LANGUAGES, type Language } from '../src/i18n';
import { MAX_PLACES, MAX_RULES, SUMMARY_HOURS, isValidRule, type CustomRule, type NotifyPlace } from '../src/weather/push';
import type { UserSettings } from '../src/weather/units';
import { fromBase64Url, type PushTarget } from './webpush';

/** One device: where to send, what about, and how to word it. */
export interface Subscriber {
  target: PushTarget;
  places: NotifyPlace[];
  alerts: boolean;
  rain: boolean;
  /** Hour of the day to send the morning summary at; null: none. Missing on devices saved before there was one. */
  summary?: number | null;
  /** Custom condition rules evaluated alongside the hourly forecast. */
  rules?: CustomRule[];
  temp?: 'F' | 'C';
  wind?: UserSettings['wind'];
  precip?: UserSettings['precip'];
  language: Language;
  /** For times, like en-GB. */
  locale: string;
  hour24: boolean;
  /** The device's own time zone, for its nights. */
  zone: string;
}

/** The push services of Chrome, Safari, Firefox and Edge. Anything else could make the Worker call any address. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export function isPushEndpoint(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 2000 || !URL.canParse(v)) return false;
  const url = new URL(v);
  return url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((h) => h.test(url.hostname));
}

const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const within = (v: unknown, limit: number): v is number => typeof v === 'number' && Math.abs(v) <= limit;

function hasBytes(v: unknown, length: number): v is string {
  if (!isText(v, 200)) return false;
  try {
    return fromBase64Url(v).length === length;
  } catch {
    return false;
  }
}

function works(use: () => unknown): boolean {
  try {
    use();
    return true;
  } catch {
    return false;
  }
}

/** What the app sent, checked; null when anything about it is wrong. */
export function parseSubscriber(raw: unknown): Subscriber | null {
  const v = raw as Partial<Subscriber> | null;
  const { endpoint, p256dh, auth } = v?.target ?? {};
  if (!v || !isPushEndpoint(endpoint) || !hasBytes(p256dh, 65) || !hasBytes(auth, 16)) return null;
  const { places, language, locale, zone } = v;
  if (!Array.isArray(places) || !places.length || places.length > MAX_PLACES) return null;
  if (!places.every((p) => p && isText(p.name, 100) && within(p.lat, 90) && within(p.lon, 180))) return null;
  if (!LANGUAGES.some((l) => l.id === language) || !isText(locale, 40) || !isText(zone, 60)) return null;
  if (!works(() => new Intl.DateTimeFormat(locale, { timeZone: zone }))) return null;
  if (v.rules !== undefined && (!Array.isArray(v.rules) || v.rules.length > MAX_RULES || !v.rules.every(isValidRule))) {
    return null;
  }
  const WIND_UNITS: UserSettings['wind'][] = ['kmh', 'mph', 'ms', 'kt'];
  return {
    target: { endpoint, p256dh, auth },
    places: places.map(({ name, lat, lon, located }) => ({ name, lat, lon, ...(located === true && { located }) })),
    alerts: v.alerts === true,
    rain: v.rain === true,
    summary: SUMMARY_HOURS.includes(v.summary ?? NaN) ? v.summary! : null,
    ...(v.rules?.length && { rules: v.rules.map(({ id, kind, value }) => ({ id, kind, value })) }),
    temp: v.temp === 'F' ? 'F' : 'C',
    ...(WIND_UNITS.includes(v.wind as UserSettings['wind']) && { wind: v.wind }),
    ...((v.precip === 'in' || v.precip === 'mm') && { precip: v.precip }),
    language: language!,
    locale,
    hour24: v.hour24 === true,
    zone,
  };
}
