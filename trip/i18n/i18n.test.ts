import { describe, expect, it } from 'vitest';
import { messages as de } from './de';
import { messages as en } from './en';
import { messages as es } from './es';
import { messages as fr } from './fr';
import { messages as itMsg } from './it';
import { messages as ja } from './ja';
import { messages as ko } from './ko';
import { messages as pt } from './pt';
import { messages as zh } from './zh';

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe('trip i18n bundles', () => {
  const expectedKeys = Object.keys(en).sort();
  const bundles = { de, es, fr, it: itMsg, pt, zh, ja, ko };

  for (const [lang, bundle] of Object.entries(bundles)) {
    it(`has identical keys, non-empty values, and matching placeholders for ${lang}`, () => {
      expect(Object.keys(bundle).sort()).toEqual(expectedKeys);
      for (const k of expectedKeys) {
        const key = k as keyof typeof en;
        const val = bundle[key];
        expect(val.trim().length, `${lang}.${key} should be non-empty`).toBeGreaterThan(0);
        expect(placeholders(val), `${lang}.${key} placeholders`).toEqual(placeholders(en[key]));
      }
    });
  }
});
