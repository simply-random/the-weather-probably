import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SisterSavedDrawer, SisterScale, SisterSettingsDrawer } from '../shared/SisterDrawerParts';
import { Icon } from '../src/components/Icon';
import { TopBar } from '../src/components/TopBar';
import { formatCoords, setLanguage, t } from '../src/i18n';
import { createPlacePinElement, createUserLocationElement } from '../src/map/mapMarkers';
import { useClickOutside } from '../src/state/useClickOutside';
import { useMouse } from '../src/state/useDesktop';
import { useTheme } from '../src/state/useTheme';
import type { CityResult } from '../src/weather/citySearch';
import { isFavorite, loadFavorites, mergeFavorites, saveFavorites, toggleFavorite, type SavedLocation } from '../src/weather/favorites';
import { loadHere, loadHome, saveHere, type Place } from '../src/weather/home';
import { loadSettings, MAP_STYLES, saveSettings, type UserSettings } from '../src/weather/units';
import {
  evaluateTripCorridor,
  fetchTripCorridor,
  TRIP_SOURCES,
  tripToGeoJson,
  type TripCorridor,
  type TripPlan,
} from './data/client';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

type DrawerKind = 'none' | 'settings' | 'saved';

const DEPART_OFFSETS = [0, 3, 6, 12, 24, 48] as const;

const HAZARD_CELLS = [
  { label: 'Clear', colour: '#14b8a6', ink: '#0f172a' },
  { label: 'Caution', colour: '#f59e0b', ink: '#0f172a' },
  { label: 'Severe', colour: '#ef4444', ink: '#ffffff' },
];

