import { DECADES, SCENARIOS, type ClimateDecade, type ClimateMapLayer, type ClimateScenario } from '../types';

export interface ClimateHashState {
  lat?: number;
  lon?: number;
  scenario?: ClimateScenario;
  decade?: ClimateDecade;
  layer?: ClimateMapLayer;
}

const VALID_LAYERS = new Set<ClimateMapLayer>([
  'temp_anom',
  'summer_anom',
  'winter_anom',
  'precip_pct',
  'hot_days',
  'frost_days',
  'dry_days',
]);

export function parseClimateHash(hash: string): ClimateHashState {
  const raw = hash.replace(/^#/, '').trim();
  if (!raw) return {};
  const parts = raw.split(',');
  const out: ClimateHashState = {};
  if (parts.length >= 2) {
    const lat = Number(parts[0]);
    const lon = Number(parts[1]);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180) {
      out.lat = lat;
      out.lon = lon;
    }
  }
  const sc = parts[2] as ClimateScenario | undefined;
  if (sc && (SCENARIOS as readonly string[]).includes(sc)) out.scenario = sc;
  const dec = Number(parts[3]) as ClimateDecade;
  if ((DECADES as readonly number[]).includes(dec)) out.decade = dec;
  const lay = parts[4] as ClimateMapLayer | undefined;
  if (lay && VALID_LAYERS.has(lay)) out.layer = lay;
  return out;
}

export function formatClimateHash(state: {
  lat?: number;
  lon?: number;
  scenario: ClimateScenario;
  decade: ClimateDecade;
  layer: ClimateMapLayer;
}): string {
  const latStr = state.lat !== undefined ? state.lat.toFixed(2) : '';
  const lonStr = state.lon !== undefined ? state.lon.toFixed(2) : '';
  if (!latStr || !lonStr) return `#,,${state.scenario},${state.decade},${state.layer}`;
  return `#${latStr},${lonStr},${state.scenario},${state.decade},${state.layer}`;
}
