import { DurableObject } from 'cloudflare:workers';
import tzLookup from '@photostructure/tz-lookup';
import type { Language } from '../src/i18n';
import * as de from '../src/i18n/de';
import * as en from '../src/i18n/en';
import * as es from '../src/i18n/es';
import * as fr from '../src/i18n/fr';
import * as it from '../src/i18n/it';
import * as ja from '../src/i18n/ja';
import * as ko from '../src/i18n/ko';
import * as pt from '../src/i18n/pt';
import * as zh from '../src/i18n/zh';
import type { NotifyPlace, PushMessage } from '../src/weather/push';
import {
  dueAlerts, dueRain, dueRules, dueSummary, fetchAlerts, fetchHourly, fetchPlaceOutlook, forgetOld, inNwsArea, isNight, nextSummary,
  parseAlerts, summaryDue, type Due, type Told,
} from './checks';
import { isPushEndpoint, parseSubscriber, type Subscriber } from './subscriber';
import { createSigningKeys, sendPush, type PushResult, type SigningKeys } from './webpush';

/**
 * Notifications for phones whose app is closed. Every device has an object of its own that keeps its places, wakes
 * itself up, looks for news about them and sends it. So no list of devices exists, and each check is small enough for
 * Cloudflare's free plan.
 */

interface Namespace<T> {
  idFromName(name: string): unknown;
  get(id: unknown): T;
}

interface Env {
  DEVICES: Namespace<Pick<Device, 'save' | 'remove'>>;
  KEYS: Namespace<Pick<SigningKey, 'read'>>;
}

const TEXTS: Record<Language, en.Messages> = {
  en: en.messages, de: de.messages, es: es.messages, fr: fr.messages, it: it.messages,
  pt: pt.messages, zh: zh.messages, ja: ja.messages, ko: ko.messages,
};

/** Push services want to know whom to contact. */
const CONTACT = 'https://the-weather-probably.pages.dev';
/** Warnings can be about the next minutes; forecasts change once an hour at most. */
const ALERTS_EVERY_MS = 5 * 60e3;
const RAIN_EVERY_MS = 30 * 60e3;
/** Tried again this soon when it couldn't be sent, and the rain check that it takes the place of is made up for. */
const AFTER_SUMMARY_MS = 10 * 60e3;
const MAX_PER_CHECK = 5;
const MAX_BODY = 10_000;

/** Signs the messages. Made on first use and kept here, so nobody has to handle it. */
export class SigningKey extends DurableObject<Env> {
  async read(): Promise<SigningKeys> {
    let keys = await this.ctx.storage.get<SigningKeys>('keys');
    if (!keys) {
      keys = await createSigningKeys();
      await this.ctx.storage.put('keys', keys);
    }
    return keys;
  }
}

let signingKeys: SigningKeys | null = null;

async function keysOf(env: Env): Promise<SigningKeys> {
  signingKeys ??= await env.KEYS.get(env.KEYS.idFromName('vapid')).read();
  return signingKeys;
}

const zoneOf = (p: NotifyPlace): string => {
  try {
    const zone = tzLookup(p.lat, p.lon);
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return 'UTC';
  }
};

export class Device extends DurableObject<Env> {
  /** Start, or change, what the device hears about. A new device gets a first message, which proves that it works. */
  async save(who: Subscriber): Promise<PushResult> {
    const known = await this.ctx.storage.get<Subscriber>('who');
    if (!known) {
      const text = TEXTS[who.language];
      const hello = { title: text.notifyOn, body: who.places.map((p) => p.name).join(', '), tag: 'hello', place: who.places[0] };
      const result = await this.send(who, hello, 3600, true);
      if (result !== 'sent') return result;
    }
    await this.ctx.storage.put('who', who);
    await this.ctx.storage.setAlarm(Date.now() + 10e3);
    return 'sent';
  }