function parseTripHash(): {
  origin?: { lat: number; lon: number };
  dest?: { lat: number; lon: number };
  departIdx?: number;
} {
  const parts = window.location.hash.replace(/^#/, '').split(',').map(Number);
  const validCoord = (lat: number, lon: number) =>
    Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180;
  const out: { origin?: { lat: number; lon: number }; dest?: { lat: number; lon: number }; departIdx?: number } = {};
  if (parts.length >= 2 && validCoord(parts[0], parts[1])) {
    out.origin = { lat: parts[0], lon: parts[1] };
  }
  if (parts.length >= 4 && validCoord(parts[2], parts[3])) {
    out.dest = { lat: parts[2], lon: parts[3] };
  }
  if (parts.length >= 5 && Number.isFinite(parts[4])) {
    const idx = DEPART_OFFSETS.indexOf(parts[4] as (typeof DEPART_OFFSETS)[number]);
    if (idx >= 0) out.departIdx = idx;
  }
  return out;
}

export function TripApp() {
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
  const [departIdx, setDepartIdx] = useState(() => init.current.departIdx ?? 0);
  const [corridor, setCorridor] = useState<TripCorridor | null>(null);
  const [loading, setLoading] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [bestAdvice, setBestAdvice] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<DrawerKind>('none');
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const originPinRef = useRef<maplibregl.Marker | null>(null);
  const destPinRef = useRef<maplibregl.Marker | null>(null);
  const userRef = useRef<maplibregl.Marker | null>(null);
  const pickTargetRef = useRef<'origin' | 'dest'>(pickTarget);
  const themeRef = useRef(theme);
  pickTargetRef.current = pickTarget;

  useClickOutside(drawer !== 'none', () => setDrawer('none'));

  const departHours = DEPART_OFFSETS[departIdx] ?? 0;
  const plan: TripPlan | null = useMemo(
    () => (corridor ? evaluateTripCorridor(corridor, departHours) : null),
    [corridor, departHours],
  );
  const planRef = useRef<TripPlan | null>(plan);
  planRef.current = plan;

  useEffect(() => {
    const hash = `#${origin.lat.toFixed(2)},${origin.lon.toFixed(2)},${dest.lat.toFixed(2)},${dest.lon.toFixed(2)},${departHours}`;
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [origin, dest, departHours]);

  const handleOptimizeDeparture = useCallback(async () => {
    setOptimizing(true);
    try {
      const activeCorridor = corridor ?? (await fetchTripCorridor(origin, dest));
      if (!corridor) setCorridor(activeCorridor);
      const nowMs = Date.now();
      const results = DEPART_OFFSETS.map((hrs, idx) => {
        const p = evaluateTripCorridor(activeCorridor, hrs, nowMs);
        const avgRain = p.stops.reduce((s, x) => s + (x.precipProb ?? 0), 0) / Math.max(1, p.stops.length);
        const penalty = p.worstHazard === 'severe' ? 200 : p.worstHazard === 'caution' ? 60 : 0;
        return { idx, hrs, score: penalty + avgRain, worst: p.worstHazard, avgRain: Math.round(avgRain) };
      });
      results.sort((a, b) => a.score - b.score);
      const best = results[0];
      if (best) {
        setDepartIdx(best.idx);
        setBestAdvice(
          best.hrs === 0
            ? `Best window: Leave Now (${best.worst}, avg ${best.avgRain}% rain)`
            : `Best window: Leave in +${best.hrs}h (${best.worst}, avg ${best.avgRain}% rain)`,
        );
      }
    } finally {
      setOptimizing(false);
    }
  }, [corridor, origin, dest]);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setBestAdvice(null);
    fetchTripCorridor(origin, dest)
      .then((res) => {
        if (live) setCorridor(res);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [origin, dest]);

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
      if (!map.getSource('ttrip-route')) {
        map.addSource('ttrip-route', { type: 'geojson', data: tripToGeoJson(planRef.current) });
        map.addLayer({
          id: 'ttrip-line',
          type: 'line',
          source: 'ttrip-route',
          filter: ['==', ['get', 'kind'], 'route'],
          paint: {
            'line-color': ['match', ['get', 'hazard'], 'severe', '#ef4444', 'caution', '#f59e0b', '#14b8a6'],
            'line-width': 4.5,
            'line-opacity': 0.9,
          },
        });
        map.addLayer({
          id: 'ttrip-stops',
          type: 'circle',
          source: 'ttrip-route',
          filter: ['==', ['get', 'kind'], 'stop'],
          paint: {
            'circle-radius': 6.5,
            'circle-color': ['match', ['get', 'hazard'], 'severe', '#ef4444', 'caution', '#f59e0b', '#14b8a6'],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 2,
          },
        });
      }
    };
    map.on('load', attach);
    map.on('style.load', attach);
    map.on('click', (e) => {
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
    if (src) src.setData(tripToGeoJson(plan));
  }, [mapInstance, plan]);

  useEffect(() => {
    if (!mapInstance) return;
    if (!originPinRef.current) {
      originPinRef.current = new maplibregl.Marker({ element: createPlacePinElement(), anchor: 'bottom' })
        .setLngLat([origin.lon, origin.lat])
        .addTo(mapInstance);
    } else {
      originPinRef.current.setLngLat([origin.lon, origin.lat]);
    }
    if (!destPinRef.current) {
      destPinRef.current = new maplibregl.Marker({ element: createPlacePinElement(), anchor: 'bottom' })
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
      if (patch.language && patch.language !== prev.language) setLanguage(patch.language).catch(() => {});
      return next;
    });
  }, []);

  const handlePickCity = useCallback(
    (city: CityResult) => {
      const next: Place = { lat: city.lat, lon: city.lon, label: city.name, subtitle: city.subtitle };
      if (pickTarget === 'origin') setOrigin(next);
      else setDest(next);
      mapInstance?.easeTo({ center: [city.lon, city.lat], zoom: 5.2, duration: 600 });
    },
    [pickTarget, mapInstance],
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
      mapInstance?.easeTo({ center: [next.lon, next.lat], zoom: 5.5, duration: 600 });
    });
  }, [mapInstance]);

  const fmtTemp = (c: number | null) =>
    c === null || !Number.isFinite(c) ? '—' : settings.temp === 'F' ? `${Math.round(c * 1.8 + 32)}°F` : `${Math.round(c)}°C`;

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
          title="Swap start and destination"
        >
          <Icon name="streamlines" size={20} />
          <span className="rail-sub">Swap</span>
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

      <aside className="season-card" aria-label="Trip weather corridor">
        <div className="season-card-head">
          <div>
            <h2>
              {origin.label} → {dest.label}
            </h2>
            <div className="season-card-sub">
              {plan ? `${Math.round(plan.distanceKm)} km · ${plan.durationHours.toFixed(1)} hr drive` : 'Routing…'}
            </div>
          </div>
          <div className="season-card-btns">
            <button
              type="button"
              className="icon-btn"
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
            className={`season-chip ${pickTarget === 'origin' ? 'active' : ''}`}
            onClick={() => setPickTarget('origin')}
          >
            Set Start (A)
          </button>
          <button
            type="button"
            className={`season-chip ${pickTarget === 'dest' ? 'active' : ''}`}
            onClick={() => setPickTarget('dest')}
          >
            Set End (B)
          </button>
        </div>

        <div className="season-outlook-box">
          <div className="season-period-meta">
            <strong>Corridor Weather</strong>
            <span>{loading ? 'Updating…' : `Worst: ${plan?.worstHazard.toUpperCase() ?? '—'}`}</span>
          </div>
          {plan && (
            <>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 38, marginBottom: 4 }}>
                {plan.stops.map((s) => (
                  <div
                    key={s.index}
                    title={`+${s.etaHours.toFixed(1)}h: ${fmtTemp(s.tempC)}, ${s.precipProb ?? 0}% rain`}
                    style={{
                      flex: 1,
                      height: `${Math.max(14, s.precipProb ?? 10)}%`,
                      borderRadius: 4,
                      background: s.hazard === 'severe' ? '#ef4444' : s.hazard === 'caution' ? '#f59e0b' : '#14b8a6',
                    }}
                  />
                ))}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {plan.stops.map((s) => (
                  <div key={s.index} className="sister-pill-bar">
                    <span>
                      {s.index === 0 ? 'Start' : s.index === plan.stops.length - 1 ? 'Arrive' : `Leg ${s.index}`} (+
                      {s.etaHours.toFixed(1)}h)
                    </span>
                    <strong>
                      {fmtTemp(s.tempC)} · {s.precipProb ?? 0}% rain
                    </strong>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="season-card-toggles">
          <button
            type="button"
            className="season-timeline-toggle"
            disabled={optimizing}
            onClick={() => void handleOptimizeDeparture()}
          >
            {optimizing ? 'Scanning next 48h…' : 'Find best departure time'}
          </button>
        </div>
        {bestAdvice && <p className="season-note">{bestAdvice}</p>}
      </aside>

      <SisterScale title="Road" description="Driving weather hazard" cells={HAZARD_CELLS} />

      <section className="season-dock" aria-label="Departure time offset">
        <div className="season-slider-row">
          <div className="season-period-label">
            <span>{departHours === 0 ? 'Leave Now' : `Leave in +${departHours}h`}</span>
            <small>Time-shifted weather at arrival time</small>
          </div>
          <input
            type="range"
            className="season-slider"
            min={0}
            max={DEPART_OFFSETS.length - 1}
            step={1}
            value={departIdx}
            onChange={(e) => setDepartIdx(Number(e.target.value))}
            aria-label="Departure offset"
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
          mapInstance?.easeTo({ center: [loc.lon, loc.lat], zoom: 5.2, duration: 600 });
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
        appName="The Trip, Probably"
        subtitle="Route & Weekend Weather"
        settings={settings}
        showShortcuts={mouse}
        shortcuts={[{ keys: ['Esc'], label: t('close') }]}
        sources={TRIP_SOURCES}
        onUpdate={updateSettings}
        onClose={() => setDrawer('none')}
      />
    </div>
  );
}
