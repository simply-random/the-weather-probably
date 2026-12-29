import { afterEach, describe, expect, it, vi } from 'vitest';
import { outlookDays, readOutlook, uvAt, uvLevel, type Outlook } from './outlook';
import { satelliteFrames, SATELLITES } from './satellite';
import { stormPoint, stormTime } from './storms';
import { nearestStation, parseStations, parseTurns, tideAt } from './tides';
import type { WeatherManifest } from './types';
import { DEFAULT_SETTINGS, formatBySettings } from './units';
import { unusualHeadline } from './summary';

const HOUR = 3600e3;
const at = (iso: string) => Date.parse(iso);

const run = (dir: string) => ({ dir }) as WeatherManifest;
const layersOf = (byId: Record<string, Record<number, number>>) =>
  new Map(Object.entries(byId).map(([id, hours]) => [id, new Map(Object.entries(hours).map(([h, v]) => [Number(h), [v]]))]));

describe('outlook', () => {
  it('takes chances from NBM and goes on with the worldwide ones', () => {
    const { chances } = readOutlook(
      { run: run('2026122800'), layers: layersOf({ pop: { 6: 1, 12: 2, 18: 3, 24: 4, 30: 5 } }) },
      { run: run('2026122806'), layers: layersOf({ pop: { 6: 60, 12: 70, 18: NaN } }) },
    );
    expect(chances.map((b) => [new Date(b.from).getUTCHours(), b.pct, b.source])).toEqual([
      [6, 60, 'NBM'], [12, 70, 'NBM'], [18, 4, 'GEFS'], [0, 5, 'GEFS'],
    ]);
  });

  it('sums up the local day, without hours that are over', () => {
    const blocks = [90, 20, 40, 10].map((pct, i) => ({
      from: at('2026-12-28T06:00Z') + i * 6 * HOUR, to: at('2026-12-28T12:00Z') + i * 6 * HOUR, pct, source: 'GEFS',
    }));
    const o: Outlook = {
      chances: blocks,
      uvBase: blocks.map(({ from, to }) => ({ from, to, value: 10 })),
      unusual: [{ t: at('2026-12-28T12:00Z'), value: 4 }, { t: at('2026-12-28T18:00Z'), value: 6 }, { t: at('2026-12-30T12:00Z'), value: 9 }],
    };
    const days = outlookDays(o, 29.76, -95.37, 'America/Chicago', at('2026-12-28T13:00Z'));
    const today = days.get('2026-12-28')!;
    expect(today.chance).toBe(40); // 90% was before dawn; the block from 6 PM is still today
    expect(today.unusual).toBe(5);
    // Noon in Houston is about 12:24, with the sun 37° high
    expect(new Date(today.uv!.ms).toISOString()).toBe('2026-12-28T18:30:00.000Z');
    expect(today.uv!.value).toBeCloseTo(10 * Math.sin((36.9 * Math.PI) / 180) ** 2.42, 1);
    // Only part of the next day's sun is covered, and one comparison isn't a day
    expect(days.get('2026-12-29')?.uv).toBeUndefined();
    expect(days.get('2026-12-30')?.unusual).toBeUndefined();
    expect(uvAt(o, 29.76, -95.37, at('2026-12-29T05:00Z'))).toBe(0);
    expect(uvAt(o, 29.76, -95.37, at('2026-12-31T05:00Z'))).toBeNaN();
  });

  it('names UV levels like the WHO, from the rounded index', () => {
    expect([0, 2.4, 2.6, 5.4, 6, 8, 10.6].map(uvLevel)).toEqual(['low', 'low', 'moderate', 'moderate', 'high', 'veryHigh', 'extreme']);
  });

  it('writes differences in the unit, without the 32 degrees', () => {
    const c = { ...DEFAULT_SETTINGS, temp: 'C' as const };
    expect(formatBySettings('anomaly', DEFAULT_SETTINGS, 5)).toBe('+9°F');
    expect(formatBySettings('anomaly', c, -5.2)).toBe('−5°C');
    expect(formatBySettings('anomaly', c, -0.2)).toBe('0°C');
    expect(unusualHeadline(-5, DEFAULT_SETTINGS)).toBe('9° colder than usual today');
    expect(unusualHeadline(2, DEFAULT_SETTINGS)).toBe('');
  });
});

