import { locale, t } from '../i18n';
import { AIR_LEVELS, MAX_SURF_KM, airLevel, dayFrom, type AirHour, type AirLevel, type Sea } from './extras';
import { auroraChance, peakKp, skyTonight, type AuroraChance, type KpPeriod, type Span } from './sky';
import { formatBySettings, formatClock, type UserSettings } from './units';
import { localTime } from './zone';

/** Things worth knowing ahead at a saved place, beyond its weather and the official warnings. */

/** `dayKey`: the local day it is about, like 2026-12-28. */
export type Notice =
  | { kind: 'aurora'; dayKey: string; chance: Exclude<AuroraChance, 'unlikely'>; span: Span }
  | { kind: 'air'; dayKey: string; level: AirLevel }
  | { kind: 'swell'; dayKey: string; height: number };

/** Swell (m) from which it counts as big. */
const BIG_SWELL_M = 3;
/** Kp from which a faint glow on the horizon is out of the ordinary; below it many northern towns have it most nights. */
const ACTIVE_KP = 4;
/** Particle levels before this one are not worth a notice. */
const BAD_AIR = AIR_LEVELS.indexOf('sensitive');

interface NoticeInput {
  lat: number;
  lon: number;
  nowMs: number;
  zone: string | undefined;
  hourly: Array<{ t: number; cloud: number }>;
  kp: KpPeriod[] | null;
  sea: Sea | null;
  air: AirHour[] | null;
}

/** Every notice for the coming days. */
export function placeNotices({ lat, lon, nowMs, zone, hourly, kp, sea, air }: NoticeInput): Notice[] {
  const today = localTime(nowMs, zone).day;
  const out: Notice[] = [];

  // Only where the clouds let it through, and it gets darker than dusk
  const sky = kp && skyTonight(lat, lon, nowMs, hourly);
  if (sky?.best && sky.dark?.level !== 'twilight') {
    const peak = peakKp(kp!, sky.best);
    const chance = auroraChance(lat, lon, peak);
    if (chance === 'likely' || (chance === 'possible' && peak >= ACTIVE_KP)) out.push({ kind: 'aurora', dayKey: today, chance, span: sky.best });
  }

  if (air) {
    const starts = new Map([[today, nowMs]]);
    for (const { t: ms } of air) {
      const { day } = localTime(ms, zone);
      if (day > today && !starts.has(day)) starts.set(day, ms);
    }
    for (const [dayKey, ms] of starts) {
      const level = airLevel(dayFrom(air, ms));
      if (level && AIR_LEVELS.indexOf(level) >= BAD_AIR) out.push({ kind: 'air', dayKey, level });
    }
  }

  // Swell far outside a fjord says nothing about the water there
  if (sea && sea.km <= MAX_SURF_KM) {
    const highest = new Map<string, number>();
    for (const h of sea.hours) {
      if (h.t < nowMs - 1.5 * 3600e3 || !(h.swell >= BIG_SWELL_M)) continue;
      const { day } = localTime(h.t, zone);
      const dayKey = day < today ? today : day;
      highest.set(dayKey, Math.max(h.swell, highest.get(dayKey) ?? 0));
    }
    for (const [dayKey, height] of highest) out.push({ kind: 'swell', dayKey, height });
  }
  return out;
}

const weight = (n: Notice) => (n.kind === 'swell' ? n.height : n.kind === 'air' ? AIR_LEVELS.indexOf(n.level) : 0);

/** The notices about one day, or (`dayKey` null) the strongest of each kind, the earliest of equals. */
export function pickNotices(notices: Notice[], dayKey: string | null): Notice[] {
  if (dayKey) return notices.filter((n) => n.dayKey === dayKey);
  const best = new Map<Notice['kind'], Notice>();
  for (const n of notices) {
    const have = best.get(n.kind);
    if (!have || weight(n) > weight(have) || (weight(n) === weight(have) && n.dayKey < have.dayKey)) best.set(n.kind, n);
  }
  return [...best.values()];
}

/** Today, Tomorrow or the weekday. */
function dayWord(dayKey: string, today: string): string {
  const noon = Date.parse(`${dayKey}T12:00Z`);
  const ahead = Math.round((noon - Date.parse(`${today}T12:00Z`)) / 86400e3);
  const word =
    ahead < 2
      ? new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(ahead, 'day')
      : new Date(noon).toLocaleDateString(locale(), { weekday: 'long', timeZone: 'UTC' });
  return word.charAt(0).toLocaleUpperCase(locale()) + word.slice(1);
}

export function noticeText(n: Notice, nowMs: number, settings: UserSettings, zone: string | undefined): string {
  if (n.kind === 'aurora') {
    const clock = (ms: number) => formatClock(ms, settings.hour24, zone);
    return `${t('aurora')}: ${t(`aurora.${n.chance}`)} · ${clock(n.span.from)} – ${clock(n.span.to)}`;
  }
  const what =
    n.kind === 'air'
      ? `${t('air')}: ${t(`air.${n.level}`)}`
      : `${t('layer.swell')}: ${formatBySettings('swell', settings, n.height)}`;
  return `${what} · ${dayWord(n.dayKey, localTime(nowMs, zone).day)}`;
}
