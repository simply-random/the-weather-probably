import type { FeatureCollection } from 'geojson';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SisterSavedDrawer, SisterScale, SisterSettingsDrawer } from '../shared/SisterDrawerParts';
import { HoverReadout } from '../src/components/HoverReadout';
import { Icon } from '../src/components/Icon';
import { TopBar } from '../src/components/TopBar';
import { formatCoords, locale, t } from '../src/i18n';
import { createPlacePinElement, createUserLocationElement } from '../src/map/mapMarkers';
import { useClickOutside } from '../src/state/useClickOutside';
import { useMouse } from '../src/state/useDesktop';
import { useTheme } from '../src/state/useTheme';
import type { CityResult } from '../src/weather/citySearch';
import { isFavorite, loadFavorites, mergeFavorites, saveFavorites, toggleFavorite, type SavedLocation } from '../src/weather/favorites';
import { nearestHourIndex, sampleField, validTime } from '../src/weather/fieldData';
import { FieldLayer } from '../src/weather/fieldGl';
import { loadHere, loadHome, saveHere, saveHome, type Place } from '../src/weather/home';
import { sunAltitude } from '../src/weather/sky';
import type { WeatherGrid } from '../src/weather/types';
import { loadSettings, MAP_STYLES, saveSettings, type UserSettings } from '../src/weather/units';
import {
  assessHikeConditions,
  assessSkiConditions,
  computeElevationBands,
  estimateUvIndex,
  fetchAvalancheZones,
  fetchGfsField,
  fetchGfsManifest,
  fetchMountainPoint,
  findAvalancheZoneAt,
  findBestHikeWindowToday,
  freezingOffsetM,
  getMountainSources,
  gfsHours,
  MOUNTAIN_RAMPS,
  nearestPointIndex,
  normalizeMountainActivity,
  normalizeMountainLayer,
  summarizeFromHourly,
  TERRARIUM_TILES_URL,
  type GfsManifest,
  type MountainActivity,
  type MountainLayer,
  type MountainPointData,
  type PrecipPhase,
  type RiskLevel,
} from './data/client';
import { mnt, setMountainLanguage, useMountainLanguage } from './i18n';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

type DrawerKind = 'none' | 'layers' | 'settings' | 'saved';

const SNOW_DEPTH_CELLS = [
  { label: '5', colour: '#93c5fd', ink: '#0f172a' },
  { label: '25', colour: '#3b82f6', ink: '#ffffff' },
  { label: '75', colour: '#6366f1', ink: '#ffffff' },
  { label: '150', colour: '#9333ea', ink: '#ffffff' },
  { label: '300', colour: '#ec4899', ink: '#ffffff' },
];

const SNOWFALL_CELLS = [
  { label: '2', colour: '#7dd3fc', ink: '#0f172a' },
  { label: '10', colour: '#38bdf8', ink: '#0f172a' },
  { label: '25', colour: '#3b82f6', ink: '#ffffff' },
  { label: '50', colour: '#7c3aed', ink: '#ffffff' },
  { label: '100', colour: '#db2777', ink: '#ffffff' },
];

const GUST_CELLS = [
  { label: '0', colour: '#38bdf8', ink: '#0f172a' },
  { label: '8', colour: '#10b981', ink: '#0f172a' },
  { label: '15', colour: '#f59e0b', ink: '#0f172a' },
  { label: '22', colour: '#ef4444', ink: '#ffffff' },
  { label: '32', colour: '#9333ea', ink: '#ffffff' },
];

const TEMP_CELLS = [
  { label: '-30°', colour: '#7e22ce', ink: '#ffffff' },
  { label: '-15°', colour: '#3b82f6', ink: '#ffffff' },
  { label: '0°', colour: '#06b6d4', ink: '#0f172a' },
  { label: '12°', colour: '#10b981', ink: '#0f172a' },
  { label: '24°', colour: '#f59e0b', ink: '#0f172a' },
  { label: '35°', colour: '#dc2626', ink: '#ffffff' },
];

