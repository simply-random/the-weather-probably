import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n';
import type { AirHour, Sea, SeaHour } from './extras';
import { noticeText, pickNotices, placeNotices } from './notices';
import { DEFAULT_SETTINGS } from './units';

const HOUR = 3600e3;
const noon = Date.parse('2026-12-28T12:00:00Z');
const settings = { ...DEFAULT_SETTINGS, precip: 'mm' as const, hour24: true };
const steps = Array.from({ length: 41 }, (_, i) => noon - 6 * HOUR + i * 3 * HOUR);
const sky = (cloud: number) => Array.from({ length: 49 }, (_, i) => ({ t: noon + i * HOUR, cloud }));
const kp = (v: number) => Array.from({ length: 16 }, (_, i) => ({ ms: noon + i * 3 * HOUR, kp: v }));
const dayOf = (t: number) => new Date(t).getUTCDate();
const air = (pm25: (day: number) => number): AirHour[] => steps.map((t) => ({ t, pm25: pm25(dayOf(t)), pm10: 10, dust: 0 }));
const sea = (swell: (day: number) => number, km = 10): Sea => ({
  km, bearing: 0, hours: steps.map((t) => ({ t, swell: swell(dayOf(t)) }) as SeaHour),
});
const at = { lat: 52, lon: 0, nowMs: noon, zone: 'UTC', hourly: sky(5), kp: null, sea: null, air: null };

afterEach(() => setLanguage('en'));

describe('notices for a saved place', () => {
  it('says nothing on quiet days or without data', () => {
    expect(placeNotices(at)).toEqual([]);
    expect(placeNotices({ ...at, kp: kp(1), air: air(() => 12), sea: sea(() => 1.5) })).toEqual([]);
  });

  it('announces the aurora only when the sky is clear enough', () => {
    const [n] = placeNotices({ ...at, kp: kp(7) });
    expect(n).toMatchObject({ kind: 'aurora', dayKey: '2026-12-28', chance: 'likely' });
    expect(noticeText(n, noon, settings, 'UTC')).toMatch(/^Aurora: Good chance · 1\d:\d\d – /);
    expect(placeNotices({ ...at, kp: kp(7), hourly: sky(95) })).toEqual([]);
    expect(placeNotices({ ...at, kp: kp(7), hourly: [] })).toEqual([]);
    // Possible low on the horizon most nights this far north
    expect(placeNotices({ ...at, lat: 60, kp: kp(1) })).toEqual([]);
    expect(placeNotices({ ...at, lat: 52, kp: kp(5) })).toMatchObject([{ chance: 'possible' }]);
  });

  it('picks the worst day, or the day asked for', () => {
    const all = placeNotices({ ...at, air: air((d) => (d === 30 ? 150 : d === 29 ? 45 : 5)), sea: sea((d) => (d === 29 ? 4 : d === 31 ? 3.2 : 1)) });
    expect(pickNotices(all, null).map((n) => noticeText(n, noon, settings, 'UTC'))).toEqual([
      'Particle Pollution: Very unhealthy · Wednesday', 'Swell: 4.0 m · Tomorrow',
    ]);
    expect(pickNotices(all, '2026-12-31')).toEqual([{ kind: 'swell', dayKey: '2026-12-31', height: 3.2 }]);
    expect(pickNotices(all, '2027-01-01')).toEqual([]);
  });

  it('goes by the calendar of the place', () => {
    // 21:00 UTC on the 28th is already the 29th in Tokyo
    const evening = noon + 9 * HOUR;
    const all = placeNotices({ ...at, zone: 'Asia/Tokyo', nowMs: evening, sea: sea((d) => (d === 28 ? 5 : 1)) });
    expect(all).toEqual([{ kind: 'swell', dayKey: '2026-12-29', height: 5 }]);
    expect(noticeText(all[0], evening, settings, 'Asia/Tokyo')).toBe('Swell: 5.0 m · Today');
  });

  it('leaves out swell far outside a fjord', () => {
    expect(placeNotices({ ...at, sea: sea(() => 6, 50) })).toEqual([]);
  });
});
