import { describe, expect, it } from 'vitest';
import { messages as en } from '../i18n/en';
import { dueRules, forgetOld, type Told } from '../../notify/checks';
import { parseSubscriber, type Subscriber } from '../../notify/subscriber';
import { airSummary } from './extras';
import { savedPlaceUrls } from './offlineCache';
import { attachModelSpread, type PointForecastHourly } from './pointForecast';
import { parseMetarObservations, parseNwsObservation } from './stationObs';
import type { WeatherManifest } from './types';
import { buildShareUrl, parseUrlState } from './urlState';

const HOUR_MS = 3600e3;

function pt(t: number, overrides: Partial<PointForecastHourly> = {}): PointForecastHourly {
  return {
    t,
    temp: 10,
    feels: 9,
    dew: 4,
    precip: 0,
    windSpeed: 3,
    windDir: 180,
    gust: 5,
    pressure: 1015,
    cloud: 20,
    solar: 200,
    wx: 0,
    radar: 0,
    ...overrides,
  };
}

describe('attachModelSpread', () => {
  it('computes min/max across models covering each hour', () => {
    const t0 = Date.UTC(2026, 11, 28, 12);
    const base = [
      { t: t0, temp: 10, precip: 0.2, windSpeed: 4, windDir: 180, activeVal: 10 },
      { t: t0 + HOUR_MS, temp: 11, precip: 0, windSpeed: 5, windDir: 180, activeVal: 11 },
    ];
    const byModel = {
      hrrr: [pt(t0, { temp: 10, windSpeed: 4, precip: 0.2 }), pt(t0 + HOUR_MS, { temp: 11, windSpeed: 5, precip: 0 })],
      gfs: [pt(t0, { temp: 14, windSpeed: 8, precip: 1.5 }), pt(t0 + HOUR_MS, { temp: 8, windSpeed: 2, precip: 0 })],
      ecmwf: [pt(t0, { temp: 7, windSpeed: 3, precip: 0.5 })],
    };
    const out = attachModelSpread(base, byModel);
    expect(out[0].spread).toEqual({
      tempMin: 7,
      tempMax: 14,
      windMin: 3,
      windMax: 8,
      precipMax: 1.5,
      models: 3,
    });
    expect(out[1].spread?.tempMin).toBe(7); // ecmwf at t0 (7°C) is within 3h maxGapMs
    expect(out[1].spread?.tempMax).toBe(11);
    expect(out[1].spread?.models).toBe(3);
  });

  it('omits spread when fewer than two models are present', () => {
    const t0 = Date.UTC(2026, 11, 28, 12);
    const base = [{ t: t0, temp: 10, precip: 0, windSpeed: 4, windDir: 180, activeVal: 10 }];
    const out = attachModelSpread(base, { hrrr: [pt(t0)] });
    expect(out[0].spread).toBeUndefined();
  });
});

describe('urlState', () => {
  it('round-trips place, layer, model, and timestamp', () => {
    const t = Date.UTC(2026, 11, 29, 15, 0, 0);
    const href = buildShareUrl('https://the-weather-probably.pages.dev/', {
      place: { lat: 40.7128, lon: -74.006, label: 'New York' },
      layer: 'wind10m',
      model: 'hrrr',
      timeMs: t,
    });
    const parsed = parseUrlState(new URL(href).search);
    expect(parsed).toEqual({
      place: { lat: 40.7128, lon: -74.006, label: 'New York' },
      layer: 'wind10m',
      model: 'hrrr',
      timeMs: t,
    });
  });

  it('rejects out-of-range coordinates and unknown models', () => {
    expect(parseUrlState('?lat=999&lon=0')).toBeNull();
    expect(parseUrlState('?model=notamodel')).toBeNull();
    expect(parseUrlState('?model=auto&radar=1&live=satellite')).toEqual({
      model: null,
      radar: true,
      liveKind: 'satellite',
    });
  });
});

describe('savedPlaceUrls', () => {
  it('collects latest, manifest, and point block URLs for saved places', () => {
    const gfs: WeatherManifest = {
      model: 'gfs',
      title: 'GFS',
      resolution: '0.25°',
      run: '20261228_12z',
      dir: '2026122812',
      grid: { type: 'll', nx: 1440, ny: 721, lon0: 0, lat0: 90, step: 0.25 },
      steps: [0, 3],
      hours: { temp2m: [0, 3] },
      layers: { temp2m: { title: 'Temp', unit: 'C', scale: 0.05 } },
      points: { block: 16, layers: ['temp2m'] },
    };
    const urls = savedPlaceUrls([{ lat: 40.7, lon: -74.0 }], { gfs }, () => ['gfs']);
    expect(urls.some((u) => u.endsWith('/forecast/gfs/latest.json'))).toBe(true);
    expect(urls.some((u) => u.endsWith('/forecast/gfs/2026122812/manifest.json'))).toBe(true);
    expect(urls.some((u) => /\/forecast\/gfs\/2026122812\/points\/\d+_\d+\.i16\.gz$/.test(u))).toBe(true);
  });
});

