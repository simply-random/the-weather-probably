import { useCallback, useEffect, useMemo, useState } from 'react';
import { t } from '../i18n';
import type { WeatherMap } from '../map/WeatherMap';
import { satelliteFrames, type SatelliteFrame } from '../weather/satellite';
import { fetchStorms, type Storms } from '../weather/storms';
import { chartAt, fetchFrontCharts, type FrontChart } from '../weather/fronts';
import { fetchStationObs, type StationObservation } from '../weather/stationObs';
import {
  ALERT_COLOURS,
  attachZoneShapes,
  drawableAlerts,
  fetchActiveAlerts,
  fetchGlobalRadarFrames,
  fetchPointAlerts,
  type AlertKind,
  type NwsAlertProperties,
  type NwsAlertsCollection,
  type RadarFrame,
} from '../weather/overlays';

// Live observations: unlike forecast runs, each has its own time and can fail on its own.

const REFRESH_MS = 5 * 60 * 1000;
const RADAR_FRAME_MS = 600;

/** Run `load` now, every 5 minutes while visible, and when the app returns to the foreground. False means retry soon. */
function useRefreshing(load: ((signal: AbortSignal) => Promise<boolean>) | null): void {
  useEffect(() => {
    if (!load) return;
    const ac = new AbortController();
    let last = 0;
    const run = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < REFRESH_MS - 1000) return;
      last = Date.now();
      if (!(await load(ac.signal)) && !ac.signal.aborted) last = Date.now() - REFRESH_MS + 60 * 1000;
    };
    const onTick = () => void run();
    onTick();
    document.addEventListener('visibilitychange', onTick);
    const id = window.setInterval(onTick, 60 * 1000);
    return () => {
      ac.abort();
      document.removeEventListener('visibilitychange', onTick);
      window.clearInterval(id);
    };
  }, [load]);
}

/** Pictures taken lately, one of them on the map. */
export interface LiveFrames<Frame extends { id: string; timeMs: number }> {
  frames: Frame[];
  frame: Frame | undefined;
  frameIdx: number;
  failed: boolean;
  selectFrame: (idx: number) => void;
  reportFailure: () => void;
}

export function useLiveRadar(map: WeatherMap | null, on: boolean, playing: boolean): LiveFrames<RadarFrame> {
  const [frames, setFrames] = useState<RadarFrame[]>([]);
  // null follows the newest frame
  const [picked, setPicked] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async (signal: AbortSignal) => {
    const next = await fetchGlobalRadarFrames(signal);
    if (signal.aborted) return false;
    setFailed(false);
    setFrames(next);
    return true;
  }, []);
  useRefreshing(on ? load : null);

  const found = picked ? frames.findIndex((f) => f.id === picked) : -1;
  const frameIdx = found >= 0 ? found : Math.max(0, frames.length - 1);
  const frame = frames[frameIdx];

  useEffect(() => {
    map?.setRadar(on ? frame ?? null : null);
  }, [map, on, frame]);

  useEffect(() => {
    if (!on) setPicked(null);
  }, [on]);

  useEffect(() => {
    if (!on || !playing || !frames.length) return;
    const id = window.setTimeout(() => setPicked(frames[(frameIdx + 1) % frames.length].id), RADAR_FRAME_MS);
    return () => window.clearTimeout(id);
  }, [on, playing, frames, frameIdx]);

  return {
    frames,
    frame,
    frameIdx,
    failed,
    selectFrame: (idx) => setPicked(idx >= frames.length - 1 ? null : frames[idx]?.id ?? null),
    reportFailure: useCallback(() => setFailed(true), []),
  };
}

const SATELLITE_FRAME_MS = 700;
/** Go on after this long without a complete picture. */
const SATELLITE_PATIENCE_MS = 9000;

