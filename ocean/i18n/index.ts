import { useSyncExternalStore } from 'react';
import {
  LANGUAGES,
  resolveLanguage,
  setAppTitle,
  setLanguage as setSharedLanguage,
  type Language,
  type LanguageSetting,
} from '../../src/i18n';
import { messages as english, type OceanMessageKey, type OceanMessages } from './en';

export { LANGUAGES, resolveLanguage, type Language, type LanguageSetting };
export type { OceanMessageKey, OceanMessages };

const LOADERS: Record<Exclude<Language, 'en'>, () => Promise<{ messages: OceanMessages }>> = {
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
let messages: OceanMessages = english;
let latestRequest = 0;
const listeners = new Set<() => void>();

export async function setOceanLanguage(setting: LanguageSetting): Promise<void> {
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
  const title = oct('title');
  setAppTitle(title);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next === 'zh' ? 'zh-Hans' : next;
    document.title = title;
  }
  listeners.forEach((l) => l());
}

export function currentOceanLanguage(): Language {
  return language;
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

export function useOceanLanguage(): Language {
  return useSyncExternalStore(subscribe, currentOceanLanguage);
}

export function oct(key: OceanMessageKey, values?: Record<string, string | number>): string {
  const text = messages[key];
  return values ? text.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole)) : text;
}
