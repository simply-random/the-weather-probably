import { useSyncExternalStore } from 'react';
import {
  LANGUAGES,
  resolveLanguage,
  setLanguage as setSharedLanguage,
  type Language,
  type LanguageSetting,
} from '../../src/i18n';
import { messages as english, type ClimateMessageKey, type ClimateMessages } from './en';

export { LANGUAGES, resolveLanguage, type Language, type LanguageSetting };
export type { ClimateMessageKey, ClimateMessages };

const LOADERS: Record<Exclude<Language, 'en'>, () => Promise<{ messages: ClimateMessages }>> = {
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
let messages: ClimateMessages = english;
let latestRequest = 0;
const listeners = new Set<() => void>();

export async function setClimateLanguage(setting: LanguageSetting): Promise<void> {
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
    document.title = ct('title');
  }
  listeners.forEach((l) => l());
}

export function currentClimateLanguage(): Language {
  return language;
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function useClimateLanguage(): Language {
  return useSyncExternalStore(subscribe, currentClimateLanguage);
}

export function ct(key: ClimateMessageKey, values?: Record<string, string | number>): string {
  const text = messages[key];
  return values ? text.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole)) : text;
}