describe('custom push rules', () => {
  const baseSub: Subscriber = {
    target: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      p256dh: Buffer.alloc(65, 1).toString('base64url'),
      auth: Buffer.alloc(16, 2).toString('base64url'),
    },
    places: [{ name: 'Boston', lat: 42.36, lon: -71.06 }],
    alerts: false,
    rain: false,
    rules: [{ id: 'freeze', kind: 'tempBelow', value: 0 }],
    temp: 'C',
    wind: 'kmh',
    precip: 'mm',
    language: 'en',
    locale: 'en-US',
    hour24: true,
    zone: 'America/New_York',
  };

  it('validates custom rules in parseSubscriber', () => {
    expect(parseSubscriber(baseSub)?.rules).toEqual([{ id: 'freeze', kind: 'tempBelow', value: 0 }]);
    expect(parseSubscriber({ ...baseSub, rules: [{ id: 'bad', kind: 'tempBelow', value: 999 }] })).toBeNull();
  });

  it('triggers dueRules when threshold is crossed within 12 hours and dedupes afterwards', () => {
    const nowMs = Date.UTC(2026, 11, 28, 17, 0); // 12:00 EST (daytime)
    const hourly = [
      pt(nowMs, { temp: 3 }),
      pt(nowMs + 2 * HOUR_MS, { temp: -1 }),
    ];
    const told: Told = { alerts: {}, rain: {} };
    const due = dueRules(baseSub.places[0], hourly, baseSub, told, en, 'America/New_York', nowMs);
    expect(due).toHaveLength(1);
    expect(due[0].message.title).toContain('0°C');
    expect(due[0].message.body).toBe('Boston');

    due[0].done(told);
    const again = dueRules(baseSub.places[0], hourly, baseSub, told, en, 'America/New_York', nowMs + HOUR_MS);
    expect(again).toHaveLength(0);

    forgetOld(told, nowMs + 24 * HOUR_MS);
    expect(Object.keys(told.rules ?? {})).toHaveLength(0);
  });
});

describe('station observations', () => {
  it('parses NWS observation JSON', () => {
    const nowMs = Date.UTC(2026, 11, 28, 18, 0);
    const obs = parseNwsObservation(
      {
        properties: {
          timestamp: new Date(nowMs - 10 * 60e3).toISOString(),
          temperature: { value: 6.5 },
          dewpoint: { value: 1.0 },
          windSpeed: { value: 18 }, // km/h -> 5 m/s
          windGust: { value: null },
          windDirection: { value: 270 },
          barometricPressure: { value: 101800 }, // Pa -> 1018 hPa
          visibility: { value: 16000 }, // m -> 16 km
          textDescription: 'Mostly Cloudy',
        },
      },
      'KBOS',
      'Boston Logan',
      5.2,
      nowMs,
    );
    expect(obs?.stationId).toBe('KBOS');
    expect(obs?.temp).toBe(6.5);
    expect(obs?.windSpeed).toBeCloseTo(5, 5);
    expect(obs?.pressure).toBeCloseTo(1018, 5);
  });

  it('picks the closest fresh METAR observation', () => {
    const nowMs = Date.UTC(2026, 11, 28, 18, 0);
    const obs = parseMetarObservations(
      [
        { icaoId: 'FAR1', name: 'Far', lat: 51.9, lon: -0.1, obsTime: Math.floor(nowMs / 1000) - 600, temp: 4, wspd: 10, wdir: 200 },
        { icaoId: 'EGLL', name: 'London Heathrow', lat: 51.47, lon: -0.45, obsTime: Math.floor(nowMs / 1000) - 300, temp: 7, wspd: 12, wdir: 250, altim: 1020 },
      ],
      51.5,
      -0.12,
      nowMs,
    );
    expect(obs?.stationId).toBe('EGLL');
    expect(obs?.temp).toBe(7);
    expect(obs?.windSpeed).toBeCloseTo(12 * 0.514444, 3);
  });
});

describe('airSummary', () => {
  it('computes 24h EPA level and flags sensitive-or-worse as notable', () => {
    const t0 = Date.UTC(2026, 11, 29, 0);
    const makeDay = (pm25: number) =>
      Array.from({ length: 9 }, (_, i) => ({ t: t0 + i * 3 * HOUR_MS, pm25, pm10: pm25 * 1.5, dust: 5 }));

    const good = airSummary(makeDay(6), t0);
    expect(good?.level).toBe('good');
    expect(good?.notable).toBe(false);

    const sensitive = airSummary(makeDay(42), t0);
    expect(sensitive?.level).toBe('sensitive');
    expect(sensitive?.notable).toBe(true);
  });
});
