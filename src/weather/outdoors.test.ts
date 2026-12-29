import { afterEach, describe, expect, it, vi } from 'vitest';
import { spread } from '../components/SkyChart';
import { airLevel, cellsNear, fetchSea, type AirHour } from './extras';
import {
  auroraChance, cloudAt, darkest, magneticLatitude, moonAltitude, moonCrossings, moonPhase, nextNight, parseKp, peakKp,
  skyTonight, sunCrossings,
} from './sky';
import type { LatLonGrid, WeatherManifest } from './types';

const HOUR = 3600e3;
const utc = (s: string) => Date.parse(`${s}Z`);

afterEach(() => vi.unstubAllGlobals());

// Times from the US Naval Observatory (aa.usno.navy.mil), in UTC
const REFERENCE = [
  { at: 'London', lat: 51.5, lon: 0, day: '2026-12-28', sun: ['+08:05', '-15:58'], moon: ['-10:44', '+22:07'], lit: 74 },
  { at: 'Sydney', lat: -33.9, lon: 151.2, day: '2026-06-15', sun: ['-06:53', '+20:59'], moon: ['-06:40', '+22:10'], lit: 0 },
  { at: 'Tromsø in June', lat: 69.65, lon: 18.95, day: '2026-06-21', sun: [], moon: ['+10:18', '-22:14'], lit: 46 },
  { at: 'Tromsø in December', lat: 69.65, lon: 18.95, day: '2026-12-21', sun: [], moon: [], lit: 90 },
  { at: 'Quito', lat: 0, lon: -78.5, day: '2026-03-10', sun: ['+11:21', '-23:27'], moon: ['+04:17', '-16:41'], lit: 59 },
  { at: 'New York', lat: 40.7, lon: -74, day: '2027-08-20', sun: ['+10:11', '-23:47'], moon: ['+00:39', '-13:24'], lit: 91 },
];

describe('sun and moon', () => {
  it.each(REFERENCE)('match the published times: $at', ({ lat, lon, day, sun, moon, lit }) => {
    const start = utc(`${day}T00:00:00`);
    for (const [found, want] of [
      [sunCrossings(lat, lon, start, start + 24 * HOUR), sun],
      [moonCrossings(lat, lon, start, start + 24 * HOUR), moon],
    ] as const) {
      expect(found.map((e) => e.up)).toEqual(want.map((w) => w[0] === '+'));
      found.forEach((e, i) => expect(Math.abs(e.ms - utc(`${day}T${want[i].slice(1)}:00`)), want[i]).toBeLessThan(2.5 * 60e3));
    }
    expect(Math.abs(moonPhase(start + 12 * HOUR).lit * 100 - lit)).toBeLessThan(2);
  });

  it('names the phase', () => {
    expect(moonPhase(utc('2026-06-15T03:00:00')).phase).toBe('new');
    expect(moonPhase(utc('2026-12-28T12:00:00'))).toMatchObject({ phase: 'waningGibbous', waxing: false });
    expect(moonPhase(utc('2026-12-21T12:00:00'))).toMatchObject({ phase: 'waxingGibbous', waxing: true });
  });
});

