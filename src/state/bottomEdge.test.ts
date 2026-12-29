import { expect, test } from 'vitest';
import { hasBottomStrip } from './bottomEdge';

const phone = { homeScreen: true, screenWidth: 402, screenHeight: 874, pageWidth: 402, pageHeight: 874, insetTop: 62 };

test('finds the strip iOS leaves below a home-screen app', () => {
  expect(hasBottomStrip({ ...phone, pageHeight: 812 })).toBe(true);
  expect(hasBottomStrip({ ...phone, pageWidth: 874, pageHeight: 340 })).toBe(true);
});

test('keeps the room for the swipe bar where the page reaches the bottom', () => {
  expect(hasBottomStrip(phone)).toBe(false);
  // Below the status bar instead of behind it: the missing height is at the top
  expect(hasBottomStrip({ ...phone, pageHeight: 812, insetTop: 0 })).toBe(false);
  expect(hasBottomStrip({ ...phone, pageHeight: 700, homeScreen: false })).toBe(false);
});
