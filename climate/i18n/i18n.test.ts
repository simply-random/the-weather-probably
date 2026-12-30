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

describe('climate i18n bundles', () => {
  const expectedKeys = Object.keys(en).sort();
  const bundles = { de, es, fr, it: itMsg, pt, zh, ja, ko };

  for (const [lang, bundle] of Object.entries(bundles)) {
    it(`has identical keys and non-empty values for ${lang}`, () => {
      expect(Object.keys(bundle).sort()).toEqual(expectedKeys);
      for (const k of expectedKeys) {
        expect(bundle[k as keyof typeof en].trim().length).toBeGreaterThan(0);
      }
    });
  }
});