describe('tonight', () => {
  const [lat, lon] = [51.5, 0];
  const noon = utc('2026-12-28T12:00:00');
  const hourly = (cloud: (hour: number) => number, from = noon) =>
    Array.from({ length: 49 }, (_, i) => ({ t: from + i * HOUR, cloud: cloud(i) }));

  it('is the coming night by day and the current one after dark', () => {
    expect(nextNight(lat, lon, noon)!.from).toBeCloseTo(utc('2026-12-28T15:58:00'), -6);
    const late = utc('2026-12-28T23:00:00');
    expect(nextNight(lat, lon, late)!.from).toBe(late);
    // A quarter of an hour before sunrise
    expect(nextNight(lat, lon, utc('2026-12-28T07:50:00'))!.from).toBeGreaterThan(noon);
  });

  it('handles midnight sun, polar night and white nights', () => {
    expect(nextNight(69.65, 18.95, utc('2026-06-21T12:00:00'))).toBeNull();
    expect(skyTonight(69.65, 18.95, utc('2026-06-21T12:00:00'), []).verdict).toBe('bright');
    const polar = nextNight(69.65, 18.95, utc('2026-12-21T12:00:00'))!;
    expect(polar.to - polar.from).toBe(24 * HOUR);
    expect(darkest(69.65, 18.95, polar)!.level).toBe('full');
    const june = nextNight(55, 10, utc('2026-06-21T12:00:00'))!;
    expect(darkest(55, 10, june)!.level).not.toBe('full');
    expect(skyTonight(55, 10, utc('2026-06-21T12:00:00'), []).neverFull).toBe(true);
    // Close to dawn after a fully dark night
    const dawn = skyTonight(51.5, 0, utc('2026-12-28T06:30:00'), []);
    expect(dawn.dark!.level).not.toBe('full');
    expect(dawn.neverFull).toBe(false);
  });

  it('shows 24 hours around the whole night', () => {
    const sunUp = utc('2026-12-29T08:05:00');
    const middle = (utc('2026-12-28T15:58:00') + sunUp) / 2;
    // The same hours before and during the night
    for (const at of ['2026-12-28T12:00:00', '2026-12-28T23:00:00', '2026-12-29T05:00:00']) {
      const { day } = skyTonight(lat, lon, utc(at), []);
      expect(Math.abs(day.from + 12 * HOUR - middle), at).toBeLessThan(3 * 60e3);
      expect(day.to - day.from).toBe(24 * HOUR);
    }
    // Neither the midnight sun nor the polar night has a middle
    for (const at of [utc('2026-06-21T12:00:00'), utc('2026-12-21T01:00:00')]) {
      expect(skyTonight(69.65, 18.95, at, []).day).toEqual({ from: at, to: at + 24 * HOUR });
    }
  });

  it('keeps the times under the chart apart and inside it', () => {
    expect(spread([100, 200], 60, 300)).toEqual([100, 200]);
    expect(spread([140, 160], 60, 300)).toEqual([140, 200]);
    expect(spread([5, 280, 295], 60, 300)).toEqual([30, 210, 270]);
  });

  it('finds the longest clear stretch in the dark', () => {
    // Clear from 20:00 to 23:00
    const sky = skyTonight(lat, lon, noon, hourly((h) => (h >= 8 && h <= 11 ? 5 : 90)));
    expect(sky.verdict).toBe('good');
    expect(Math.abs(sky.best!.from - utc('2026-12-28T20:00:00'))).toBeLessThan(0.5 * HOUR);
    expect(Math.abs(sky.best!.to - utc('2026-12-28T23:00:00'))).toBeLessThan(0.5 * HOUR);
    expect(sky.moonlight).toBe(false);
    // The moon is up after 22:07
    expect(skyTonight(lat, lon, noon, hourly((h) => (h >= 12 ? 5 : 90))).moonlight).toBe(true);
  });

  it('tells broken cloud, overcast and a missing forecast apart', () => {
    expect(skyTonight(lat, lon, noon, hourly(() => 45)).verdict).toBe('fair');
    expect(skyTonight(lat, lon, noon, hourly(() => 95))).toMatchObject({ verdict: 'poor', best: null });
    expect(skyTonight(lat, lon, noon, []).verdict).toBe('unknown');
    expect(cloudAt([{ t: 0, cloud: 0 }, { t: 4 * HOUR, cloud: 100 }], HOUR)).toBe(25);
    expect(cloudAt([{ t: 0, cloud: 0 }, { t: 12 * HOUR, cloud: 100 }], HOUR)).toBeNaN();
  });
});

describe('aurora', () => {
  it('depends on the distance to the magnetic pole, not the geographic one', () => {
    // Both at about 45° north and 45° south, but far apart in magnetic latitude
    expect(magneticLatitude(45, -93)).toBeGreaterThan(magneticLatitude(45, 10) + 6);
    expect(auroraChance(69.65, 18.95, 1)).toBe('likely');
    expect(auroraChance(51.5, 0, 2)).toBe('unlikely');
    expect(auroraChance(45, -93, 6)).not.toBe('unlikely');
    expect(auroraChance(-46.4, 168.4, 6)).not.toBe('unlikely');
  });

  it('takes the strongest period of the night', () => {
    const rows = [
      { time_tag: '2026-12-28T18:00:00', kp: 2 }, { time_tag: '2026-12-28T21:00:00', kp: '4.33' },
      { time_tag: '2026-12-29T09:00:00', kp: 7 }, { time_tag: 'x', kp: 9 }, { time_tag: '2026-12-29T00:00:00', kp: null },
    ];
    const periods = parseKp(rows);
    const night = { from: utc('2026-12-28T20:00:00'), to: utc('2026-12-29T06:00:00') };
    expect(peakKp(periods, night)).toBe(4.33);
    expect(peakKp(periods, { from: 0, to: 1 })).toBeNaN();
    expect(parseKp({})).toEqual([]);
  });
});

