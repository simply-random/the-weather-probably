import { st } from './i18n';

export type SeasonVar = 'temp' | 'precip';

export interface PeriodDef {
  id: string;
  group: 'subseasonal' | 'monthly' | 'seasonal';
  label: () => string;
  shortLabel: string;
}

export const PERIODS: readonly PeriodDef[] = [
  { id: 'w2', group: 'subseasonal', label: () => st('periodWeek', { n: 2 }), shortLabel: 'W2' },
  { id: 'w3', group: 'subseasonal', label: () => st('periodWeek', { n: 3 }), shortLabel: 'W3' },
  { id: 'w4', group: 'subseasonal', label: () => st('periodWeek', { n: 4 }), shortLabel: 'W4' },
  { id: 'w34', group: 'subseasonal', label: () => st('periodWeeks', { range: '3–4' }), shortLabel: 'W3–4' },
  { id: 'w5', group: 'subseasonal', label: () => st('periodWeek', { n: 5 }), shortLabel: 'W5' },
  { id: 'm1', group: 'monthly', label: () => st('periodMonth', { n: 1 }), shortLabel: 'M1' },
  { id: 'm2', group: 'monthly', label: () => st('periodMonth', { n: 2 }), shortLabel: 'M2' },
  { id: 'm3', group: 'monthly', label: () => st('periodMonth', { n: 3 }), shortLabel: 'M3' },
  { id: 's1', group: 'seasonal', label: () => st('periodSeason', { n: 1 }), shortLabel: 'S1' },
  { id: 's2', group: 'seasonal', label: () => st('periodSeason', { n: 2 }), shortLabel: 'S2' },
  { id: 's3', group: 'seasonal', label: () => st('periodSeason', { n: 3 }), shortLabel: 'S3' },
  { id: 's4', group: 'seasonal', label: () => st('periodSeason', { n: 4 }), shortLabel: 'S4' },
  { id: 's5', group: 'seasonal', label: () => st('periodSeason', { n: 5 }), shortLabel: 'S5' },
  { id: 's6', group: 'seasonal', label: () => st('periodSeason', { n: 6 }), shortLabel: 'S6' },
  { id: 's7', group: 'seasonal', label: () => st('periodSeason', { n: 7 }), shortLabel: 'S7' },
];

export const WEATHER_APP_URL = 'https://the-weather-probably.pages.dev';
