import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { currentLanguage, locale, t, type Language } from '../i18n';
import type { SavedLocation } from '../weather/favorites';
import type { Place } from '../weather/home';
import {
  MAX_PLACES, MAX_RULES, isValidRule, loadNotify, saveNotify, type CustomRule, type NotifyPlace, type NotifySettings,
} from '../weather/push';
import { listPlaces } from '../weather/savedList';
import type { UserSettings } from '../weather/units';

const API = '/api/push';
/** Changes made quickly after each other are sent together. */
const SETTLE_MS = 1500;
/** Sent again now and then, in case the server lost it. */
const RESEND_MS = 7 * 86400e3;
const SENT_KEY = 'twp.notify.sent.v1';

/** `install`: only once the app is on the home screen, as on iPhones. */
export type NotifySupport = 'yes' | 'install' | 'no';

function support(): NotifySupport {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return 'yes';
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);
  return apple && !window.matchMedia('(display-mode: standalone)').matches ? 'install' : 'no';
}

const toBytes = (key: string) =>
  Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const registration = async () => (await navigator.serviceWorker.getRegistration()) ?? null;

async function call(method: string, body?: object): Promise<Response> {
  const res = await fetch(API, {
    method,
    ...(body && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw Object.assign(new Error(`Notifications: ${res.status}`), { status: res.status });
  return res;
}

/** This device's address at its push service, made if there is none for the server's key. */
async function subscribe(): Promise<PushSubscription> {
  const reg = await registration();
  if (!reg) throw new Error('No service worker');
  const { key } = (await (await call('GET')).json()) as { key: string };
  const wanted = toBytes(key);
  const old = await reg.pushManager.getSubscription();
  if (old) {
    const had = old.options.applicationServerKey && new Uint8Array(old.options.applicationServerKey);
    if (had && had.length === wanted.length && had.every((b, i) => b === wanted[i])) return old;
    await old.unsubscribe();
  }
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
}

async function unsubscribe(): Promise<void> {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  // The server first: without the subscription nothing could tell it which device this was
  await call('DELETE', { endpoint: sub.endpoint });
  await sub.unsubscribe();
}

export interface NotifyChoice {
  id: string;
  name: string;
  located: boolean;
  on: boolean;
}

export interface Notify {
  support: NotifySupport;
  settings: NotifySettings;
  /** Waiting for the user's permission or for the server. */
  busy: boolean;
  problem: string;
  places: NotifyChoice[];
  toggle: () => void;
  change: (patch: Partial<Pick<NotifySettings, 'alerts' | 'rain' | 'summary' | 'summaryHour'>>) => void;
  togglePlace: (id: string) => void;
  addRule: (rule: Omit<CustomRule, 'id'>) => void;
  removeRule: (id: string) => void;
}

/** Notifications for the saved places. While they are on, the server is kept up to date with the places and wording. */
export function useNotify(
  favorites: SavedLocation[],
  here: Place | null,
  units: Pick<UserSettings, 'hour24' | 'temp' | 'wind' | 'precip'>,
  language: Language,
): Notify {
  const [settings, setSettings] = useState<NotifySettings>(() => {
    const saved = loadNotify();
    // Turned off in the device's settings since
    return saved.on && (support() !== 'yes' || Notification.permission !== 'granted') ? { ...saved, on: false } : saved;
  });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const can = useMemo(support, []);
  useEffect(() => saveNotify(settings), [settings]);

  const { chosen, choices } = useMemo(() => {
    const all = listPlaces(favorites, here, t('myLocation'));
    const on = all.filter((p) => !settings.muted.includes(p.id)).slice(0, MAX_PLACES);
    return {
      chosen: on.map(
        ({ label, lat, lon, located }): NotifyPlace => ({
          name: label.slice(0, 100),
          // About 100 m, enough for the outline of a warning
          lat: Number(lat.toFixed(3)),
          lon: Number(lon.toFixed(3)),
          ...(located && { located }),
        }),
      ),
      choices: all.map(({ id, label, located }) => ({ id, name: label, located, on: on.some((p) => p.id === id) })),
    };
  }, [favorites, here, settings.muted, language]);

  const wish = JSON.stringify({
    places: chosen,
    alerts: settings.alerts,
    rain: settings.rain,
    summary: settings.summary ? settings.summaryHour : null,
    rules: settings.rules,
    temp: units.temp,
    wind: units.wind,
    precip: units.precip,
    language: currentLanguage(),
    locale: locale() ?? 'en',
    hour24: units.hour24,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });

  /** One request at a time, so an older one can't arrive last. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inLine = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(job, job);
    queue.current = next.catch(() => {});
    return next;
  }, []);

  const send = useCallback(async (what: string) => {
    let sub = await subscribe();
    const post = () => {
      const { endpoint, keys } = sub.toJSON();
      return call('POST', { target: { endpoint, p256dh: keys?.p256dh, auth: keys?.auth }, ...JSON.parse(what) });
    };
    try {
      await post();
    } catch (e) {
      if ((e as { status?: number }).status !== 410) throw e;
      // The push service has dropped this address: get a new one
      await sub.unsubscribe();
      sub = await subscribe();
      await post();
    }
    window.localStorage.setItem(SENT_KEY, JSON.stringify({ what, atMs: Date.now() }));
  }, []);

  const none = chosen.length === 0;
  const { on } = settings;
  useEffect(() => {
    if (!on || busy) return;
    let sent: { what?: string; atMs?: number } | null = null;
    try {
      sent = JSON.parse(window.localStorage.getItem(SENT_KEY) ?? 'null');
    } catch {
      // unreadable: send again
    }
    if (sent?.what === wish && Date.now() - (sent.atMs ?? 0) < RESEND_MS) return;
    const id = window.setTimeout(() => {
      // No places left: nothing to keep on the server
      inLine(none ? unsubscribe : () => send(wish))
        .then(() => {
          setProblem('');
          if (none) {
            window.localStorage.removeItem(SENT_KEY);
            setSettings((prev) => ({ ...prev, on: false }));
          }
        })
        .catch(() => setProblem(t('notifyFailed')));
    }, SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [on, busy, wish, none, send, inLine]);

  const toggle = async () => {
    if (busy || can !== 'yes') return;
    setProblem('');
    if (!on && none) {
      setProblem(t('notifyNoPlaces'));
      return;
    }
    setBusy(true);
    try {
      if (on) {
        await inLine(unsubscribe);
        window.localStorage.removeItem(SENT_KEY);
      } else {
        // Has to come first: phones only ask in direct response to a tap
        if ((await Notification.requestPermission()) !== 'granted') {
          setProblem(t('notifyBlocked'));
          return;
        }
        await inLine(() => send(wish));
      }
      setSettings((prev) => ({ ...prev, on: !on }));
    } catch {
      setProblem(t('notifyFailed'));
    } finally {
      setBusy(false);
    }
  };

  return {
    support: can,
    settings,
    busy,
    problem,
    places: choices,
    toggle: () => void toggle(),
    change: (patch) => setSettings((prev) => ({ ...prev, ...patch })),
    togglePlace: (id) =>
      setSettings((prev) => ({
        ...prev,
        muted: prev.muted.includes(id) ? prev.muted.filter((m) => m !== id) : [...prev.muted, id],
      })),
    addRule: (rule) =>
      setSettings((prev) => {
        if (prev.rules.length >= MAX_RULES) return prev;
        const next: CustomRule = { id: `r${Date.now().toString(36)}`, ...rule };
        return isValidRule(next) ? { ...prev, rules: [...prev.rules, next] } : prev;
      }),
    removeRule: (id) =>
      setSettings((prev) => ({
        ...prev,
        rules: prev.rules.filter((r) => r.id !== id),
      })),
  };
}

