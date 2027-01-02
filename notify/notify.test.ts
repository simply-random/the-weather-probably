import { describe, expect, it } from 'vitest';
import { messages as text } from '../src/i18n/en';
import type { PointForecastHourly } from '../src/weather/pointForecast';
import { placeFromHash, placeFromMessage } from '../src/weather/push';
import { dueAlerts, dueRain, dueRules, dueSummary, forgetOld, nextSummary, parseAlerts, summaryDue, type Told } from './checks';
import { parseSubscriber, type Subscriber } from './subscriber';
import { authorization, createSigningKeys, encrypt, fromBase64Url, toBase64Url } from './webpush';

const HOUR = 3600e3;
const NOON = Date.parse('2026-12-28T18:00Z'); // in Houston
const NIGHT = Date.parse('2026-12-29T08:00Z');
const ZONE = 'America/Chicago';
const houston = { name: 'Houston', lat: 29.76, lon: -95.37 };
const katy = { name: 'Katy', lat: 29.79, lon: -95.82 };
const DEVICE = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
const AUTH = 'BTBZMqHH6r4Tts7J_aSIgg';
const who: Subscriber = {
  target: { endpoint: 'https://web.push.apple.com/abc', p256dh: DEVICE, auth: AUTH },
  places: [houston, katy], alerts: true, rain: true, summary: 7, temp: 'F', language: 'en', locale: 'en-US', hour24: false, zone: ZONE,
};
const nothing = (): Told => ({ alerts: {}, rain: {} });

