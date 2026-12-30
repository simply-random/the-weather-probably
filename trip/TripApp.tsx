import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SisterSavedDrawer, SisterScale, SisterSettingsDrawer } from '../shared/SisterDrawerParts';
import { Icon } from '../src/components/Icon';
import { TopBar } from '../src/components/TopBar';
import { formatCoords, locale, t } from '../src/i18n';
import { createUserLocationElement } from '../src/map/mapMarkers';
import { useClickOutside } from '../src/state/useClickOutside';
import { useMouse } from '../src/state/useDesktop';
import { useTheme } from '../src/state/useTheme';
import { useZone } from '../src/state/useZone';
import type { CityResult } from '../src/weather/citySearch';
import { isFavorite, loadFavorites, mergeFavorites, saveFavorites, toggleFavorite, type SavedLocation } from '../src/weather/favorites';
import { FieldLayer } from '../src/weather/fieldGl';
import { loadHere, loadHome, saveHere, type Place } from '../src/weather/home';
import { rampOf, rampTexels } from '../src/weather/ramps';
import {
  convertTemp,
  convertWind,
  formatClock,
  formatWeekday,
  KM_PER_MILE,
  loadSettings,
  MAP_STYLES,
  saveSettings,
  usesMiles,
  windUnitLabel,
  type UserSettings,
} from '../src/weather/units';
import {
  buildReturnCorridor,
  evaluateTripCorridor,
  fetchTripCorridors,
  fetchTripOverlayField,
  fetchTripOverlayManifest,
  fetchWeekendRankings,
  getTripSources,
  hazardLevelLabel,
  hazardReasonLabel,
  scanDepartureWindows,
  tripToGeoJson,
  type DepartureSlot,
  type TripCorridor,
  type TripGfsManifest,
  type TripOverlayKind,
  type TripPlan,
  type WeekendCandidate,
} from './data/client';
import { setTripLanguage, trt, useTripLanguage } from './i18n';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

type DrawerKind = 'none' | 'settings' | 'saved';
type CardTab = 'route' | 'weekend';
type TimeMode = 'depart' | 'arrive';

const MAX_DEPART_HOURS = 48;
const RETURN_STAYS = [0, 24, 48, 72] as const;

function createTripPinElement(letter: 'A' | 'B'): HTMLDivElement {
  const el = document.createElement('div');
  el.className = `trip-pin ${letter === 'A' ? 'trip-pin-a' : 'trip-pin-b'}`;
  el.textContent = letter;
  el.setAttribute('aria-hidden', 'true');
  return el;
}

