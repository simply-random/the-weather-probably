import { PERIODS, type SeasonVar } from '../types';
import type { SignalOverlay } from './signals';

export interface SeasonUrlState {
  lat?: number;
  lon?: number;
  periodIndex?: number;
  variable?: SeasonVar;
  overlay?: SignalOverlay;
}

const VALID_OVERLAYS = new Set<SignalOverlay>(['none', 'past30', 'sst', 'soil', 'usdm', 'cpc']);

export function parseSeasonHash(hash: string): SeasonUrlState {
  const clean = hash.replace(/^#/, '');
  if (!clean) return {};
  const params = new URLSearchParams(clean);
  const out: SeasonUrlState = {};

  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  if (params.has('lat') && params.has('lon') && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    out.lat = lat;
    out.lon = lon;
  }

  const p = params.get('p');
  if (p) {
    const idx = PERIODS.findIndex((item) => item.id === p);
    if (idx >= 0) out.periodIndex = idx;
  }

  const v = params.get('v');
  if (v === 'temp' || v === 'precip') out.variable = v;

  const o = params.get('o') as SignalOverlay | null;
  if (o && VALID_OVERLAYS.has(o)) out.overlay = o;

  return out;
}

export function formatSeasonHash(state: {
  lat?: number;
  lon?: number;
  periodId: string;
  variable: SeasonVar;
  overlay: SignalOverlay;
}): string {
  const params = new URLSearchParams();
  if (state.lat !== undefined && state.lon !== undefined) {
    params.set('lat', state.lat.toFixed(2));
    params.set('lon', state.lon.toFixed(2));
  }
  params.set('p', state.periodId);
  params.set('v', state.variable);
  if (state.overlay !== 'none') params.set('o', state.overlay);
  return `#${params.toString()}`;
}