describe('sea near a place', () => {
  const grid: LatLonGrid = { type: 'll', nx: 1440, ny: 721, lon0: 0, lat0: 90, step: 0.25 };
  const manifest = {
    model: 'wave', title: 'GFS-Wave', run: '2026-12-28T00:00Z', grid, steps: [0], hours: { wave: [0], wavedir: [0] },
    layers: { wave: { title: '', unit: 'm', scale: 0.01 }, wavedir: { title: '', unit: '', scale: 0.001, vector: true } },
    points: { block: 16, layers: ['wave', 'wavedir'] },
  };

  /** Serves place files that are land but for one grid point, with 2.5 m waves from the west there. */
  function serve(dir: string, seaRow: number, seaCol: number): { m: WeatherManifest; files: string[] } {
    const files: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      files.push(url);
      const [br, bc] = url.match(/points\/(\d+)_(\d+)/)!.slice(1).map(Number);
      const raw = new Uint16Array(3 * 17 * 17);
      [250, 1000, 0].forEach((sea, k) => {
        for (let r = 0; r < 17; r += 1) {
          let before = 0;
          for (let c = 0; c < 17; c += 1) {
            const v = br * 16 + r === seaRow && (bc * 16 + c) % 1440 === seaCol ? sea : -32768;
            raw[(k * 17 + r) * 17 + c] = v - before;
            before = v;
          }
        }
      });
      return new Response(raw.buffer);
    });
    return { m: { ...manifest, dir } as unknown as WeatherManifest, files };
  }

  it('lists grid points by distance, also across the date line of the grid', () => {
    const cells = cellsNear(grid, 0.05, 50);
    expect(cells[0]).toMatchObject({ row: 160, col: 0 });
    expect(cells.some((c) => c.col === 1439)).toBe(true);
    expect(cells.every((c, i) => c.km <= 65 && (i === 0 || c.km >= cells[i - 1].km))).toBe(true);
    expect(cellsNear(grid, 10, 90).every((c) => c.row >= 0)).toBe(true);
  });

  it('finds water in the next file', async () => {
    // Column 15 is in the first file; the sea at column 17 only in the second
    const { m, files } = serve('2026122800', 160, 17);
    const sea = await fetchSea(m, 4.0, 50);
    expect(sea?.hours[0].wave).toBeCloseTo(2.5);
    expect(sea?.hours[0].dir).toBeCloseTo(270);
    expect(sea?.hours[0].swell).toBeNaN();
    expect(new Set(files).size).toBe(files.length);
  });

  it('says how far off the sea outside a fjord is, and where', async () => {
    // Two grid points north and one west of the place
    const { m } = serve('2026122812', 158, 15);
    const sea = await fetchSea(m, 4.0, 50);
    expect(sea!.km).toBeCloseTo(Math.hypot(55.6, 17.9), 0);
    expect(sea!.bearing).toBeCloseTo(-17.8, 0);
  });

  it('has nothing to say far from the sea', async () => {
    const { m } = serve('2026122806', 160, 30);
    expect(await fetchSea(m, 4.0, 50)).toBeNull();
  });
});

describe('particle levels', () => {
  const day = (pm25: number, pm10: number, hours = 24): AirHour[] =>
    Array.from({ length: hours / 3 + 1 }, (_, i) => ({ t: i * 3 * HOUR, pm25, pm10, dust: 0 }));

  it('goes by the worse of fine and coarse particles', () => {
    expect(airLevel(day(9, 20))).toBe('good');
    expect(airLevel(day(9.1, 20))).toBe('moderate');
    expect(airLevel(day(5, 200))).toBe('sensitive');
    expect(airLevel(day(300, 20))).toBe('hazardous');
  });

  it('needs most of a day', () => {
    expect(airLevel(day(5, 5, 12))).toBeNull();
    expect(airLevel(day(NaN, 5))).toBeNull();
  });
});
