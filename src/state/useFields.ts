import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import type { WeatherMap } from '../map/WeatherMap';
import { fetchField, isFieldCached } from '../weather/client';
import { buildIsobars } from '../weather/isobars';
import type { DecodedField, WeatherGrid, WeatherManifest } from '../weather/types';
import { useFileRetry } from './useFileRetry';

/** Full detail is only worth its size once the cells of the half-resolution grid get this wide on screen. */
const MAX_HALF_CELL_PX = 8;
const EARTH_CIRCUMFERENCE_M = 40075016;
const STEP_MS = 750;
/** Playback waits this long for a slow frame before skipping it. */
const MAX_FRAME_WAIT_MS = 5000;

export function halfIsEnough(half: WeatherGrid, zoom: number): boolean {
  // Cells of the projected grids look wider on the map the further north they are
  const metres = half.type === 'lcc' ? half.dx : (half.step / 360) * EARTH_CIRCUMFERENCE_M;
  const cell = half.type === 'll' ? half.step / 360 : metres / (EARTH_CIRCUMFERENCE_M * Math.cos((half.lat0 * Math.PI) / 180));
  return cell * 512 * 2 ** zoom <= MAX_HALF_CELL_PX;
}

interface FieldsInput {
  map: WeatherMap | null;
  manifest: WeatherManifest | null;
  layer: string;
  hours: number[];
  hourIdx: number;
  zoom: number;
  playing: boolean;
  /** False while live radar covers the forecast; nothing is downloaded then. */
  visible: boolean;
  showWind: boolean;
  showIsobars: boolean;
  refreshRun: () => Promise<boolean>;
}

/** Loads the selected hour onto the map. Returns the drawn field, or null while it belongs to another selection. */
export function useFields(input: FieldsInput): { field: DecodedField | null; error: string | null } {
  const { map, manifest, layer, hours, hourIdx, zoom, playing, visible, showWind, showIsobars, refreshRun } = input;
  const [shown, setShown] = useState<{ model: string; layer: string; field: DecodedField } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isobarSource = useRef<DecodedField | null>(null);
  const missed = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const retry = useFileRetry();
  const model = manifest?.model;
  const hour = hours[hourIdx];
  const half = Boolean(manifest?.half) && (playing || halfIsEnough(manifest!.half!.grid, zoom));

  // Never leave the previous layer or model drawn under the new one's label while it loads
  useEffect(() => {
    map?.setField(layer, null);
    setError(null);
  }, [map, layer, model]);

  // Only when something is missing from the map: starting over would cut off downloads that are going well
  useEffect(() => {
    if (missed.current) setAttempt(retry);
  }, [retry]);

  useEffect(() => {
    if (!map) return;
    missed.current = false;
    if (!manifest || !visible || hour === undefined || !manifest.layers[layer]) {
      map.setWind(null);
      map.setIsobars(null);
      isobarSource.current = null;
      return;
    }
    const ac = new AbortController();
    const load = async (id: string, atHalf: boolean) => {
      if (!manifest.layers[id]) return null;
      const field = await fetchField(manifest, id, hour, ac.signal, atHalf).catch(() => null);
      if (!field && !ac.signal.aborted) missed.current = true;
      return field;
    };
    const windLayer = layer.startsWith('wind') ? layer : 'wind10m';

    const show = (field: DecodedField) => {
      map.setField(layer, field);
      setShown({ model: manifest.model, layer, field });
      setError(null);
    };

    const loadMain = async () => {
      // Something quick first, then full detail
      if (!half && manifest.half && !isFieldCached(manifest, layer, hour, false)) {
        const quick = await load(layer, true);
        if (ac.signal.aborted) return;
        if (quick) show(quick);
      }
      const field = await load(layer, half);
      if (ac.signal.aborted) return;
      if (!field) {
        map.setField(layer, null);
        setShown(null);
        // Only the newest run is hosted, so a missing grid usually means a newer run replaced this one
        if (!(await refreshRun()) && !ac.signal.aborted) setError(t('hourFailed'));
        return;
      }
      show(field);
      for (let k = 1; k <= (playing ? 4 : 2); k += 1) {
        const next = hours[hourIdx + k];
        if (next === undefined) break;
        fetchField(manifest, layer, next, undefined, true)
          .then((f) => {
            if (k === 1 && playing && !ac.signal.aborted) map.setNextField(f);
          })
          .catch(() => {});
        if (showWind && windLayer !== layer) fetchField(manifest, windLayer, next, undefined, true).catch(() => {});
      }
    };

    const loadWind = async () => {
      const wind = showWind ? await load(windLayer, windLayer !== layer || half) : null;
      if (!ac.signal.aborted) map.setWind(wind);
    };

    const loadIsobars = async () => {
      const pressure = showIsobars ? await load('pressure', layer !== 'pressure' || half) : null;
      if (ac.signal.aborted || (pressure && pressure === isobarSource.current)) return;
      isobarSource.current = pressure;
      map.setIsobars(pressure && buildIsobars(pressure.fields[0], pressure.grid));
    };

    void loadMain();
    void loadWind();
    void loadIsobars();
    return () => ac.abort();
  }, [map, manifest, layer, hours, hour, hourIdx, half, playing, visible, showWind, showIsobars, refreshRun, attempt]);

  const matches = shown && shown.model === model && shown.layer === layer;
  return { field: matches ? shown.field : null, error };
}

/** Steps through the forecast, blending between hours, and holds on a frame until the next one has arrived. */
export function usePlayback(input: {
  map: WeatherMap | null;
  manifest: WeatherManifest | null;
  layer: string;
  hours: number[];
  hourIdx: number;
  active: boolean;
  onStep: (hour: number) => void;
}): void {
  const { map, active } = input;
  const latest = useRef(input);
  useEffect(() => {
    latest.current = input;
  });

  useEffect(() => {
    if (!map || !active) return;
    let rafId = 0;
    let start = performance.now();
    const tick = (now: number) => {
      const { manifest, layer, hours, hourIdx, onStep } = latest.current;
      const elapsed = now - start;
      if (elapsed < STEP_MS) {
        map.setMix(elapsed / STEP_MS);
      } else if (manifest && hours.length) {
        const next = hours[(hourIdx + 1) % hours.length];
        if (isFieldCached(manifest, layer, next, true) || elapsed > MAX_FRAME_WAIT_MS) {
          start = now;
          onStep(next);
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      map.setMix(0);
    };
  }, [map, active]);
}
