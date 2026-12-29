import { useSyncExternalStore } from 'react';
import {
  LANGUAGES,
  resolveLanguage,
  setLanguage as setSharedLanguage,
  type Language,
  type LanguageSetting,
} from '../../src/i18n';
import { messages as english, type SeasonMessageKey, type SeasonMessages } from './en';

export { LANGUAGES, resolveLanguage, type Language, type LanguageSetting };
export type { SeasonMessageKey, SeasonMessages };

const LOADERS: Record<Exclude<Language, 'en'>, () => Promise<{ messages: SeasonMessages }>> = {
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
let messages: SeasonMessages = english;
let latestRequest = 0;
const listeners = new Set<() => void>();

/** Switch language for both the Season UI and shared weather-app modules (city search, TopBar). */
export async function setSeasonLanguage(setting: LanguageSetting): Promise<void> {
  const next = resolveLanguage(setting);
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
    document.title = st('title');
  }
  listeners.forEach((l) => l());
}

export function currentSeasonLanguage(): Language {
  return language;
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function useSeasonLanguage(): Language {
  return useSyncExternalStore(subscribe, currentSeasonLanguage);
}

export function st(key: SeasonMessageKey, values?: Record<string, string | number>): string {
  const text = messages[key];
  return values ? text.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole)) : text;
}
