import { useSyncExternalStore } from 'react';
import {
  isLanguageSetting,
  LANGUAGES,
  resolveLanguage,
  setLanguage as setSharedLanguage,
  type Language,
  type LanguageSetting,
} from '../../src/i18n';
import { messages as english, type HubMessageKey, type HubMessages } from './en';

export { isLanguageSetting, LANGUAGES, resolveLanguage, type Language, type LanguageSetting };
export type { HubMessageKey, HubMessages };

const LOADERS: Record<Exclude<Language, 'en'>, () => Promise<{ messages: HubMessages }>> = {
  de: () => import('./de'),
  es: () => import('./es'),
  fr: () => import('./fr'),
  it: () => import('./it'),
  pt: () => import('./pt'),
  zh: () => import('./zh'),
  ja: () => import('./ja'),
  ko: () => import('./ko'),
};

let language: Language = 'en';
let targetLanguage: Language = 'en';
let messages: HubMessages = english;
let latestRequest = 0;
const listeners = new Set<() => void>();

export async function setHubLanguage(setting: LanguageSetting): Promise<void> {
  const next = resolveLanguage(setting);
  targetLanguage = next;
  latestRequest += 1;
  const request = latestRequest;
  const [loaded] = await Promise.all([
    next === 'en' ? Promise.resolve({ messages: english }) : LOADERS[next](),
    setSharedLanguage(setting).catch(() => {}),
  ]);
  if (request !== latestRequest) return;
  messages = loaded.messages;
  language = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next === 'zh' ? 'zh-Hans' : next;
    document.title = ht('hub.title');
  }
  listeners.forEach((l) => l());
}

export async function syncHubLanguage(lang: Language): Promise<void> {
  if (lang === targetLanguage) return;
  targetLanguage = lang;
  latestRequest += 1;
  const request = latestRequest;
  const loaded = lang === 'en' ? { messages: english } : await LOADERS[lang]();
  if (request !== latestRequest) return;
  messages = loaded.messages;
  language = lang;
  listeners.forEach((l) => l());
}

export function currentHubLanguage(): Language {
  return language;
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function useHubLanguage(): Language {
  return useSyncExternalStore(subscribe, currentHubLanguage);
}

export function ht(key: HubMessageKey, values?: Record<string, string | number>): string {
  const text = messages[key];
  return values ? text.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole)) : text;
}