describe('web push', () => {
  it('encrypts the example of RFC 8291', async () => {
    const pub = fromBase64Url('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
    const curve = { name: 'ECDH', namedCurve: 'P-256' };
    const jwk = {
      kty: 'EC', crv: 'P-256', d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
      x: toBase64Url(pub.slice(1, 33)), y: toBase64Url(pub.slice(33)),
    };
    const pair = {
      publicKey: await crypto.subtle.importKey('raw', pub, curve, true, []),
      privateKey: await crypto.subtle.importKey('jwk', jwk, curve, true, ['deriveBits']),
    };
    const body = await encrypt(who.target, 'When I grow up, I want to be a watermelon', pair, fromBase64Url('DGv6ra1nlYgDCS1FRnbzlw'));
    expect(toBase64Url(body)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
        'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
        'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('signs for the push service, with the key the app subscribes with', async () => {
    const keys = await createSigningKeys();
    const [, token, k] = (await authorization('https://web.push.apple.com/abc', keys, 'https://x.test', NOON)).match(/^vapid t=(.+), k=(.+)$/)!;
    const [head, claims, signature] = token.split('.');
    expect(k).toBe(keys.publicKey);
    expect(JSON.parse(atob(claims))).toEqual({ aud: 'https://web.push.apple.com', exp: NOON / 1000 + 12 * 3600, sub: 'https://x.test' });
    const key = await crypto.subtle.importKey('raw', fromBase64Url(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const signed = new TextEncoder().encode(`${head}.${claims}`);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, fromBase64Url(signature), signed)).toBe(true);
  });
});

describe('what a device may ask for', () => {
  it('accepts what the app sends', () => expect(parseSubscriber(JSON.parse(JSON.stringify(who)))).toEqual(who));

  it.each([
    ['nothing', null],
    ['another address', { ...who, target: { ...who.target, endpoint: 'https://example.com/x' } }],
    ['a lookalike address', { ...who, target: { ...who.target, endpoint: 'https://push.apple.com.example.com/x' } }],
    ['a short key', { ...who, target: { ...who.target, p256dh: 'AAAA' } }],
    ['no places', { ...who, places: [] }],
    ['too many places', { ...who, places: Array(11).fill(houston) }],
    ['a place off the map', { ...who, places: [{ ...houston, lat: 95 }] }],
    ['an unknown language', { ...who, language: 'xx' }],
    ['an unknown time zone', { ...who, zone: 'Mars/Base' }],
  ])('refuses %s', (_, raw) => expect(parseSubscriber(raw)).toBeNull());
});

describe('alerts', () => {
  const nws = (event: string, more: object = {}, vtec?: string) => ({
    properties: {
      id: `urn:${event}`, event, severity: 'Severe', urgency: 'Expected', messageType: 'Alert',
      ends: '2026-12-29T01:45:00Z', parameters: vtec ? { VTEC: [vtec] } : {}, ...more,
    },
  });
  const tornado = nws('Tornado Warning', { severity: 'Extreme', urgency: 'Immediate' }, '/O.NEW.KHGX.TO.W.0045.261228T1800Z-261229T0145Z/');
  const read = (...features: object[]) => parseAlerts({ features }, NOON);
  const due = (told: Told, atMs: number, ...features: object[]) =>
    dueAlerts([houston, katy].map((place) => ({ place, alerts: parseAlerts({ features }, atMs) })), who, told, text, () => ZONE, atMs);

  it('keeps warnings and watches, and leaves out the rest', () => {
    const kept = read(
      tornado, nws('Winter Storm Watch'), nws('Wind Advisory', { severity: 'Moderate' }), nws('Evacuation Immediate', { severity: 'Extreme' }),
      nws('Flood Warning', { messageType: 'Cancel' }), nws('Flood Warning', { ends: '2026-12-28T17:00:00Z' }),
      nws('Flood Warning', {}, '/O.CAN.KHGX.FL.W.0045.000000T0000Z-261229T0145Z/'),
    );
    expect(kept.map((a) => a.event)).toEqual(['Tornado Warning', 'Winter Storm Watch', 'Evacuation Immediate']);
    expect(() => parseAlerts({}, NOON)).toThrow();
  });

  it('sends one message for all places, the most serious first', () => {
    const list = due(nothing(), NOON, nws('Flood Watch'), tornado);
    expect(list.map((d) => d.message.title)).toEqual(['Tornado Warning', 'Flood Watch']);
    expect(list[0].message.body.replace(/\s/g, ' ')).toBe('Houston, Katy · Until 7:45 PM');
  });

  it('stays quiet about updates to an alert it has sent', () => {
    const told = nothing();
    due(told, NOON, tornado).forEach((d) => d.done(told));
    const update = nws('Tornado Warning', { id: 'urn:2' }, '/O.CON.KHGX.TO.W.0045.000000T0000Z-261229T0145Z/');
    expect(due(told, NOON, update)).toEqual([]);
    expect(due(told, NOON, nws('Tornado Warning', {}, '/O.NEW.KHGX.TO.W.0046.261228T1800Z-261229T0145Z/'))).toHaveLength(1);
    const plain = nothing();
    due(plain, NOON, nws('Evacuation Immediate', { severity: 'Extreme' })).forEach((d) => d.done(plain));
    const next = { id: 'urn:3', severity: 'Extreme', references: [{ identifier: 'urn:Evacuation Immediate' }] };
    expect(due(plain, NOON, nws('Evacuation Immediate', next))).toEqual([]);
    forgetOld(told, NOON + 20 * 24 * HOUR);
    expect(told.alerts).toEqual({});
  });

  it('holds what can wait until the morning', () => {
    const later = { ends: '2026-12-30T12:00:00Z' };
    const watch = nws('Winter Storm Watch', later);
    const warning = nws('Tornado Warning', { severity: 'Extreme', urgency: 'Immediate', ...later });
    expect(due(nothing(), NIGHT, watch, warning).map((d) => d.message.title)).toEqual(['Tornado Warning']);
    expect(due(nothing(), NIGHT + 6 * HOUR, watch)).toHaveLength(1);
  });
});

describe('rain and snow', () => {
  /** Rates from an hour that has just begun. */
  const run = (rates: number[], wx = 32) =>
    rates.map((precip, i) => ({ t: NOON - 0.25 * HOUR + i * HOUR, precip, wx }) as PointForecastHourly);
  const rain = (rates: number[], told = nothing(), nowMs = NOON, wx = 32) =>
    dueRain(houston, run(rates, wx), who, told, text, ZONE, nowMs);
  const title = (rates: number[], wx?: number) => rain(rates, undefined, undefined, wx)?.message.title.replace(/\s/g, ' ');

  it('announces it up to two hours ahead', () => {
    expect(title([0, 0, 1, 1, 0, 0, 0])).toBe('Rain from about 1:45 PM until about 3:45 PM');
    expect(title([0, 1, 1, 1], 42)).toBe('Snow from about 12:45 PM');
    expect(title([0, 0, 0, 1, 1])).toBeUndefined();
  });

  it('leaves out drizzle, rain that is already falling, and nights', () => {
    expect(title([0, 0.1, 0.2, 0, 0])).toBeUndefined();
    expect(title([1, 1, 0, 0])).toBeUndefined();
    const atNight = run([0, 1, 1, 0]).map((p) => ({ ...p, t: p.t + NIGHT - NOON }));
    expect(dueRain(houston, atNight, who, nothing(), text, ZONE, NIGHT)).toBeNull();
  });

  it('announces the same rain once, even when the next run moves it', () => {
    const told = nothing();
    rain([0, 1, 1, 0, 0, 0])!.done(told);
    expect(rain([0, 0, 1, 1, 0, 0], told)).toBeNull();
    const later = run([0, 1, 1, 0, 0]).map((p) => ({ ...p, t: p.t + 8 * HOUR }));
    expect(dueRain(houston, later, who, told, text, ZONE, NOON + 8 * HOUR)).not.toBeNull();
  });
});

describe('a tapped notification', () => {
  it('opens at its place', () => {
    const place = { label: 'Houston', lat: 29.76, lon: -95.37 };
    expect(placeFromHash(`#place=${encodeURIComponent(JSON.stringify(houston))}`)).toEqual(place);
    expect(placeFromMessage({ openPlace: { ...houston, located: true } })).toEqual({ ...place, located: true });
    for (const bad of ['', '#place=', '#place=%7B', '#place=null', '#other']) expect(placeFromHash(bad)).toBeNull();
    expect(placeFromMessage(null)).toBeNull();
  });
});

describe('morning summary', () => {
  const at = (iso: string) => Date.parse(iso);

  it('is due once a day from the chosen hour on, by the device\'s clock', () => {
    const seven = at('2026-12-28T13:00Z');
    expect(summaryDue(who, nothing(), seven)).toBe(true);
    expect(summaryDue(who, nothing(), seven - 60e3)).toBe(false);
    expect(summaryDue(who, nothing(), seven + 3 * HOUR)).toBe(false);
    expect(summaryDue(who, { ...nothing(), summary: '2026-12-28' }, seven)).toBe(false);
    expect(summaryDue({ ...who, summary: undefined }, nothing(), seven)).toBe(false);
  });

  it('comes at the same hour when the clocks change', () => {
    expect(nextSummary(7, ZONE, at('2026-12-28T13:00Z'))).toBe(at('2026-12-29T13:00Z'));
    expect(nextSummary(7, ZONE, at('2027-03-13T14:00Z'))).toBe(at('2027-03-14T12:00Z'));
    expect(nextSummary(7, 'Asia/Kolkata', at('2026-12-28T00:00Z'))).toBe(at('2026-12-28T01:30Z'));
  });

  it('says what matters about the day', () => {
    const now = at('2026-12-28T13:00Z');
    const hourly = Array.from({ length: 30 }, (_, i) => ({
      t: now + i * HOUR, temp: i < 8 ? 10 + i : 17 - i / 2, precip: i >= 5 && i < 8 ? 2 : 0, wx: i >= 5 && i < 8 ? 32 : 0,
    })) as PointForecastHourly[];
    const outlook = {
      chances: [{ from: now - HOUR, to: now + 5 * HOUR, pct: 63, source: 'NBM' }],
      uvBase: [{ from: now - HOUR, to: now + 11 * HOUR, value: 13 }],
      unusual: [0, 6, 12].map((h) => ({ t: now + h * HOUR, value: 5 })),
    };
    const { message, done } = dueSummary(houston, hourly, outlook, who, text, ZONE, now)!;
    expect(message.title).toBe('Houston: high 63°, low 41°');
    expect(message.body).toBe(
      'Rain from about 12:00 PM until about 3:00 PM · Rain or snow 65% · UV 4 (moderate) · 9° warmer than usual today',
    );
    const told = nothing();
    done(told);
    expect(told.summary).toBe('2026-12-28');
    // Still useful when only the forecast can be read
    expect(dueSummary(houston, hourly, null, who, text, ZONE, now)!.message.body).toBe('Rain from about 12:00 PM until about 3:00 PM');
    expect(dueSummary(houston, [], null, who, text, ZONE, now)).toBeNull();
  });

  it('triggers a snowAbove powder alert when 24h snowfall reaches the threshold and ignores warm rain', () => {
    const now = Date.UTC(2027, 0, 2, 16, 0, 0);
    const sub: Subscriber = { ...who, rules: [{ id: 'pow', kind: 'snowAbove', value: 15 }] };
    const snowy = Array.from({ length: 12 }, (_, i) => ({
      t: now + i * HOUR,
      temp: -5,
      feels: -10,
      dew: -7,
      precip: 1.5,
      windSpeed: 5,
      windDir: 270,
      gust: 8,
      pressure: 1005,
      cloud: 95,
      solar: 50,
      wx: 42,
      radar: NaN,
    })) as PointForecastHourly[];
    const hit = dueRules(houston, snowy, sub, nothing(), text, ZONE, now);
    expect(hit).toHaveLength(1);
    expect(hit[0].message.title).toContain('15 cm');

    const rainy = snowy.map((p) => ({ ...p, temp: 12, wx: 32 }));
    expect(dueRules(houston, rainy, sub, nothing(), text, ZONE, now)).toEqual([]);
  });
});
