import { afterEach, describe, expect, it, vi } from 'vitest';
import { findCities, parseCities } from '../weather/citySearch';
import { DEFAULT_SETTINGS, formatBySettings, regionalDefaults } from '../weather/units';
import { LANGUAGES, resolveLanguage, setAppTitle, setLanguage, t } from './index';
import { messages as english, type Messages } from './en';

const others = LANGUAGES.map((l) => l.id).filter((id) => id !== 'en');
const files = import.meta.glob<{ messages: Messages }>('./??.ts', { eager: true });
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

afterEach(async () => {
  vi.unstubAllGlobals();
  setAppTitle(null);
  await setLanguage('en');
});

describe('translations', () => {
  it.each(others)('%s fills in the same values as English', (id) => {
    const { messages } = files[`./${id}.ts`];
    for (const key of Object.keys(english) as Array<keyof Messages>) {
      expect(messages[key].trim(), key).not.toBe('');
      expect(placeholders(messages[key]), key).toEqual(placeholders(english[key]));
    }
    expect(messages.compass.split(' ')).toHaveLength(8);
    expect(messages.highLow.split(' ')).toHaveLength(2);
  });

  it('follows the first device language the app has', () => {
    expect(resolveLanguage('auto', ['nl-NL', 'fr-CA', 'en-US'])).toBe('fr');
    expect(resolveLanguage('auto', ['zh-CN'])).toBe('zh');
    expect(resolveLanguage('auto', ['nl-NL'])).toBe('en');
    expect(resolveLanguage('ja', ['fr-FR'])).toBe('ja');
  });

  it('uses the decimal mark of the language', async () => {
    const rate = () => formatBySettings('precip', { ...DEFAULT_SETTINGS, precip: 'mm' }, 1.25);
    expect(rate()).toMatch(/^1\.\d mm\/h$/);
    await setLanguage('de');
    expect(rate()).toMatch(/^1,\d mm\/h$/);
    expect(t('precipFrom', { what: t('rain'), time: '15:00' })).toBe('Regen ab etwa 15:00');
  });

  it('ends on the last language picked, however they arrive', async () => {
    await Promise.all([setLanguage('ja'), setLanguage('en')]);
    expect(t('now')).toBe('Now');
  });

  it('preserves pinned app title across language switches', async () => {
    const fakeDoc = { documentElement: { lang: 'en' }, title: '' };
    vi.stubGlobal('document', fakeDoc);
    setAppTitle('The Air, Probably');
    expect(fakeDoc.title).toBe('The Air, Probably');
    await setLanguage('fr');
    expect(fakeDoc.title).toBe('The Air, Probably');
    expect(fakeDoc.documentElement.lang).toBe('fr');
  });
});

describe('first visit', () => {
  it('starts with the units and clock of the region', () => {
    expect(regionalDefaults('en-US')).toMatchObject({ temp: 'F', wind: 'mph', precip: 'in', hour24: false });
    expect(regionalDefaults('en-GB')).toMatchObject({ temp: 'C', wind: 'mph', precip: 'mm', hour24: true });
    expect(regionalDefaults('de')).toMatchObject({ temp: 'C', wind: 'kmh', precip: 'mm', hour24: true });
    expect(regionalDefaults('es-US').temp).toBe('F');
  });
});

describe('place names', () => {
  it('finds a city by its local and English names, with a local region', () => {
    const base = 'Lombardy, Italy;IT ITA\tSingapore;SG SGP\nMilan;Milano\t0\t45.46\t9.19\nSingapore\t1\t1.29\t103.85';
    const cities = parseCities(base, 'Lombardei\t\nMailand\nSingapur', 'de');
    const milan = { subtitle: 'Lombardei, Italien', lat: 45.46 };
    expect(findCities(cities, 'mailand')[0]).toMatchObject({ name: 'Mailand', ...milan });
    expect(findCities(cities, 'milan, italy')[0]).toMatchObject(milan);
    expect(findCities(cities, 'mailand italien')).toHaveLength(1);
    expect(findCities(cities, 'singapur')[0].subtitle).toBe('Singapur');
  });
});