export function useSatellite(map: WeatherMap | null, on: boolean, playing: boolean, nowMs: number): LiveFrames<SatelliteFrame> {
  const newest = satelliteFrames(nowMs).at(-1)!.timeMs;
  // Only changes when there is a new picture
  const frames = useMemo(() => satelliteFrames(nowMs), [newest]);
  // null follows the newest frame
  const [picked, setPicked] = useState<string | null>(null);
  const [failedAt, setFailedAt] = useState(0);
  const found = picked ? frames.findIndex((f) => f.id === picked) : -1;
  const frameIdx = found >= 0 ? found : frames.length - 1;
  const frame = frames[frameIdx];

  useEffect(() => {
    map?.setSatellite(on ? frame : null, playing);
  }, [map, on, frame, playing]);

  useEffect(() => {
    if (!on) setPicked(null);
  }, [on]);

  useEffect(() => {
    if (!map || !on || !playing) return;
    const next = frames[(frameIdx + 1) % frames.length];
    map.prepareSatellite(next);
    const startMs = Date.now();
    const id = window.setInterval(() => {
      const waited = Date.now() - startMs;
      // The last one stays a little longer, to tell the end from the start
      const least = frameIdx === frames.length - 1 ? 2 * SATELLITE_FRAME_MS : SATELLITE_FRAME_MS;
      if (waited >= SATELLITE_PATIENCE_MS || (waited >= least && map.satelliteReady(next))) setPicked(next.id);
    }, 100);
    return () => window.clearInterval(id);
  }, [map, on, playing, frames, frameIdx]);

  return {
    frames,
    frame,
    frameIdx,
    failed: failedAt === newest,
    selectFrame: (idx) => setPicked(idx >= frames.length - 1 ? null : frames[idx]?.id ?? null),
    reportFailure: useCallback(() => setFailedAt(newest), [newest]),
  };
}

export interface StormsStatus {
  /** Null when there are none, and until that is known. */
  storms: Storms | null;
  checked: boolean;
  failed: boolean;
}

/** Hurricane tracks. A failed refresh keeps the last ones. */
export function useStorms(map: WeatherMap | null, on: boolean): StormsStatus {
  const [status, setStatus] = useState<StormsStatus>({ storms: null, checked: false, failed: false });
  const load = useCallback(async (signal: AbortSignal) => {
    try {
      const storms = await fetchStorms(signal);
      if (signal.aborted) return false;
      setStatus({ storms, checked: true, failed: false });
      return true;
    } catch {
      if (!signal.aborted) setStatus((prev) => ({ ...prev, failed: true }));
      return false;
    }
  }, []);
  useRefreshing(on ? load : null);
  useEffect(() => map?.setStorms(on ? status.storms : null), [map, on, status.storms]);
  return status;
}

export interface AlertsStatus {
  checkedAt: number | null;
  /** Kinds of alerts now on the map. */
  kinds: AlertKind[];
  failed: boolean;
}

/** Alert areas on the map. A failed refresh keeps the last good set and says so. */
export function useMapAlerts(map: WeatherMap | null, on: boolean, flash: (msg: string) => void): AlertsStatus {
  const [status, setStatus] = useState<AlertsStatus>({ checkedAt: null, kinds: [], failed: false });

  const load = useCallback(
    async (signal: AbortSignal) => {
      try {
        const alerts = await fetchActiveAlerts(signal);
        let drawn: NwsAlertsCollection;
        try {
          drawn = drawableAlerts(await attachZoneShapes(alerts, signal), Date.now());
        } catch {
          if (signal.aborted) return false;
          drawn = drawableAlerts(alerts, Date.now());
          flash(t('alertAreasFailed'));
        }
        map?.setAlerts(drawn);
        const present = new Set(drawn.features.map((f) => f.properties.kind));
        const kinds = (Object.keys(ALERT_COLOURS) as AlertKind[]).filter((k) => present.has(k));
        setStatus({ checkedAt: Date.now(), kinds, failed: false });
        return true;
      } catch {
        if (signal.aborted) return false;
        setStatus((prev) => ({ ...prev, failed: true }));
        flash(t('alertsFailed'));
        return false;
      }
    },
    [map, flash],
  );
  useRefreshing(map && on ? load : null);

  useEffect(() => {
    if (!on) map?.setAlerts(null);
  }, [map, on]);

  return status;
}