function parseTripHash(): {
  origin?: { lat: number; lon: number };
  dest?: { lat: number; lon: number };
  departHours?: number;
} {
  const parts = window.location.hash.replace(/^#/, '').split(',').map(Number);
  const validCoord = (lat: number, lon: number) =>
    Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180;
  const out: { origin?: { lat: number; lon: number }; dest?: { lat: number; lon: number }; departHours?: number } = {};
  if (parts.length >= 2 && validCoord(parts[0], parts[1])) {
    out.origin = { lat: parts[0], lon: parts[1] };
  }
  if (parts.length >= 4 && validCoord(parts[2], parts[3])) {
    out.dest = { lat: parts[2], lon: parts[3] };
  }
  if (parts.length >= 5 && Number.isFinite(parts[4])) {
    out.departHours = Math.max(0, Math.min(MAX_DEPART_HOURS, Math.round(parts[4])));
  }
  return out;
}

function formatDuration(hours: number): string {
  const mins = Math.max(1, Math.round(hours * 60));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? (m > 0 ? trt('durHM', { h, m }) : trt('durH', { h })) : trt('durM', { m });
}

export function TripApp() {
  const lang = useTripLanguage();
  const init = useRef(parseTripHash());
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const theme = useTheme(settings.theme);
  const mouse = useMouse();

  const [favorites, setFavorites] = useState<SavedLocation[]>(() => loadFavorites());
  const [here, setHere] = useState<Place | null>(() => loadHere());
  const [origin, setOrigin] = useState<Place>(() =>
    init.current.origin
      ? { ...init.current.origin, label: formatCoords(init.current.origin.lat, init.current.origin.lon) }
      : loadHome() ?? { lat: 40.7128, lon: -74.006, label: 'New York' },
  );
  const [dest, setDest] = useState<Place>(() =>
    init.current.dest
      ? { ...init.current.dest, label: formatCoords(init.current.dest.lat, init.current.dest.lon) }
      : { lat: 42.3601, lon: -71.0589, label: 'Boston' },
  );
  const [pickTarget, setPickTarget] = useState<'origin' | 'dest'>('dest');
  const [cardTab, setCardTab] = useState<CardTab>('route');
  const [timeMode, setTimeMode] = useState<TimeMode>('depart');
  const [departHours, setDepartHours] = useState(() => init.current.departHours ?? 0);
  const [corridors, setCorridors] = useState<TripCorridor[]>([]);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState(0);
  const [selectedStopIdx, setSelectedStopIdx] = useState<number | null>(null);
  const [returnStayHours, setReturnStayHours] = useState<number>(0);
  const [viewingReturn, setViewingReturn] = useState(false);
  const [overlay, setOverlay] = useState<TripOverlayKind>('none');
  const [gfsManifest, setGfsManifest] = useState<TripGfsManifest | null>(null);

  const [weekendList, setWeekendList] = useState<WeekendCandidate[]>([]);
  const [weekendLoading, setWeekendLoading] = useState(false);

  const [loading, setLoading] = useState(false);
  const [bestAdvice, setBestAdvice] = useState<{ daytimeOnly: boolean; slot: DepartureSlot } | null>(null);
  const [drawer, setDrawer] = useState<DrawerKind>('none');
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);
  const [anchorNowMs] = useState(() => Date.now());

  const { zone: originZone } = useZone(origin);
  const { zone: destZone } = useZone(dest);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const originPinRef = useRef<maplibregl.Marker | null>(null);
  const destPinRef = useRef<maplibregl.Marker | null>(null);
  const userRef = useRef<maplibregl.Marker | null>(null);
  const fieldRef = useRef<FieldLayer>(new FieldLayer('ttrip-wx-field'));
  const pickTargetRef = useRef<'origin' | 'dest'>(pickTarget);
  const themeRef = useRef(theme);
  pickTargetRef.current = pickTarget;

  useClickOutside(drawer !== 'none', () => setDrawer('none'));

  const baseCorridor = corridors[selectedRouteIdx] ?? corridors[0] ?? null;

  const activeCorridor = useMemo(() => {
    if (!baseCorridor) return null;
    return viewingReturn && returnStayHours > 0 ? buildReturnCorridor(baseCorridor) : baseCorridor;
  }, [baseCorridor, viewingReturn, returnStayHours]);

  // Effective departure offset accounts for Arrive-by mode and Return leg offset
  const effectiveDepartHours = useMemo(() => {
    if (!activeCorridor) return departHours;
    if (viewingReturn && returnStayHours > 0) {
      return departHours + returnStayHours;
    }
    if (timeMode === 'arrive') {
      return Math.max(0, departHours - activeCorridor.durationHours);
    }
    return departHours;
  }, [activeCorridor, departHours, timeMode, viewingReturn, returnStayHours]);

  const allPlans: TripPlan[] = useMemo(() => {
    if (!corridors.length) return [];
    return corridors.map((c) => {
      const target = viewingReturn && returnStayHours > 0 ? buildReturnCorridor(c) : c;
      const offset =
        viewingReturn && returnStayHours > 0
          ? departHours + returnStayHours
          : timeMode === 'arrive'
            ? Math.max(0, departHours - target.durationHours)
            : departHours;
      return evaluateTripCorridor(target, offset, anchorNowMs);
    });
  }, [corridors, departHours, timeMode, viewingReturn, returnStayHours, anchorNowMs]);

  const plan: TripPlan | null = allPlans[selectedRouteIdx] ?? allPlans[0] ?? null;

  const returnSummaryPlan: TripPlan | null = useMemo(() => {
    if (!baseCorridor || returnStayHours <= 0) return null;
    const retCorridor = buildReturnCorridor(baseCorridor);
    return evaluateTripCorridor(retCorridor, departHours + returnStayHours, anchorNowMs);
  }, [baseCorridor, returnStayHours, departHours, anchorNowMs]);

  const departureSlots: DepartureSlot[] = useMemo(() => {
    if (!activeCorridor) return [];
    return scanDepartureWindows(activeCorridor, MAX_DEPART_HOURS + 1, 1, anchorNowMs);
  }, [activeCorridor, anchorNowMs]);

  const planRef = useRef<TripPlan | null>(plan);
  const allPlansRef = useRef<TripPlan[]>(allPlans);
  const selectedStopRef = useRef<number | null>(selectedStopIdx);
  planRef.current = plan;
  allPlansRef.current = allPlans;
  selectedStopRef.current = selectedStopIdx;

  useEffect(() => {
    const hash = `#${origin.lat.toFixed(2)},${origin.lon.toFixed(2)},${dest.lat.toFixed(2)},${dest.lon.toFixed(2)},${departHours}`;
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [origin, dest, departHours]);

  // Fetch route corridors + batched Open-Meteo data when A/B change
  useEffect(() => {
    let live = true;
    setLoading(true);
    setBestAdvice(null);
    setSelectedStopIdx(null);
    setSelectedRouteIdx(0);
    setViewingReturn(false);
    fetchTripCorridors(origin, dest)
      .then((res) => {
        if (live) setCorridors(res);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [origin, dest]);

  // Fetch GFS manifest lazily when user enables an overlay
  useEffect(() => {
    if (overlay === 'none' || gfsManifest) return;
    let live = true;
    fetchTripOverlayManifest().then((m) => {
      if (live && m) setGfsManifest(m);
    });
    return () => {
      live = false;
    };
  }, [overlay, gfsManifest]);

  // Update WebGL weather overlay field synced to trip midpoint time
  useEffect(() => {
    if (!mapInstance) return;
    if (overlay === 'none') {
      fieldRef.current.setOpacity(0);
      mapInstance.triggerRepaint();
      return;
    }
    if (!gfsManifest) return;
    const midMs = plan ? (plan.departMs + plan.arriveMs) / 2 : anchorNowMs + effectiveDepartHours * 3600e3;
    let live = true;
    fetchTripOverlayField(gfsManifest, overlay, midMs).then((res) => {
      if (!live || !res) return;
      fieldRef.current.setRamp(rampTexels(rampOf(overlay)));
      fieldRef.current.setField(res.grid, res.fields);
      fieldRef.current.setOpacity(Math.min(0.65, settings.opacity));
      mapInstance.triggerRepaint();
    });
    return () => {
      live = false;
    };
  }, [overlay, gfsManifest, mapInstance, plan, anchorNowMs, effectiveDepartHours, settings.opacity]);

  // Weekend Destination Finder when switching to Weekend tab
  useEffect(() => {
    if (cardTab !== 'weekend') return;
    if (!favorites.length) {
      setWeekendList([]);
      return;
    }
    let live = true;
    setWeekendLoading(true);
    fetchWeekendRankings(origin, favorites, anchorNowMs)
      .then((res) => {
        if (live) setWeekendList(res);
      })
      .finally(() => {
        if (live) setWeekendLoading(false);
      });
    return () => {
      live = false;
    };
  }, [cardTab, favorites, origin, anchorNowMs]);

  const handleOptimizeDeparture = useCallback(
    (daytimeOnly: boolean) => {
      if (!departureSlots.length) return;
      const filtered = daytimeOnly
        ? departureSlots.filter((s) => {
            const h = Number(
              new Intl.DateTimeFormat('en-US', {
                hour: 'numeric',
                hourCycle: 'h23',
                timeZone: originZone,
              }).format(s.departMs),
            );
            return h >= 6 && h <= 20;
          })
        : departureSlots;
      const pool = filtered.length ? filtered : departureSlots;
      const best = [...pool].sort((a, b) => a.score - b.score || a.offsetHours - b.offsetHours)[0];
      if (!best) return;
      setTimeMode('depart');
      setViewingReturn(false);
      setDepartHours(best.offsetHours);
      setBestAdvice({ daytimeOnly, slot: best });
    },
    [departureSlots, originZone],
  );

  // Initialize MapLibre map
  useEffect(() => {
    const el = mapElRef.current;
    if (!el) return;
    const map = new maplibregl.Map({
      container: el,
      style: MAP_STYLES[theme].url,
      center: [(origin.lon + dest.lon) / 2, (origin.lat + dest.lat) / 2],
      zoom: 5.2,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

    const attach = () => {
      if (!map.getLayer(fieldRef.current.id)) {
        const firstSymbol = map.getStyle()?.layers?.find((l) => l.type === 'symbol')?.id;
        map.addLayer(fieldRef.current, firstSymbol);
      }
      if (!map.getSource('ttrip-route')) {
        map.addSource('ttrip-route', {
          type: 'geojson',
          data: tripToGeoJson(planRef.current, allPlansRef.current, selectedStopRef.current),
        });
        map.addLayer({
          id: 'ttrip-alt-line',
          type: 'line',
          source: 'ttrip-route',
          filter: ['==', ['get', 'kind'], 'alt-route'],
          paint: {
            'line-color': '#94a3b8',
            'line-width': 3.5,
            'line-opacity': 0.5,
            'line-dasharray': [2, 1.5],
          },
        });
        map.addLayer({
          id: 'ttrip-line-casing',
          type: 'line',
          source: 'ttrip-route',
          filter: ['==', ['get', 'kind'], 'route'],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#0f172a',
            'line-width': ['case', ['==', ['get', 'highlighted'], true], 9, 7],
            'line-opacity': 0.35,
          },
        });
        map.addLayer({
          id: 'ttrip-line',
          type: 'line',
          source: 'ttrip-route',
          filter: ['==', ['get', 'kind'], 'route'],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['match', ['get', 'hazard'], 'severe', '#ef4444', 'caution', '#f59e0b', '#14b8a6'],
            'line-width': ['case', ['==', ['get', 'highlighted'], true], 6.5, 4.5],
            'line-opacity': 0.94,
          },
        });
        map.addLayer({
          id: 'ttrip-stops',
          type: 'circle',
          source: 'ttrip-route',
          filter: ['==', ['get', 'kind'], 'stop'],
          paint: {
            'circle-radius': ['case', ['==', ['get', 'selected'], true], 8.5, 6],
            'circle-color': ['match', ['get', 'hazard'], 'severe', '#ef4444', 'caution', '#f59e0b', '#14b8a6'],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': ['case', ['==', ['get', 'selected'], true], 2.8, 1.8],
          },
        });
      }
    };
    map.on('load', attach);
    map.on('style.load', attach);
    map.on('click', (e) => {
      if (map.getLayer('ttrip-stops')) {
        const stopHits = map.queryRenderedFeatures(e.point, { layers: ['ttrip-stops'] });
        const idx = stopHits[0]?.properties?.index;
        if (typeof idx === 'number') {
          setSelectedStopIdx((prev) => (prev === idx ? null : idx));
          return;
        }
      }
      if (map.getLayer('ttrip-alt-line')) {
        const altHits = map.queryRenderedFeatures(e.point, { layers: ['ttrip-alt-line'] });
        const rId = altHits[0]?.properties?.routeId;
        if (typeof rId === 'number') {
          setSelectedRouteIdx(rId);
          setSelectedStopIdx(null);
          return;
        }
      }
      const lon = ((e.lngLat.lng + 540) % 360) - 180;
      const lat = Math.max(-85, Math.min(85, e.lngLat.lat));
      const next: Place = { lat, lon, label: formatCoords(lat, lon) };
      if (pickTargetRef.current === 'origin') setOrigin(next);
      else setDest(next);
    });
    setMapInstance(map);
    return () => {
      originPinRef.current?.remove();
      destPinRef.current?.remove();
      userRef.current?.remove();
      map.remove();
      setMapInstance(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mapInstance || themeRef.current === theme) return;
    themeRef.current = theme;
    mapInstance.setStyle(MAP_STYLES[theme].url);
  }, [mapInstance, theme]);

  useEffect(() => {
    if (!mapInstance) return;
    const src = mapInstance.getSource('ttrip-route') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(tripToGeoJson(plan, allPlans, selectedStopIdx));
  }, [mapInstance, plan, allPlans, selectedStopIdx]);

  // Auto-fit bounds when a new corridor loads
  useEffect(() => {
    if (!mapInstance || !baseCorridor || baseCorridor.geometry.length < 2) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const pt of baseCorridor.geometry) bounds.extend(pt);
    bounds.extend([origin.lon, origin.lat]);
    bounds.extend([dest.lon, dest.lat]);
    const isWide = window.innerWidth >= 900;
    mapInstance.fitBounds(bounds, {
      padding: { top: 84, bottom: 130, left: isWide ? 390 : 40, right: 80 },
      maxZoom: 11,
      duration: 650,
    });
  }, [mapInstance, baseCorridor, origin.lon, origin.lat, dest.lon, dest.lat]);

  // Distinct A and B markers
  useEffect(() => {
    if (!mapInstance) return;
    if (!originPinRef.current) {
      originPinRef.current = new maplibregl.Marker({ element: createTripPinElement('A'), anchor: 'center' })
        .setLngLat([origin.lon, origin.lat])
        .addTo(mapInstance);
    } else {
      originPinRef.current.setLngLat([origin.lon, origin.lat]);
    }
    if (!destPinRef.current) {
      destPinRef.current = new maplibregl.Marker({ element: createTripPinElement('B'), anchor: 'center' })
        .setLngLat([dest.lon, dest.lat])
        .addTo(mapInstance);
    } else {
      destPinRef.current.setLngLat([dest.lon, dest.lat]);
    }
  }, [mapInstance, origin, dest]);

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

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      if (patch.language && patch.language !== prev.language) setTripLanguage(patch.language).catch(() => {});
      return next;
    });
  }, []);

  const handlePickCity = useCallback(
    (city: CityResult) => {
      const next: Place = { lat: city.lat, lon: city.lon, label: city.name, subtitle: city.subtitle };
      if (pickTarget === 'origin') setOrigin(next);
      else setDest(next);
      setCardTab('route');
    },
    [pickTarget],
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
      setOrigin(next);
    });
  }, []);

  const miles = usesMiles(settings);
  const fmtTemp = (c: number | null) =>
    c === null || !Number.isFinite(c) ? '—' : `${Math.round(convertTemp(c, settings.temp))}°${settings.temp}`;
  const fmtDist = (km: number) =>
    miles ? trt('unitMi', { v: Math.round(km / KM_PER_MILE) }) : trt('unitKm', { v: Math.round(km) });
  const fmtWindKmh = (kmh: number | null) => {
    if (kmh === null || !Number.isFinite(kmh)) return '—';
    const ms = kmh / 3.6;
    return `${Math.round(convertWind(ms, settings.wind))} ${windUnitLabel(settings.wind)}`;
  };
  const fmtVis = (m: number | null) => {
    if (m === null || !Number.isFinite(m)) return null;
    const km = m / 1000;
    if (km >= 10) return null;
    return miles ? trt('unitMi', { v: (km / KM_PER_MILE).toFixed(1) }) : trt('unitKm', { v: km.toFixed(1) });
  };

  const hazardCells = useMemo(
    () => [
      { label: trt('hazard.clear'), colour: '#14b8a6', ink: '#0f172a' },
      { label: trt('hazard.caution'), colour: '#f59e0b', ink: '#0f172a' },
      { label: trt('hazard.severe'), colour: '#ef4444', ink: '#ffffff' },
    ],
    [lang],
  );
  const sources = useMemo(() => getTripSources(), [lang]);

  const formatRouteLabel = (alt: TripPlan) => {
    const base = alt.isFallback ? trt('routeDirect') : alt.routeId === 0 ? trt('routeFastest') : trt('routeAlt', { n: alt.routeId });
    return viewingReturn && returnStayHours > 0 ? trt('routeReturn', { label: base }) : base;
  };

  const bestAdviceText = useMemo(() => {
    if (!bestAdvice) return null;
    const { daytimeOnly, slot } = bestAdvice;
    const hazard = hazardLevelLabel(slot.worstHazard);
    if (slot.offsetHours === 0) {
      return trt(daytimeOnly ? 'adviceDayNow' : 'adviceAnyNow', { hazard, rain: slot.avgRain });
    }
    const clock = formatClock(slot.departMs, settings.hour24, originZone);
    const day = formatWeekday(slot.departMs, originZone);
    return trt(daytimeOnly ? 'adviceDayLater' : 'adviceAnyLater', {
      day,
      clock,
      hours: slot.offsetHours,
      hazard,
      rain: slot.avgRain,
    });
  }, [bestAdvice, settings.hour24, originZone, lang]);

  const formatWeekendSummary = (item: WeekendCandidate) => {
    switch (item.summaryKey) {
      case 'wet':
        return trt('weekendWet');
      case 'breezy':
        return trt('weekendBreezy');
      case 'dry':
        return trt('weekendDryClear');
      case 'fair':
        return trt('weekendMostlyFair');
      default:
        return item.summary;
    }
  };

  const weekendDatesLabel = useMemo(() => {
    const first = weekendList[0];
    if (!first) return trt('savedPlaces');
    if (first.weekendDates?.length) {
      return first.weekendDates
        .map((iso) =>
          new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale(), {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            timeZone: 'UTC',
          }),
        )
        .join(' – ');
    }
    return first.datesLabel;
  }, [weekendList, lang]);

  const activeOriginLabel = viewingReturn && returnStayHours > 0 ? dest.label : origin.label;
  const activeDestLabel = viewingReturn && returnStayHours > 0 ? origin.label : dest.label;
  const activeStartZone = viewingReturn && returnStayHours > 0 ? destZone : originZone;
  const activeEndZone = viewingReturn && returnStayHours > 0 ? originZone : destZone;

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

      <aside className="action-rail" aria-label={t('mapControls')}>
        <button
          type="button"
          className="rail-btn rail-primary"
          onClick={() => {
            setOrigin(dest);
            setDest(origin);
          }}
          title={trt('swapTitle')}
        >
          <Icon name="streamlines" size={20} />
          <span className="rail-sub">{trt('swap')}</span>
        </button>
        <button
          type="button"
          className={`rail-btn ${overlay !== 'none' ? 'rail-on' : ''}`}
          onClick={() => setOverlay((o) => (o === 'none' ? 'precip' : o === 'precip' ? 'wind' : 'none'))}
          title={trt('overlayTitle')}
        >
          <Icon name={overlay === 'wind' ? 'wind' : 'precipitation'} size={20} />
          <span className="rail-sub">{overlay === 'none' ? trt('overlayOff') : overlay === 'precip' ? trt('overlayRain') : trt('overlayWind')}</span>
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

      <aside className="season-card" aria-label={trt('corridorAria')}>
        <div className="season-card-head">
          <div>
            <h2>
              {activeOriginLabel} → {activeDestLabel}
            </h2>
            <div className="season-card-sub">
              {plan
                ? trt('driveSummary', { dist: fmtDist(plan.distanceKm), dur: formatDuration(plan.durationHours) })
                : trt('routing')}
              {plan && (
                <>
                  {' · '}
                  {formatClock(plan.departMs, settings.hour24, activeStartZone)} →{' '}
                  {formatClock(plan.arriveMs, settings.hour24, activeEndZone)}
                </>
              )}
            </div>
            {plan?.isFallback && (
              <div className="trip-badge-row">
                <span className="trip-badge trip-badge-muted">{trt('fallbackNotice')}</span>
              </div>
            )}
          </div>
          <div className="season-card-btns">
            <button
              type="button"
              className="icon-btn"
              title={trt('saveDest')}
              onClick={() => {
                const next = toggleFavorite(favorites, { name: dest.label, subtitle: dest.subtitle, lon: dest.lon, lat: dest.lat });
                setFavorites(next);
                saveFavorites(next);
              }}
            >
              <Icon name="star" size={18} filled={isFavorite(favorites, dest.lon, dest.lat)} />
            </button>
          </div>
        </div>

        <div className="season-chips" role="tablist">
          <button
            type="button"
            className={`season-chip ${cardTab === 'route' && pickTarget === 'origin' ? 'active' : ''}`}
            onClick={() => {
              setCardTab('route');
              setPickTarget('origin');
            }}
          >
            {trt('tabSetA')}
          </button>
          <button
            type="button"
            className={`season-chip ${cardTab === 'route' && pickTarget === 'dest' ? 'active' : ''}`}
            onClick={() => {
              setCardTab('route');
              setPickTarget('dest');
            }}
          >
            {trt('tabSetB')}
          </button>
          <button
            type="button"
            className={`season-chip ${cardTab === 'weekend' ? 'active' : ''}`}
            onClick={() => setCardTab('weekend')}
          >
            {trt('tabWeekend', { count: favorites.length })}
          </button>
        </div>

        {cardTab === 'route' ? (
          <>
            {allPlans.length > 1 && (
              <div className="trip-alt-row" aria-label={trt('altRoutesAria')}>
                {allPlans.map((alt, idx) => (
                  <button
                    key={alt.routeId}
                    type="button"
                    className={`trip-alt-btn ${idx === selectedRouteIdx ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedRouteIdx(idx);
                      setSelectedStopIdx(null);
                    }}
                  >
                    <span>
                      {formatRouteLabel(alt)} · {formatDuration(alt.durationHours)}
                    </span>
                    <span className={`trip-dot trip-dot-${alt.worstHazard}`} />
                  </button>
                ))}
              </div>
            )}

            <div className="season-outlook-box">
              <div className="season-period-meta">
                <strong>{trt('outlookTitle')}</strong>
                <span>
                  {loading
                    ? trt('updating')
                    : plan
                      ? `${hazardLevelLabel(plan.worstHazard).toUpperCase()}${plan.topReason ? ` · ${hazardReasonLabel(plan.topReason)}` : ''}`
                      : '—'}
                </span>
              </div>

              {departureSlots.length > 0 && (
                <>
                  <div className="trip-heatmap" role="list" aria-label={trt('heatmapAria')}>
                    {departureSlots.map((slot) => {
                      const color =
                        slot.worstHazard === 'severe'
                          ? '#ef4444'
                          : slot.worstHazard === 'caution'
                            ? '#f59e0b'
                            : '#14b8a6';
                      const heightPct = Math.max(24, Math.min(100, Math.round((slot.score / 150) * 100)));
                      const isActive = Math.round(effectiveDepartHours) === slot.offsetHours;
                      const label = `${formatWeekday(slot.departMs, activeStartZone)} ${formatClock(slot.departMs, settings.hour24, activeStartZone)} · ${hazardLevelLabel(slot.worstHazard)}${slot.topReason ? ` (${hazardReasonLabel(slot.topReason)})` : ''}`;
                      return (
                        <button
                          key={slot.offsetHours}
                          type="button"
                          className={`trip-heat-cell ${isActive ? 'active' : ''}`}
                          title={label}
                          aria-label={label}
                          style={{ height: `${heightPct}%`, background: color }}
                          onClick={() => {
                            setTimeMode('depart');
                            setViewingReturn(false);
                            setDepartHours(slot.offsetHours);
                          }}
                        />
                      );
                    })}
                  </div>
                  <div className="trip-heat-legend">
                    <span>{trt('now')}</span>
                    <span>{trt('plusHours', { h: 12 })}</span>
                    <span>{trt('plusHours', { h: 24 })}</span>
                    <span>{trt('plusHours', { h: 36 })}</span>
                    <span>{trt('plusHours', { h: 48 })}</span>
                  </div>
                </>
              )}

              {plan && (
                <div className="trip-stop-list">
                  {plan.stops.map((s) => {
                    const isSelected = selectedStopIdx === s.index;
                    const visLabel = fmtVis(s.visibilityM);
                    const legName =
                      s.index === 0
                        ? trt('stopStart')
                        : s.index === plan.stops.length - 1
                          ? trt('stopArrive')
                          : trt('stopLeg', { n: s.index });
                    const stopClock = formatClock(s.etaMs, settings.hour24, s.index === plan.stops.length - 1 ? activeEndZone : activeStartZone);
                    return (
                      <button
                        key={s.index}
                        type="button"
                        className={`trip-stop-row ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedStopIdx(isSelected ? null : s.index);
                          mapInstance?.easeTo({ center: [s.lon, s.lat], duration: 400 });
                        }}
                      >
                        <div className="trip-stop-main">
                          <span className="trip-stop-left">
                            <span className={`trip-dot trip-dot-${s.hazard}`} />
                            <strong>{legName}</strong>
                            <span style={{ color: 'var(--muted)' }}>{stopClock}</span>
                            {s.isDay === false && <span title={trt('nightDriving')}>☾</span>}
                          </span>
                          <strong>
                            {fmtTemp(s.tempC)} · {s.precipProb ?? 0}%
                          </strong>
                        </div>
                        {(s.reasons.length > 0 || isSelected) && (
                          <div className="trip-stop-meta">
                            {s.reasons.map((r) => (
                              <span key={r} className={`trip-badge trip-badge-${s.hazard}`}>
                                {hazardReasonLabel(r)}
                              </span>
                            ))}
                            {s.crosswindKmh !== null && s.crosswindKmh >= 20 && (
                              <span>{trt('metaCrosswind', { wind: fmtWindKmh(s.crosswindKmh) })}</span>
                            )}
                            {s.snowfallCm !== null && s.snowfallCm > 0 && (
                              <span>{trt('metaSnow', { cm: s.snowfallCm.toFixed(1) })}</span>
                            )}
                            {visLabel && <span>{trt('metaVis', { vis: visLabel })}</span>}
                            {isSelected && s.gustKmh !== null && (
                              <span>{trt('metaGust', { wind: fmtWindKmh(s.gustKmh) })}</span>
                            )}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="trip-return-bar">
              <span>{trt('returnLeg')}</span>
              <div className="trip-mode-pills">
                {RETURN_STAYS.map((hrs) => (
                  <button
                    key={hrs}
                    type="button"
                    className={returnStayHours === hrs ? 'active' : ''}
                    onClick={() => {
                      setReturnStayHours(hrs);
                      if (hrs === 0) setViewingReturn(false);
                    }}
                  >
                    {hrs === 0 ? trt('returnOff') : trt('plusHours', { h: hrs })}
                  </button>
                ))}
              </div>
              {returnSummaryPlan && (
                <button
                  type="button"
                  className="trip-weekend-btn"
                  onClick={() => setViewingReturn((v) => !v)}
                >
                  <span className={`trip-dot trip-dot-${returnSummaryPlan.worstHazard}`} style={{ display: 'inline-block', marginRight: 5 }} />
                  {viewingReturn ? trt('viewOutbound') : trt('viewReturn')}
                </button>
              )}
            </div>

            <div className="season-card-toggles" style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="season-timeline-toggle"
                style={{ flex: 1 }}
                disabled={!departureSlots.length}
                onClick={() => handleOptimizeDeparture(true)}
              >
                {trt('bestDaytime')}
              </button>
              <button
                type="button"
                className="season-timeline-toggle"
                style={{ flex: 1 }}
                disabled={!departureSlots.length}
                onClick={() => handleOptimizeDeparture(false)}
              >
                {trt('bestAnyHour')}
              </button>
            </div>
            {bestAdviceText && <p className="season-note">{bestAdviceText}</p>}
          </>
        ) : (
          <div className="season-outlook-box">
            <div className="season-period-meta">
              <strong>{trt('weekendTitle')}</strong>
              <span>{weekendLoading ? trt('weekendRanking') : weekendDatesLabel}</span>
            </div>
            {!favorites.length ? (
              <p className="season-note">{trt('weekendEmpty')}</p>
            ) : (
              <div className="trip-weekend-list">
                {weekendList.map((item) => {
                  const badgeBg =
                    item.weekendScore >= 75 ? '#14b8a6' : item.weekendScore >= 50 ? '#f59e0b' : '#ef4444';
                  return (
                    <div key={`${item.place.lat},${item.place.lon}`} className="trip-weekend-item">
                      <div className="trip-weekend-head">
                        <div>
                          <strong>{item.place.name}</strong>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                            {fmtDist(item.distanceKm)} · ~{formatDuration(item.driveHours)} · {formatWeekendSummary(item)}
                          </div>
                        </div>
                        <span className="trip-weekend-score" style={{ background: badgeBg }}>
                          {item.weekendScore}/100
                        </span>
                      </div>
                      <div className="trip-stop-meta">
                        <span>
                          {fmtTemp(item.minTempC)} – {fmtTemp(item.maxTempC)}
                        </span>
                        <span>{trt('weekendRain', { pct: item.maxPrecipProb ?? 0 })}</span>
                        {item.maxGustKmh !== null && <span>{trt('metaGust', { wind: fmtWindKmh(item.maxGustKmh) })}</span>}
                      </div>
                      <button
                        type="button"
                        className="trip-weekend-btn"
                        onClick={() => {
                          setDest({
                            lat: item.place.lat,
                            lon: item.place.lon,
                            label: item.place.name,
                            subtitle: item.place.subtitle,
                          });
                          setCardTab('route');
                        }}
                      >
                        {trt('planDrive')}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </aside>

      <SisterScale title={trt('scaleTitle')} description={trt('scaleDesc')} cells={hazardCells} />

      <section className="season-dock" aria-label={trt('dockAria')}>
        <div className="trip-dock-head">
          <div className="season-period-label">
            <span>
              {viewingReturn && returnStayHours > 0
                ? trt('dockReturn', { h: departHours + returnStayHours })
                : timeMode === 'arrive'
                  ? trt('dockArriveIn', { h: departHours })
                  : departHours === 0
                    ? trt('dockLeaveNow')
                    : trt('dockLeaveIn', { h: departHours })}
            </span>
            <small>
              {plan
                ? `${formatWeekday(plan.departMs, activeStartZone)} ${formatClock(plan.departMs, settings.hour24, activeStartZone)} → ${formatClock(plan.arriveMs, settings.hour24, activeEndZone)}`
                : trt('dockFallback')}
            </small>
          </div>
          <div className="trip-mode-pills">
            <button
              type="button"
              className={timeMode === 'depart' ? 'active' : ''}
              onClick={() => setTimeMode('depart')}
            >
              {trt('modeDepart')}
            </button>
            <button
              type="button"
              className={timeMode === 'arrive' ? 'active' : ''}
              onClick={() => {
                setTimeMode('arrive');
                if (activeCorridor && departHours < Math.ceil(activeCorridor.durationHours)) {
                  setDepartHours(Math.min(MAX_DEPART_HOURS, Math.ceil(activeCorridor.durationHours)));
                }
              }}
            >
              {trt('modeArriveBy')}
            </button>
          </div>
        </div>
        <div className="season-slider-row">
          <input
            type="range"
            className="season-slider"
            min={0}
            max={MAX_DEPART_HOURS}
            step={1}
            value={departHours}
            onChange={(e) => setDepartHours(Number(e.target.value))}
            aria-label={trt('sliderAria')}
          />
        </div>
      </section>

      <SisterSavedDrawer
        open={drawer === 'saved'}
        favorites={favorites}
        onSelect={(loc) => {
          const next: Place = { lat: loc.lat, lon: loc.lon, label: loc.name, subtitle: loc.subtitle };
          if (pickTarget === 'origin') setOrigin(next);
          else setDest(next);
          setCardTab('route');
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
        appId="trip"
        appName={trt('title')}
        subtitle={trt('subtitle')}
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
