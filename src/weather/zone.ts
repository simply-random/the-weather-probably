import { locale } from '../i18n';

const formatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(zone: string | undefined): Intl.DateTimeFormat {
  const key = zone ?? '';
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    });
    formatters.set(key, f);
  }
  return f;
}

export interface LocalTime {
  /** Like 2026-12-28, so days sort as text. */
  day: string;
  hour: number;
  minute: number;
}

/** Date and time on the clocks of a time zone; the device's own when no zone is given. */
export function localTime(ms: number, zone?: string): LocalTime {
  const p: Record<string, string> = {};
  for (const { type, value } of partsFormatter(zone).formatToParts(ms)) p[type] = value;
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
}

/** Short name of the zone, like PST; empty when its clocks show the same time as the device's. */
export function zoneNote(ms: number, zone?: string): string {
  const there = localTime(ms, zone);
  const here = localTime(ms);
  if (there.day === here.day && there.hour === here.hour && there.minute === here.minute) return '';
  const parts = new Intl.DateTimeFormat(locale(), { timeZone: zone, timeZoneName: 'short' }).formatToParts(ms);
  return parts.find((p) => p.type === 'timeZoneName')?.value ?? '';
}