  async remove(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm(): Promise<void> {
    const who = await this.ctx.storage.get<Subscriber>('who');
    if (!who) return;
    const us = who.alerts && who.places.some((p) => inNwsArea(p.lat, p.lon));
    const nowMs = Date.now();
    const told = (await this.ctx.storage.get<Told>('told')) ?? { alerts: {}, rain: {} };
    const summary = summaryDue(who, told, nowMs);
    const hasHourlyChecks = who.rain || (who.rules?.length ?? 0) > 0;
    const next = Math.min(
      us ? nowMs + ALERTS_EVERY_MS : hasHourlyChecks ? nowMs + RAIN_EVERY_MS : Infinity,
      typeof who.summary === 'number' ? nextSummary(who.summary, who.zone, nowMs) : Infinity,
      summary ? nowMs + AFTER_SUMMARY_MS : Infinity,
    );
    if (Number.isFinite(next)) await this.ctx.storage.setAlarm(next);
    try {
      await this.check(who, told, summary, nowMs);
    } catch (e) {
      // The next check is already set; repeating this one at once would only use up the daily allowance
      console.error(`Check failed: ${e}`);
    }
  }

  private async check(who: Subscriber, told: Told, summary: boolean, nowMs: number): Promise<void> {
    const text = TEXTS[who.language];
    const before = JSON.stringify(told);
    forgetOld(told, nowMs);
    const due: Due[] = [];

    if (who.alerts) {
      const found = await Promise.all(
        who.places
          .filter((p) => inNwsArea(p.lat, p.lon))
          .map(async (place) => {
            try {
              return [{ place, alerts: parseAlerts(await fetchAlerts(place), nowMs) }];
            } catch (e) {
              console.warn(`Alerts: ${e}`);
              return [];
            }
          }),
      );
      due.push(...dueAlerts(found.flat(), who, told, text, zoneOf, nowMs));
    }

    if (summary) {
      const [place] = who.places;
      const hourly = await fetchHourly(place, nowMs, nowMs + 23 * 3600e3);
      const day = hourly && dueSummary(place, hourly, await fetchPlaceOutlook(place), who, text, zoneOf(place), nowMs);
      if (day) due.push(day);
    }

    const lastRain = (await this.ctx.storage.get<number>('rainCheck')) ?? 0;
    const hasHourlyChecks = who.rain || (who.rules?.length ?? 0) > 0;
    // Not in the same check as the summary: together they could ask for more than Cloudflare allows
    if (hasHourlyChecks && !summary && !isNight(nowMs, who.zone) && nowMs - lastRain > RAIN_EVERY_MS - 60e3) {
      await this.ctx.storage.put('rainCheck', nowMs);
      // One after the other: they share the lists of runs, and only a few connections may be open
      for (const place of who.places) {
        const hourly = await fetchHourly(place, nowMs);
        if (!hourly) continue;
        const zone = zoneOf(place);
        if (who.rain) {
          const rain = dueRain(place, hourly, who, told, text, zone, nowMs);
          if (rain) due.push(rain);
        }
        if (who.rules?.length) {
          due.push(...dueRules(place, hourly, who, told, text, zone, nowMs));
        }
      }
    }

    // Anything beyond these, or that couldn't be sent, is still due at the next check
    for (const { message, ttlS, urgent, done } of due.slice(0, MAX_PER_CHECK)) {
      const result = await this.send(who, message, ttlS, urgent);
      if (result === 'gone') return this.remove();
      if (result === 'sent') done(told);
    }
    if (JSON.stringify(told) !== before) await this.ctx.storage.put('told', told);
  }

  private async send(who: Subscriber, message: PushMessage, ttlS: number, urgent: boolean): Promise<PushResult> {
    return sendPush(who.target, JSON.stringify(message), { ttlS, urgent }, await keysOf(this.env), CONTACT);
  }
}

const answer = (status: number, body: object = {}) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

async function readBody(req: Request): Promise<unknown> {
  const body = await req.text();
  if (body.length > MAX_BODY) return null;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

/** The object of the device that an endpoint belongs to. Only the device and its push service know the endpoint. */
async function deviceOf(env: Env, endpoint: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)));
  return env.DEVICES.get(env.DEVICES.idFromName(Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')));
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === 'GET') return answer(200, { key: (await keysOf(env)).publicKey });
    if (req.method === 'POST') {
      const who = parseSubscriber(await readBody(req));
      if (!who) return answer(400);
      const result = await (await deviceOf(env, who.target.endpoint)).save(who);
      return answer(result === 'sent' ? 200 : result === 'gone' ? 410 : 502);
    }
    if (req.method === 'DELETE') {
      const endpoint = ((await readBody(req)) as { endpoint?: unknown } | null)?.endpoint;
      if (!isPushEndpoint(endpoint)) return answer(400);
      await (await deviceOf(env, endpoint)).remove();
      return answer(200);
    }
    return answer(405);
  },
};
