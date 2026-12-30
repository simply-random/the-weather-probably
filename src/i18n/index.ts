import { useSyncExternalStore } from 'react';
import { messages as english, type CityNames, type MessageKey, type Messages } from './en';

export type { MessageKey } from './en';

/** Languages the app is translated into, named in their own language. */
export const LANGUAGES = [
  { id: 'en', name: 'English' },
  { id: 'de', name: 'Deutsch' },
  { id: 'es', name: 'Español' },
  { id: 'fr', name: 'Français' },
  { id: 'it', name: 'Italiano' },
  { id: 'pt', name: 'Português' },
  { id: 'zh', name: '简体中文' },
  { id: 'ja', name: '日本語' },
  { id: 'ko', name: '한국어' },
] as const;

export type Language = (typeof LANGUAGES)[number]['id'];
/** What the user picked; `auto` follows the device. */
export type LanguageSetting = Language | 'auto';

const LOADERS: Record<Exclude<Language, 'en'>, () => Promise<{ messages: Messages; cities: CityNames }>> = {
  de: () => import('./de'),
  es: () => import('./es'),
  fr: () => import('./fr'),
  it: () => import('./it'),
  pt: () => import('./pt'),
  zh: () => import('./zh'),
  ja: () => import('./ja'),
  ko: () => import('./ko'),
};

export function isLanguageSetting(v: unknown): v is LanguageSetting {
  return v === 'auto' || LANGUAGES.some((l) => l.id === v);
}

export function deviceLocales(): readonly string[] {
  return globalThis.navigator?.languages ?? [];
}

const baseOf = (locale: string) => locale.toLowerCase().split('-')[0];

/** The language to show for a setting: for `auto`, the first of the device's languages the app has. */
export function resolveLanguage(setting: LanguageSetting, locales: readonly string[] = deviceLocales()): Language {
  if (setting !== 'auto') return setting;
  for (const locale of locales) {
    const match = LANGUAGES.find((l) => l.id === baseOf(locale));
    if (match) return match.id;
  }
  return 'en';
}

let language: Language = 'en';
let localeTag: string | undefined;
let decimalPoint = '.';
let messages: Messages = english;
let cities: CityNames = {};
let latestRequest = 0;
let appTitle: string | null = null;
const listeners = new Set<() => void>();

/** Pin `document.title` for sister apps that share this i18n module without using Weather's title. */
export function setAppTitle(title: string | null): void {
  appTitle = title;
  if (typeof document !== 'undefined' && title !== null) {
    document.title = title;
  }
}

/** Switch language. Its text is downloaded first; if that fails the current one stays. */
export async function setLanguage(setting: LanguageSetting): Promise<void> {
  const next = resolveLanguage(setting);
  latestRequest += 1;
  const request = latestRequest;
  const loaded = next === 'en' ? { messages: english, cities: {} } : await LOADERS[next]();
  if (request !== latestRequest) return;
  // Keep the device's regional formats when they belong to this language
  localeTag = deviceLocales().find((l) => baseOf(l) === next) ?? next;
  decimalPoint = new Intl.NumberFormat(localeTag).format(0.5).replace(/[\p{N}\s]/gu, '') || '.';
  ({ messages, cities } = loaded);
  language = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next === 'zh' ? 'zh-Hans' : next;
    document.title = appTitle ?? t('title');
  }
  listeners.forEach((l) => l());
}

export function currentLanguage(): Language {
  return language;
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** Re-renders the calling component, and so everything below it, when the language changes. */
export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, currentLanguage);
}

/** Text in the current language, with `{name}` placeholders filled in. */
export function t(key: MessageKey, values?: Record<string, string | number>): string {
  const text = messages[key];
  return values ? text.replace(/\{(\w+)\}/g, (whole, name) => String(values[name] ?? whole)) : text;
}

/** For text chosen by an id from data; undefined when there is none. */
export function tOptional(key: string): string | undefined {
  return messages[key as MessageKey];
}

/** Name of one of the cities labelled on the map. */
export function cityName(name: string): string {
  return cities[name] ?? name;
}

/** Locale for dates and times. */
export function locale(): string | undefined {
  return localeTag;
}

/** Like toFixed(), with the decimal mark of the current language. */
export function fixed(v: number, digits: number): string {
  return v.toFixed(digits).replace('.', decimalPoint);
}

export function formatCoords(lat: number, lon: number): string {
  return `${fixed(lat, 2)}°, ${fixed(lon, 2)}°`;
}