export interface FrontsStatus {
  /** The chart on the map, or null when there is none for the selected time. */
  chart: FrontChart | null;
  loading: boolean;
  failed: boolean;
}

/** Fronts for the selected time. A failed refresh keeps the last charts, which carry their own times. */
export function useFronts(map: WeatherMap | null, on: boolean, timeMs: number, flash: (msg: string) => void): FrontsStatus {
  const [charts, setCharts] = useState<FrontChart[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(
    async (signal: AbortSignal) => {
      try {
        const next = await fetchFrontCharts(signal);
        if (signal.aborted) return false;
        setCharts(next);
        setFailed(false);
        return true;
      } catch {
        if (signal.aborted) return false;
        setFailed(true);
        flash(t('frontsFailed'));
        return false;
      }
    },
    [flash],
  );
  useRefreshing(on ? load : null);

  const chart = on && charts ? chartAt(charts, timeMs) : null;
  useEffect(() => map?.setFronts(chart?.fronts ?? null), [map, chart]);
  return { chart, loading: !charts && !failed, failed: !charts && failed };
}

export interface PlaceAlerts {
  alerts: NwsAlertProperties[];
  failed: boolean;
}

/** Active alerts for several places, by id. Those that couldn't be checked keep the last answer. */
export function useSavedAlerts(places: Array<{ id: string; lon: number; lat: number }>): {
  byId: Record<string, NwsAlertProperties[]>;
  failed: boolean;
} {
  const [state, setState] = useState<{ byId: Record<string, NwsAlertProperties[]>; failed: boolean }>({ byId: {}, failed: false });
  // Sorted, so changing the order doesn't ask again
  const key = JSON.stringify(places.map((p) => [p.id, p.lat, p.lon]).sort());
  const load = useCallback(
    async (signal: AbortSignal) => {
      const list = JSON.parse(key) as Array<[string, number, number]>;
      const found = await Promise.all(
        list.map(async ([id, lat, lon]) => [id, await fetchPointAlerts(lat, lon, signal)] as const),
      );
      if (signal.aborted) return false;
      const failed = found.some(([, alerts]) => !alerts);
      setState((prev) => ({
        byId: Object.fromEntries(found.map(([id, alerts]) => [id, alerts ?? prev.byId[id] ?? []])),
        failed,
      }));
      return !failed;
    },
    [key],
  );
  useRefreshing(load);
  return state;
}

/** Active alerts for the selected place, whether or not alert areas are shown on the map. */
export function usePlaceAlerts(lon: number | undefined, lat: number | undefined): PlaceAlerts {
  const [state, setState] = useState<PlaceAlerts>({ alerts: [], failed: false });

  useEffect(() => setState({ alerts: [], failed: false }), [lon, lat]);

  const load = useCallback(
    async (signal: AbortSignal) => {
      const alerts = await fetchPointAlerts(lat!, lon!, signal);
      if (signal.aborted) return false;
      setState((prev) => ({ alerts: alerts ?? prev.alerts, failed: !alerts }));
      return Boolean(alerts);
    },
    [lon, lat],
  );
  useRefreshing(lon !== undefined && lat !== undefined ? load : null);
  return state;
}

/** Nearest live METAR / NWS / buoy surface observation for the selected place. */
export function useStationObs(lon: number | undefined, lat: number | undefined): StationObservation | null {
  const [obs, setObs] = useState<StationObservation | null>(null);

  useEffect(() => setObs(null), [lon, lat]);

  const load = useCallback(
    async (signal: AbortSignal) => {
      const next = await fetchStationObs(lon!, lat!, signal);
      if (signal.aborted) return false;
      setObs(next);
      return Boolean(next);
    },
    [lon, lat],
  );
  useRefreshing(lon !== undefined && lat !== undefined ? load : null);
  return obs;
}
