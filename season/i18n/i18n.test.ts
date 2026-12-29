import { afterEach, describe, expect, it } from 'vitest';
import { LANGUAGES, setSeasonLanguage, st } from './index';
import { messages as english, type SeasonMessages } from './en';

const others = LANGUAGES.map((l) => l.id).filter((id) => id !== 'en');
const files = import.meta.glob<{ messages: SeasonMessages }>('./??.ts', { eager: true });
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

afterEach(async () => {
  await setSeasonLanguage('en');
});

describe('season translations', () => {
  it.each(others)('%s fills in the same values as English', (id) => {
    const { messages } = files[`./${id}.ts`];
    for (const key of Object.keys(english) as Array<keyof SeasonMessages>) {
      expect(messages[key].trim(), key).not.toBe('');
      expect(placeholders(messages[key]), key).toEqual(placeholders(english[key]));
    }
  });

  it('switches language and formats placeholders', async () => {
    await setSeasonLanguage('de');
    expect(st('periodWeeks', { range: '3–4' })).toBe('Wochen 3–4');
  });
});
