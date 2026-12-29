import { MODELS } from './types';

export interface UrlViewState {
  place?: { lat: number; lon: number; label?: string };
  layer?: string;
  /** null means Auto; undefined means not specified in the URL. */
  model?: string | null;
  timeMs?: number;
  radar?: boolean;
  liveKind?: 'radar' | 'satellite';
}

const VALID_MODELS = new Set(MODELS.map((m) => m.id));
const LAYER_RE = /^[a-z0-9]{1,24}$/;
const MIN_TIME_S = 1577836800; // 2020-01-01
const MAX_TIME_S = 4102444800; // 2100-01-01

/** Parse deep-link parameters from a URL query string; null when none are present. */
export function parseUrlState(search: string): UrlViewState | null {
  if (!search || search === '?') return null;
  const params = new URLSearchParams(search);
  const out: UrlViewState = {};
  let any = false;

  const latStr = params.get('lat');
  const lonStr = params.get('lon');
  if (latStr !== null && lonStr !== null) {
    const lat = Number(latStr);
    const lon = Number(lonStr);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      const name = params.get('name')?.trim().slice(0, 100);
      out.place = { lat, lon, ...(name && { label: name }) };
      any = true;
    }
  }

  const layer = params.get('layer')?.trim().toLowerCase();
  if (layer && LAYER_RE.test(layer)) {
    out.layer = layer;
    any = true;
  }

  const model = params.get('model')?.trim().toLowerCase();
  if (model === 'auto') {
    out.model = null;
    any = true;
  } else if (model && VALID_MODELS.has(model)) {
    out.model = model;
    any = true;
  }

  const tStr = params.get('t');
  if (tStr !== null) {
    const sec = Number(tStr);
    if (Number.isFinite(sec) && sec >= MIN_TIME_S && sec <= MAX_TIME_S) {
      out.timeMs = Math.round(sec) * 1000;
      any = true;
    }
  }

  const radar = params.get('radar');
  if (radar === '1' || radar === 'true') {
    out.radar = true;
    any = true;
  } else if (radar === '0' || radar === 'false') {
    out.radar = false;
    any = true;
  }

  const live = params.get('live');
  if (live === 'radar' || live === 'satellite') {
    out.liveKind = live;
    any = true;
  }

  return any ? out : null;
}

/** Build a clean shareable URL for the current view state. */
export function buildShareUrl(baseUrl: string, state: UrlViewState): string {
  const url = new URL(baseUrl);
  url.search = '';
  url.hash = '';
  const p = url.searchParams;
  if (state.place) {
    p.set('lat', state.place.lat.toFixed(4));
    p.set('lon', state.place.lon.toFixed(4));
    if (state.place.label) p.set('name', state.place.label.slice(0, 100));
  }
  if (state.radar) {
    p.set('radar', '1');
    if (state.liveKind === 'satellite') p.set('live', 'satellite');
  } else {
    if (state.layer) p.set('layer', state.layer);
    if (state.model) p.set('model', state.model);
    if (state.timeMs !== undefined && Number.isFinite(state.timeMs)) {
      p.set('t', String(Math.round(state.timeMs / 1000)));
    }
  }
  return url.toString();
}