describe('satellite', () => {
  it('shows nothing younger than an hour, on the half hour', () => {
    for (const now of ['2026-12-28T12:04Z', '2026-12-28T12:05Z', '2026-12-28T12:34Z']) {
      const frames = satelliteFrames(at(now));
      const age = (at(now) - frames[5].timeMs) / 60e3;
      expect(age).toBeGreaterThanOrEqual(65);
      expect(age).toBeLessThan(95);
      expect(frames[5].timeMs % (30 * 60e3)).toBe(0);
      expect(frames[5].timeMs - frames[0].timeMs).toBe(2.5 * HOUR);
    }
  });

  it('covers every longitude once', () => {
    const spans = SATELLITES.map((s) => s.lon).sort((a, b) => a[0] - b[0]);
    expect(spans[0][0]).toBe(-180);
    expect(spans.at(-1)![1]).toBe(180);
    spans.slice(1).forEach(([west], i) => expect(west).toBe(spans[i][1]));
  });
});

describe('tides', () => {
  it('finds the nearest station, also across the date line, but none too far off', () => {
    const list = parseStations('1\t29.3\t-94.8\tGalveston\n2\t29.5\t-94.9\tEagle Point\n3\t51.9\t-179.9\tAtka\n');
    expect(nearestStation(list, -94.92, 29.55)).toMatchObject({ station: { id: '2', name: 'Eagle Point' } });
    expect(nearestStation(list, 179.9, 51.9)).toMatchObject({ station: { id: '3' } });
    expect(nearestStation(list, -95.9, 29.7)).toBeNull();
  });

  it('reads highs and lows and follows the water between them', () => {
    const turns = parseTurns({
      predictions: [{ t: '2026-12-28 05:00', v: '0.100', type: 'L' }, { t: '2026-12-28 11:00', v: '1.300', type: 'H' }],
    });
    expect(turns[1]).toEqual({ t: at('2026-12-28T11:00Z'), height: 1.3, high: true });
    expect(tideAt(turns, at('2026-12-28T08:00Z'))).toBeCloseTo(0.7);
    expect(tideAt(turns, at('2026-12-28T05:00Z'))).toBeCloseTo(0.1);
    expect(tideAt(turns, at('2026-12-28T12:00Z'))).toBeNaN();
    expect(() => parseTurns({ error: { message: 'No Predictions data was found.' } })).toThrow();
  });
});

describe('storms', () => {
  const now = at('2026-10-31T22:00Z');

  it('puts times in the right month', () => {
    expect(stormTime('31/1800', now)).toBe(at('2026-10-31T18:00Z'));
    expect(stormTime('02/0600', now)).toBe(at('2026-11-02T06:00Z'));
    expect(stormTime('', now)).toBeNaN();
  });

  it('tells hurricanes from tropical and former storms', () => {
    const point = { stormname: 'Milton', stormtype: 'MH', maxwind: 125, gust: 150, mslp: 929, tau: 0, validtime: '31/1800' };
    expect(stormPoint(point, now)).toMatchObject({ name: 'Milton', kind: 'mh', category: 4, mark: '4', ahead: 0, pressure: 929 });
    expect(stormPoint(point, now).wind).toBeCloseTo(64.3, 1);
    expect(stormPoint({ ...point, stormtype: 'TS', maxwind: 50, mslp: 9999 }, now)).toMatchObject({ kind: 'ts', category: 0, mark: 'S', pressure: NaN });
    expect(stormPoint({ ...point, stormtype: 'TD', maxwind: 30 }, now)).toMatchObject({ kind: 'td', mark: 'D' });
    expect(stormPoint({ ...point, stormtype: 'EX', maxwind: 70 }, now)).toMatchObject({ kind: 'other', mark: '' });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('asks for nothing more when there are no storms', async () => {
    const fetched = vi.fn(async () => Response.json({ type: 'FeatureCollection', features: [] }));
    vi.stubGlobal('fetch', fetched);
    vi.resetModules();
    const { fetchStorms } = await import('./storms');
    expect(await fetchStorms()).toBeNull();
    expect(await fetchStorms()).toBeNull();
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