function parseMountainHash(): { lat?: number; lon?: number; layer?: MountainLayer; mode?: MountainActivity } {
  const parts = window.location.hash.replace(/^#/, '').split(',');
  const lat = Number(parts[0]);
  const lon = Number(parts[1]);
  const lay = normalizeMountainLayer(parts[2]);
  const mode = normalizeMountainActivity(parts[3]);
  return {
    ...(Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? { lat, lon } : {}),
    ...(lay ? { layer: lay } : {}),
    ...(mode ? { mode } : {}),
  };
}

function formatSlotMs(ms: number): string {
  return new Date(ms).toLocaleString(locale(), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatClockMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '—';
  return new Date(ms).toLocaleTimeString(locale(), {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function riskLabel(risk: RiskLevel): string {
  return risk === 'high' ? mnt('riskHigh') : risk === 'moderate' ? mnt('riskModerate') : mnt('riskLow');
}

function phaseLabel(phase: PrecipPhase): string {
  return phase === 'snow' ? mnt('phaseSnow') : phase === 'mix' ? mnt('phaseMix') : mnt('phaseRain');
}

function sisterHref(appId: 'trip' | 'air', place: Place): string {
  const hash = `#${place.lat.toFixed(2)},${place.lon.toFixed(2)}`;
  if (import.meta.env.BASE_URL !== '/') return `/${appId}/${hash}`;
  return `https://the-${appId}-probably.pages.dev/${hash}`;
}

function ActivityWindowChart({
  point,
  place,
  mode,
}: {
  point: MountainPointData;
  place: Place;
  mode: MountainActivity;
}) {
  const pts: Array<{ label: string; score: number }> = [];
  const limitMs = (point.hourly[0]?.t ?? Date.now()) + 120 * 3600e3;
  for (let i = 0; i < point.hourly.length; i += 1) {
    const h = point.hourly[i];
    if (h.t > limitMs) break;
    const gustKmh = (Number.isFinite(h.gust) ? h.gust : h.windSpeed) * 3.6;
    if (mode === 'hike') {
      if (sunAltitude(place.lat, place.lon, h.t) <= 0) continue;
      const res = assessHikeConditions({
        tempC: Number.isFinite(h.temp) ? h.temp : 10,
        precipMm: Number.isFinite(h.precip) ? h.precip : 0,
        gustKmh: Number.isFinite(gustKmh) ? gustKmh : 10,
        cloudPct: Number.isFinite(h.cloud) ? h.cloud : 30,
        uvIndex: estimateUvIndex(h.solar, place.lat, place.lon, h.t),
        wx: Number.isFinite(h.wx) ? h.wx : 0,
        snowDepthCm: point.snowDepthCm,
        recentPrecip24hMm: 0,
        minTemp24hC: Number.isFinite(h.temp) ? h.temp : 5,
      });
      pts.push({ label: formatSlotMs(h.t), score: res.score });
    } else {
      const sum = summarizeFromHourly(point.hourly, h.t);
      const res = assessSkiConditions({
        snow24hCm: sum.snow24hCm,
        snow72hCm: sum.snow72hCm,
        snowDepthCm: point.snowDepthCm,
        tempC: Number.isFinite(h.temp) ? h.temp : -2,
        gustKmh: Number.isFinite(gustKmh) ? gustKmh : 15,
        cloudPct: Number.isFinite(h.cloud) ? h.cloud : 40,
        wx: Number.isFinite(h.wx) ? h.wx : 0,
      });
      pts.push({ label: formatSlotMs(h.t), score: res.score });
    }
  }
  if (!pts.length) return null;
  const best = pts.reduce((a, b) => (b.score > a.score ? b : a), pts[0]);

  return (
    <div className="season-outlook-box">
      <div className="season-period-meta">
        <strong>{mode === 'ski' ? mnt('skiWindowTitle') : mnt('hikeWindowTitle')}</strong>
        <span>{mnt('windowBest', { time: best.label, score: best.score })}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 54 }}>
        {pts.map((p, i) => (
          <div
            key={i}
            title={mnt('windowBarTitle', { time: p.label, score: p.score })}
            style={{
              flex: 1,
              height: `${Math.max(10, p.score)}%`,
              borderRadius: 2,
              background: p.score >= 75 ? '#10b981' : p.score >= 50 ? '#38bdf8' : '#64748b',
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function MountainApp() {
  const lang = useMountainLanguage();
  const init = useRef(parseMountainHash());
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const theme = useTheme(settings.theme);
  const mouse = useMouse();

  const [favorites, setFavorites] = useState<SavedLocation[]>(() => loadFavorites());
  const [here, setHere] = useState<Place | null>(() => loadHere());
  const [place, setPlace] = useState<Place | null>(() =>
    init.current.lat !== undefined && init.current.lon !== undefined
      ? { lat: init.current.lat, lon: init.current.lon, label: formatCoords(init.current.lat, init.current.lon) }
      : loadHome(),
  );
  const [layer, setLayer] = useState<MountainLayer>(() => init.current.layer ?? 'snowdepth');
  const [mode, setMode] = useState<MountainActivity>(() => init.current.mode ?? 'ski');
  const [drawer, setDrawer] = useState<DrawerKind>('none');
  const [manifest, setManifest] = useState<GfsManifest | null>(null);
  const [hourIdx, setHourIdx] = useState(0);
  const [point, setPoint] = useState<MountainPointData | null>(null);
  const [avalancheFc, setAvalancheFc] = useState<FeatureCollection | null>(null);
  const [showAvalanche, setShowAvalanche] = useState(true);
  const [showWindowChart, setShowWindowChart] = useState(false);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<FieldLayer>(new FieldLayer('tmountain-field'));
  const pinRef = useRef<maplibregl.Marker | null>(null);
  const userRef = useRef<maplibregl.Marker | null>(null);
  const activeFieldRef = useRef<{ grid: WeatherGrid; values: Float32Array } | null>(null);
  const avalancheRef = useRef<FeatureCollection | null>(null);
  const showAvalancheRef = useRef(showAvalanche);
  const layerRef = useRef<MountainLayer>(layer);
  const themeRef = useRef(theme);
  layerRef.current = layer;
  avalancheRef.current = avalancheFc;
  showAvalancheRef.current = showAvalanche;

  useClickOutside(drawer !== 'none', () => setDrawer('none'));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer('none');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const hash = place ? `#${place.lat.toFixed(2)},${place.lon.toFixed(2)},${layer},${mode}` : `#,,${layer},${mode}`;
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [place, layer, mode]);

  useEffect(() => {
    fetchGfsManifest().then((m) => {
      setManifest(m);
      if (m) {
        const hrs = gfsHours(m, layerRef.current);
        if (hrs.length) setHourIdx(nearestHourIndex(m.dir, hrs, Date.now()));
      }
    });
    fetchAvalancheZones().then(setAvalancheFc);
  }, []);

  useEffect(() => {
    const el = mapElRef.current;
    if (!el) return;
    const map = new maplibregl.Map({
      container: el,
      style: MAP_STYLES[theme].url,
      center: [-106.5, 39.6],
      zoom: 3.4,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    fieldRef.current.setOpacity(0.74);
    const attach = () => {
      const firstSymbol = map.getStyle()?.layers?.find((l) => l.type === 'symbol')?.id;
      if (!map.getSource('tmountain-dem')) {
        map.addSource('tmountain-dem', {
          type: 'raster-dem',
          tiles: [TERRARIUM_TILES_URL],
          tileSize: 256,
          encoding: 'terrarium',
          maxzoom: 14,
        });
      }
      if (!map.getLayer('tmountain-hillshade')) {
        map.addLayer(
          {
            id: 'tmountain-hillshade',
            type: 'hillshade',
            source: 'tmountain-dem',
            paint: {
              'hillshade-exaggeration': 0.32,
              'hillshade-shadow-color': '#0f172a',
              'hillshade-highlight-color': '#f8fafc',
            },
          },
          firstSymbol,
        );
      }
      if (!map.getLayer('tmountain-field')) map.addLayer(fieldRef.current, firstSymbol);
      if (activeFieldRef.current) {
        fieldRef.current.setRamp(MOUNTAIN_RAMPS[layerRef.current]);
        fieldRef.current.setField(activeFieldRef.current.grid, [activeFieldRef.current.values]);
      }
      if (!map.getSource('tmountain-avalanche')) {
        map.addSource('tmountain-avalanche', {
          type: 'geojson',
          data: avalancheRef.current ?? { type: 'FeatureCollection', features: [] },
        });
      }
      if (!map.getLayer('tmountain-avalanche-fill')) {
        map.addLayer(
          {
            id: 'tmountain-avalanche-fill',
            type: 'fill',
            source: 'tmountain-avalanche',
            layout: { visibility: showAvalancheRef.current ? 'visible' : 'none' },
            paint: {
              'fill-color': [
                'match',
                ['get', 'danger_level'],
                1, '#22c55e',
                2, '#eab308',
                3, '#f97316',
                4, '#ef4444',
                5, '#111827',
                '#64748b',
              ],
              'fill-opacity': 0.22,
            },
          },
          firstSymbol,
        );
      }
      if (!map.getLayer('tmountain-avalanche-line')) {
        map.addLayer(
          {
            id: 'tmountain-avalanche-line',
            type: 'line',
            source: 'tmountain-avalanche',
            layout: { visibility: showAvalancheRef.current ? 'visible' : 'none' },
            paint: {
              'line-color': [
                'match',
                ['get', 'danger_level'],
                1, '#16a34a',
                2, '#ca8a04',
                3, '#ea580c',
                4, '#dc2626',
                5, '#111827',
                '#64748b',
              ],
              'line-width': 1.5,
              'line-opacity': 0.78,
            },
          },
          firstSymbol,
        );
      }
    };
    map.on('load', attach);
    map.on('style.load', attach);
    map.on('click', (e) => {
      const lon = ((e.lngLat.lng + 540) % 360) - 180;
      const lat = Math.max(-85, Math.min(85, e.lngLat.lat));
      const next: Place = { lat, lon, label: formatCoords(lat, lon) };
      setPlace(next);
      saveHome(next);
    });
    setMapInstance(map);
    return () => {
      pinRef.current?.remove();
      userRef.current?.remove();
      map.remove();
      setMapInstance(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mapInstance) return;
    const src = mapInstance.getSource('tmountain-avalanche') as maplibregl.GeoJSONSource | undefined;
    if (src && avalancheFc) src.setData(avalancheFc);
  }, [mapInstance, avalancheFc]);

  useEffect(() => {
    if (!mapInstance) return;
    const vis = showAvalanche ? 'visible' : 'none';
    if (mapInstance.getLayer('tmountain-avalanche-fill')) {
      mapInstance.setLayoutProperty('tmountain-avalanche-fill', 'visibility', vis);
    }
    if (mapInstance.getLayer('tmountain-avalanche-line')) {
      mapInstance.setLayoutProperty('tmountain-avalanche-line', 'visibility', vis);
    }
  }, [mapInstance, showAvalanche]);

  useEffect(() => {
    if (!mapInstance || themeRef.current === theme) return;
    themeRef.current = theme;
    mapInstance.setStyle(MAP_STYLES[theme].url);
  }, [mapInstance, theme]);

  const hours = gfsHours(manifest, layer);
  const clampedHourIdx = Math.min(Math.max(0, hourIdx), Math.max(0, hours.length - 1));
  const forecastHour = hours[clampedHourIdx] ?? 0;

  useEffect(() => {
    if (!manifest || !mapInstance || !hours.length) return;
    let live = true;
    fetchGfsField(manifest, layer, forecastHour).then((res) => {
      if (!live || !res) return;
      activeFieldRef.current = res;
      fieldRef.current.setRamp(MOUNTAIN_RAMPS[layer]);
      fieldRef.current.setField(res.grid, [res.values]);
      mapInstance.triggerRepaint();
    });
    return () => {
      live = false;
    };
  }, [manifest, layer, forecastHour, hours.length, mapInstance]);

  useEffect(() => {
    if (!mapInstance) return;
    if (place) {
      if (!pinRef.current) {
        pinRef.current = new maplibregl.Marker({ element: createPlacePinElement(), anchor: 'bottom' })
          .setLngLat([place.lon, place.lat])
          .addTo(mapInstance);
      } else {
        pinRef.current.setLngLat([place.lon, place.lat]);
      }
    } else {
      pinRef.current?.remove();
      pinRef.current = null;
    }
  }, [mapInstance, place]);

  useEffect(() => {
    if (!mapInstance || !here) return;
    if (!userRef.current) {
      userRef.current = new maplibregl.Marker({ element: createUserLocationElement(), anchor: 'center' })
        .setLngLat([here.lon, here.lat])
        .addTo(mapInstance);
    } else {
      userRef.current.setLngLat([here.lon, here.lat]);
    }
  }, [mapInstance, here]);

  useEffect(() => {
    if (!place || !manifest) {
      setPoint(null);
      return;
    }
    let live = true;
    fetchMountainPoint(manifest, place.lat, place.lon, forecastHour).then((d) => {
      if (live) setPoint(d);
    });
    return () => {
      live = false;
    };
  }, [place, manifest, forecastHour]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      if (patch.language && patch.language !== prev.language) setMountainLanguage(patch.language).catch(() => {});
      return next;
    });
  }, []);

  const handlePickCity = useCallback(
    (city: CityResult) => {
      const next: Place = { lat: city.lat, lon: city.lon, label: city.name, subtitle: city.subtitle };
      setPlace(next);
      saveHome(next);
      mapInstance?.easeTo({ center: [city.lon, city.lat], zoom: 6.0, duration: 600 });
    },
    [mapInstance],
  );

  const handleLocate = useCallback(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const next: Place = {
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        label: formatCoords(pos.coords.latitude, pos.coords.longitude),
      };
      setHere(next);
      saveHere(next);
      setPlace(next);
      saveHome(next);
      mapInstance?.easeTo({ center: [next.lon, next.lat], zoom: 6.0, duration: 600 });
    });
  }, [mapInstance]);

  const isImperial = settings.temp === 'F';
  const fmtTemp = (c: number | undefined) =>
    c === undefined || !Number.isFinite(c) ? '—' : isImperial ? `${Math.round(c * 1.8 + 32)}°F` : `${Math.round(c)}°C`;
  const fmtSnow = (cm: number | undefined) => {
    if (cm === undefined || !Number.isFinite(cm)) return '—';
    return isImperial ? `${(cm / 2.54).toFixed(1)} ${mnt('unitIn')}` : `${Math.round(cm)} ${mnt('unitCm')}`;
  };
  const fmtElev = (m: number) =>
    isImperial ? `${Math.round(m * 3.28084).toLocaleString()} ${mnt('unitFt')}` : `${Math.round(m).toLocaleString()} ${mnt('unitM')}`;
  const fmtOffsetElev = (m: number) => {
    const sign = m > 0 ? '+' : '';
    return isImperial
      ? `${sign}${Math.round(m * 3.28084).toLocaleString()} ${mnt('unitFt')}`
      : `${sign}${Math.round(m).toLocaleString()} ${mnt('unitM')}`;
  };
  const fmtWind = (kmh: number | undefined) => {
    if (kmh === undefined || !Number.isFinite(kmh)) return '—';
    return isImperial ? `${Math.round(kmh * 0.621371)} ${mnt('unitMph')}` : `${Math.round(kmh)} ${mnt('unitKmh')}`;
  };

  const formatHover = useCallback(
    (lon: number, lat: number) => {
      const f = activeFieldRef.current;
      if (!f) return '';
      const v = sampleField(f.values, f.grid, lon, lat);
      if (!Number.isFinite(v)) return '';
      if (layerRef.current === 'temp2m') return isImperial ? `${Math.round(v * 1.8 + 32)}°F` : `${v.toFixed(1)}°C`;
      if (layerRef.current === 'gust') return isImperial ? `${Math.round(v * 2.23694)} ${mnt('unitMph')}` : `${Math.round(v * 3.6)} ${mnt('unitKmh')}`;
      return isImperial ? `${(v / 2.54).toFixed(1)} ${mnt('unitIn')}` : `${v.toFixed(0)} ${mnt('unitCm')}`;
    },
    [isImperial],
  );

  const targetMs = manifest ? validTime(manifest.dir, forecastHour) : Date.now();
  const ptIdx = point ? nearestPointIndex(point.hourly, targetMs) : 0;
  const snap = point?.hourly[ptIdx] ?? null;

  const curTempC = snap && Number.isFinite(snap.temp) ? snap.temp : 0;
  const curWindKmh = snap && Number.isFinite(snap.windSpeed) ? snap.windSpeed * 3.6 : 0;
  const curGustKmh = snap && Number.isFinite(snap.gust) ? snap.gust * 3.6 : curWindKmh;
  const curCloudPct = snap && Number.isFinite(snap.cloud) ? snap.cloud : 0;
  const curPrecipMm = snap && Number.isFinite(snap.precip) ? snap.precip : 0;
  const curWx = snap && Number.isFinite(snap.wx) ? snap.wx : 0;
  const curUv = snap && place ? estimateUvIndex(snap.solar, place.lat, place.lon, snap.t) : 0;
  const curFreezeOffset = freezingOffsetM(curTempC);

  const hourlySummary = useMemo(() => (point ? summarizeFromHourly(point.hourly, targetMs) : null), [point, targetMs]);
  const bands = useMemo(
    () => (point ? computeElevationBands(curTempC, curWindKmh, curGustKmh, point.elevationM) : []),
    [point, curTempC, curWindKmh, curGustKmh],
  );
  const avalancheZone = useMemo(
    () => (place && avalancheFc ? findAvalancheZoneAt(avalancheFc, place.lat, place.lon) : null),
    [place, avalancheFc],
  );

  const ski = useMemo(
    () =>
      point
        ? assessSkiConditions({
            snow24hCm: point.snow24hCm,
            snow72hCm: point.snow72hCm,
            snowDepthCm: point.snowDepthCm,
            tempC: curTempC,
            gustKmh: curGustKmh,
            cloudPct: curCloudPct,
            wx: curWx,
          })
        : null,
    [point, curTempC, curGustKmh, curCloudPct, curWx],
  );

  const hike = useMemo(
    () =>
      point && hourlySummary
        ? assessHikeConditions({
            tempC: curTempC,
            precipMm: curPrecipMm,
            gustKmh: curGustKmh,
            cloudPct: curCloudPct,
            uvIndex: curUv,
            wx: curWx,
            snowDepthCm: point.snowDepthCm,
            recentPrecip24hMm: hourlySummary.recentPrecip24hMm,
            minTemp24hC: hourlySummary.minTemp24hC,
          })
        : null,
    [point, hourlySummary, curTempC, curPrecipMm, curGustKmh, curCloudPct, curUv, curWx],
  );

  const bestHikeToday = useMemo(
    () => (point && place ? findBestHikeWindowToday(point.hourly, place.lat, place.lon, Date.now(), point.snowDepthCm) : null),
    [point, place],
  );
  const sources = useMemo(() => getMountainSources(), [lang]);
  const summitBand = bands[2];
  const sunriseStr = formatClockMs(point?.sunriseMs ?? null);
  const sunsetStr = formatClockMs(point?.sunsetMs ?? null);

  return (
    <div className={`app-shell ${drawer !== 'none' ? 'drawer-open' : ''}`}>
      <div ref={mapElRef} className="map-stage" />

      <TopBar
        searchRef={searchRef}
        favoriteCount={favorites.length}
        onPick={handlePickCity}
        onOpenFavorites={() => setDrawer((d) => (d === 'saved' ? 'none' : 'saved'))}
        onLocate={handleLocate}
      />

      {mouse && <HoverReadout map={mapInstance} format={formatHover} />}

      <aside className="action-rail" aria-label={t('mapControls')}>
        <button
          type="button"
          className={`rail-btn rail-primary ${drawer === 'layers' ? 'rail-on' : ''}`}
          onClick={() => setDrawer((d) => (d === 'layers' ? 'none' : 'layers'))}
        >
          <Icon
            name={layer === 'snowtotal' ? 'snowflake' : layer === 'gust' ? 'gust' : layer === 'temp2m' ? 'temperature' : 'snow-depth'}
            size={20}
          />
          <span className="rail-sub">
            {layer === 'snowtotal'
              ? mnt('railSnowfall')
              : layer === 'gust'
                ? mnt('railGusts')
                : layer === 'temp2m'
                  ? mnt('railTemp')
                  : mnt('railSnowDepth')}
          </span>
        </button>
        <button
          type="button"
          className={`rail-btn ${drawer === 'settings' ? 'rail-on' : ''}`}
          onClick={() => setDrawer((d) => (d === 'settings' ? 'none' : 'settings'))}
        >
          <Icon name="settings" size={20} />
          <span className="rail-sub">{t('railSettings')}</span>
        </button>
        <div className="zoom-stack">
          <button type="button" onClick={() => mapInstance?.zoomIn()} aria-label={t('zoomIn')}>
            <Icon name="plus" size={18} />
          </button>
          <button type="button" onClick={() => mapInstance?.zoomOut()} aria-label={t('zoomOut')}>
            <Icon name="minus" size={18} />
          </button>
        </div>
      </aside>

      {place && (
        <aside className="season-card" aria-label={place.label}>
          <div className="season-card-head">
            <div>
              <h2>{place.label}</h2>
              <div className="season-card-sub">
                {place.subtitle ? `${place.subtitle} · ` : ''}
                {point?.elevationM !== null && point?.elevationM !== undefined ? `${fmtElev(point.elevationM)} · ` : ''}
                {formatCoords(place.lat, place.lon)}
              </div>
            </div>
            <div className="season-card-btns">
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  const next = toggleFavorite(favorites, {
                    name: place.label,
                    subtitle: place.subtitle,
                    lon: place.lon,
                    lat: place.lat,
                  });
                  setFavorites(next);
                  saveFavorites(next);
                }}
              >
                <Icon name="star" size={18} filled={isFavorite(favorites, place.lon, place.lat)} />
              </button>
              <button type="button" className="icon-btn" onClick={() => setPlace(null)}>
                <Icon name="close" size={18} />
              </button>
            </div>
          </div>

          <div className="season-card-toggles" style={{ marginTop: 0 }}>
            <button
              type="button"
              className={`season-timeline-toggle ${mode === 'ski' ? 'active' : ''}`}
              onClick={() => setMode('ski')}
            >
              {mnt('modeSki')}
            </button>
            <button
              type="button"
              className={`season-timeline-toggle ${mode === 'hike' ? 'active' : ''}`}
              onClick={() => setMode('hike')}
            >
              {mnt('modeHike')}
            </button>
          </div>

          {point && mode === 'ski' && ski && (
            <div className="season-outlook-box">
              <div className="season-period-meta">
                <strong>{mnt(ski.statusKey)}</strong>
                <span>{mnt('scoreHour', { mode: mnt('modeSki'), score: ski.score, hour: forecastHour })}</span>
              </div>
              <div className="sister-grid-2">
                <div className="sister-tile">
                  <span>{mnt('tileSnow24h')}</span>
                  <strong>
                    {fmtSnow(point.snow24hCm)} / {fmtSnow(point.snow72hCm)}
                  </strong>
                  <small>{mnt('tileSnow7d', { val: fmtSnow(point.snow7dCm) })}</small>
                </div>
                <div className="sister-tile">
                  <span>{mnt('tileBaseDepth')}</span>
                  <strong>{fmtSnow(point.snowDepthCm)}</strong>
                  <small>{mnt(ski.snowQualityKey)}</small>
                </div>
                <div className="sister-tile">
                  <span>{mnt('tileLiftWind')}</span>
                  <strong>{fmtWind(summitBand?.gustKmh ?? curGustKmh)}</strong>
                  <small>{mnt('tileLiftRisk', { risk: riskLabel(ski.liftRisk) })}</small>
                </div>
                <div className="sister-tile">
                  <span>{mnt('tileVisibility')}</span>
                  <strong>{mnt(ski.visibilityKey)}</strong>
                  <small>{mnt('tileCloudSub', { pct: Math.round(curCloudPct) })}</small>
                </div>
              </div>
            </div>
          )}

          {point && mode === 'hike' && hike && (
            <div className="season-outlook-box">
              <div className="season-period-meta">
                <strong>{mnt(hike.statusKey)}</strong>
                <span>{mnt('scoreHour', { mode: mnt('modeHike'), score: hike.score, hour: forecastHour })}</span>
              </div>
              <div className="sister-grid-2">
                <div className="sister-tile">
                  <span>{mnt('tileBestWindow')}</span>
                  <strong>
                    {bestHikeToday
                      ? `${formatClockMs(bestHikeToday.startMs)}–${formatClockMs(bestHikeToday.endMs)}`
                      : '—'}
                  </strong>
                  <small>{bestHikeToday ? mnt('tileBestWindowSub', { score: bestHikeToday.score }) : '—'}</small>
                </div>
                <div className="sister-tile">
                  <span>{mnt('tileDaylight')}</span>
                  <strong>
                    {sunriseStr} – {sunsetStr}
                  </strong>
                  <small>{mnt('tileSunsetSub', { time: sunsetStr })}</small>
                </div>
                <div className="sister-tile">
                  <span>{mnt('tileTrailCond')}</span>
                  <strong>{mnt(hike.trailConditionKey)}</strong>
                  <small>{mnt('tileLightningSub', { risk: riskLabel(hike.lightningRisk) })}</small>
                </div>
                <div className="sister-tile">
                  <span>{mnt('tileSummitWind')}</span>
                  <strong>{fmtTemp(summitBand?.windChillC ?? curTempC)}</strong>
                  <small>{mnt('tileUvSub', { uv: curUv.toFixed(0), gust: fmtWind(summitBand?.gustKmh ?? curGustKmh) })}</small>
                </div>
              </div>
            </div>
          )}

          {bands.length > 0 && (
            <div className="season-outlook-box">
              <div className="season-period-meta">
                <strong>{mnt('elevTitle')}</strong>
                <span>
                  {mnt('elevFreezeLine', {
                    elev:
                      point?.elevationM !== null && point?.elevationM !== undefined
                        ? fmtElev(Math.max(0, point.elevationM + curFreezeOffset))
                        : curFreezeOffset <= 0
                          ? mnt('elevBase')
                          : fmtOffsetElev(curFreezeOffset),
                  })}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {bands.map((b) => (
                  <div key={b.id} className="sister-pill-bar">
                    <span>
                      <strong>{mnt(b.id === 'base' ? 'elevBase' : b.id === 'mid' ? 'elevMid' : 'elevSummit')}</strong>{' '}
                      <small style={{ opacity: 0.72 }}>
                        {b.elevationM !== null ? fmtElev(b.elevationM) : fmtOffsetElev(b.offsetM)}
                      </small>
                    </span>
                    <span>
                      {fmtTemp(b.tempC)} · {fmtWind(b.gustKmh)} · {phaseLabel(b.phase)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {avalancheZone && (
            <div className="season-outlook-box">
              <div className="season-period-meta">
                <strong>{mnt('avalancheTitle')}</strong>
                <span
                  style={{
                    padding: '2px 8px',
                    borderRadius: 999,
                    background: avalancheZone.color,
                    color: avalancheZone.dangerLevel === 2 ? '#0f172a' : '#ffffff',
                    fontWeight: 600,
                    fontSize: 11,
                  }}
                >
                  {avalancheZone.dangerLevel} · {avalancheZone.dangerLabel}
                </span>
              </div>
              <div style={{ fontSize: 12, opacity: 0.85, lineHeight: 1.4 }}>
                <strong>{avalancheZone.name}</strong> ({avalancheZone.center})
                {avalancheZone.travelAdvice ? ` — ${avalancheZone.travelAdvice}` : ''}
              </div>
              <a
                className="sister-link"
                style={{ marginTop: 6 }}
                href={avalancheZone.link}
                target="_blank"
                rel="noreferrer"
              >
                <span>{mnt('avalancheBulletin')}</span>
                <Icon name="chevron" size={14} />
              </a>
            </div>
          )}

          {point && (
            <>
              <div className="season-card-toggles">
                <button
                  type="button"
                  className={`season-timeline-toggle ${showWindowChart ? 'active' : ''}`}
                  onClick={() => setShowWindowChart((v) => !v)}
                >
                  {mode === 'ski'
                    ? showWindowChart
                      ? mnt('hideSkiWindow')
                      : mnt('showSkiWindow')
                    : showWindowChart
                      ? mnt('hideHikeWindow')
                      : mnt('showHikeWindow')}
                </button>
              </div>
              {showWindowChart && <ActivityWindowChart point={point} place={place} mode={mode} />}
            </>
          )}

          <div className="sister-links">
            <a className="sister-link" href={sisterHref('trip', place)}>
              <span>{mnt('linkDriveTrip')}</span>
              <Icon name="chevron" size={14} />
            </a>
            <a className="sister-link" href={sisterHref('air', place)}>
              <span>{mnt('linkSmokeAir')}</span>
              <Icon name="chevron" size={14} />
            </a>
          </div>
        </aside>
      )}

      <SisterScale
        title={layer === 'temp2m' ? '°C' : layer === 'gust' ? 'm/s' : mnt('unitCm')}
        description={
          layer === 'snowtotal'
            ? mnt('scaleSnowfallDesc')
            : layer === 'gust'
              ? mnt('scaleGustDesc')
              : layer === 'temp2m'
                ? mnt('scaleTempDesc')
                : mnt('scaleSnowDepthDesc')
        }
        cells={
          layer === 'snowtotal'
            ? SNOWFALL_CELLS
            : layer === 'gust'
              ? GUST_CELLS
              : layer === 'temp2m'
                ? TEMP_CELLS
                : SNOW_DEPTH_CELLS
        }
      />

      <section className="season-dock" aria-label={mnt('timelineAria')}>
        <div className="season-slider-row">
          <div className="season-period-label">
            <span>{mnt('forecastHourOffset', { hour: forecastHour })}</span>
            <small>
              {mnt('layerSourceGfs')} {manifest?.dir ? `· ${manifest.dir.slice(0, 8)}` : ''}
            </small>
          </div>
          {hours.length > 1 && (
            <input
              type="range"
              className="season-slider"
              min={0}
              max={hours.length - 1}
              step={1}
              value={clampedHourIdx}
              onChange={(e) => setHourIdx(Number(e.target.value))}
              aria-label={mnt('forecastHourAria')}
            />
          )}
        </div>
      </section>

      {drawer === 'layers' && (
        <div className="drawer-backdrop">
          <aside className="drawer-sheet season-drawer" aria-label={t('layers')}>
            <div className="drawer-handle" />
            <div className="season-drawer-head">
              <h3>{t('layers')}</h3>
              <button type="button" className="icon-btn" onClick={() => setDrawer('none')} aria-label={t('close')}>
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="season-field">
              <div className="season-layer-grid">
                {(
                  [
                    ['snowdepth', 'snow-depth', mnt('layerSnowDepth'), mnt('layerSourceGfs')],
                    ['snowtotal', 'snowflake', mnt('layerSnowfall'), mnt('layerSourceGfs')],
                    ['gust', 'gust', mnt('layerGusts'), mnt('layerSourceGfs')],
                    ['temp2m', 'temperature', mnt('layerTemp'), mnt('layerSourceGfs')],
                  ] as const
                ).map(([id, icon, label, src]) => (
                  <button
                    key={id}
                    type="button"
                    className={`season-layer-tile ${layer === id ? 'active' : ''}`}
                    onClick={() => {
                      setLayer(id);
                      setDrawer('none');
                    }}
                  >
                    <Icon name={icon} size={18} />
                    <span className="season-layer-text">
                      <span>{label}</span>
                      <small className="season-layer-src">{src}</small>
                    </span>
                  </button>
                ))}
              </div>
              <div className="season-card-toggles" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className={`season-timeline-toggle ${showAvalanche ? 'active' : ''}`}
                  onClick={() => setShowAvalanche((v) => !v)}
                >
                  {mnt('avalancheOverlay')}
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      <SisterSavedDrawer
        open={drawer === 'saved'}
        favorites={favorites}
        onSelect={(loc) => {
          const next: Place = { lat: loc.lat, lon: loc.lon, label: loc.name, subtitle: loc.subtitle };
          setPlace(next);
          saveHome(next);
          mapInstance?.easeTo({ center: [loc.lon, loc.lat], zoom: 6.0, duration: 600 });
        }}
        onRemove={(loc) => {
          const next = toggleFavorite(favorites, loc);
          setFavorites(next);
          saveFavorites(next);
        }}
        onImport={(incoming) => {
          const next = mergeFavorites(favorites, incoming);
          setFavorites(next);
          saveFavorites(next);
        }}
        onClose={() => setDrawer('none')}
      />

      <SisterSettingsDrawer
        open={drawer === 'settings'}
        appId="mountain"
        appName={mnt('appName')}
        subtitle={mnt('subtitle')}
        settings={settings}
        showShortcuts={mouse}
        shortcuts={[{ keys: ['Esc'], label: t('close') }]}
        sources={sources}
        onUpdate={updateSettings}
        onClose={() => setDrawer('none')}
      />
    </div>
  );
}
