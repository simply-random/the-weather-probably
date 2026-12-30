import type { FeatureCollection } from 'geojson';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SisterSavedDrawer, SisterScale, SisterSettingsDrawer } from '../shared/SisterDrawerParts';
import { HoverReadout } from '../src/components/HoverReadout';
import { Icon } from '../src/components/Icon';
import { TopBar } from '../src/components/TopBar';
import { formatCoords, setLanguage, t } from '../src/i18n';
import { createPlacePinElement, createUserLocationElement } from '../src/map/mapMarkers';
import { useClickOutside } from '../src/state/useClickOutside';
import { useMouse } from '../src/state/useDesktop';
import { useTheme } from '../src/state/useTheme';
import type { CityResult } from '../src/weather/citySearch';
import { isFavorite, loadFavorites, mergeFavorites, saveFavorites, toggleFavorite, type SavedLocation } from '../src/weather/favorites';
import { nearestHourIndex, sampleField, validTime } from '../src/weather/fieldData';
import { FieldLayer } from '../src/weather/fieldGl';
import { loadHere, loadHome, saveHere, saveHome, type Place } from '../src/weather/home';
import type { WeatherGrid } from '../src/weather/types';
import { loadSettings, MAP_STYLES, saveSettings, type UserSettings } from '../src/weather/units';
import {
  aeroHours,
  AIR_RAMPS,
  AIR_SOURCES,
  aqiCategory,
  fetchActiveFires,
  fetchAeroField,
  fetchAeroManifest,
  fetchAirPoint,
  nearestIsoIndex,
  type AeroManifest,
  type AirLayer,
  type AirPointForecast,
} from './data/client';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

type DrawerKind = 'none' | 'layers' | 'settings' | 'saved';

const PM25_CELLS = [
  { label: '0', colour: 'rgba(148,163,184,0.32)', ink: 'var(--text)' },
  { label: '12', colour: '#22c55e', ink: '#0f172a' },
  { label: '35', colour: '#eab308', ink: '#0f172a' },
  { label: '55', colour: '#f97316', ink: '#0f172a' },
  { label: '150', colour: '#ef4444', ink: '#ffffff' },
  { label: '180+', colour: '#a855f7', ink: '#ffffff' },
];

function parseAirHash(): { lat?: number; lon?: number; layer?: AirLayer } {
  const parts = window.location.hash.replace(/^#/, '').split(',');
  const lat = Number(parts[0]);
  const lon = Number(parts[1]);
  const lay = parts[2] as AirLayer | undefined;
  return {
    ...(Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? { lat, lon } : {}),
    ...(lay === 'pm25' || lay === 'pm10' || lay === 'dust' ? { layer: lay } : {}),
  };
}

export function AirApp() {
  const init = useRef(parseAirHash());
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
  const [layer, setLayer] = useState<AirLayer>(() => init.current.layer ?? 'pm25');
  const [showFires, setShowFires] = useState(true);
  const [drawer, setDrawer] = useState<DrawerKind>('none');
  const [manifest, setManifest] = useState<AeroManifest | null>(null);
  const [fires, setFires] = useState<FeatureCollection>({ type: 'FeatureCollection', features: [] });
  const [hourIdx, setHourIdx] = useState(0);
  const [airPoint, setAirPoint] = useState<AirPointForecast | null>(null);
  const [showAqiChart, setShowAqiChart] = useState(false);
  const [selectedFire, setSelectedFire] = useState<{ title: string; date: string } | null>(null);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<FieldLayer>(new FieldLayer('tair-field'));
  const pinRef = useRef<maplibregl.Marker | null>(null);
  const userRef = useRef<maplibregl.Marker | null>(null);
  const activeFieldRef = useRef<{ grid: WeatherGrid; values: Float32Array } | null>(null);
  const firesRef = useRef<FeatureCollection>(fires);
  const showFiresRef = useRef<boolean>(showFires);
  const layerRef = useRef<AirLayer>(layer);
  const themeRef = useRef(theme);
  firesRef.current = fires;
  showFiresRef.current = showFires;
  layerRef.current = layer;

  useClickOutside(drawer !== 'none', () => setDrawer('none'));

  useEffect(() => {
    const hash = place ? `#${place.lat.toFixed(2)},${place.lon.toFixed(2)},${layer}` : `#,,${layer}`;
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [place, layer]);

  useEffect(() => {
    fetchAeroManifest().then((m) => {
      setManifest(m);
      if (m) {
        const hrs = aeroHours(m, layerRef.current);
        if (hrs.length) setHourIdx(nearestHourIndex(m.dir, hrs, Date.now()));
      }
    });
    fetchActiveFires().then(setFires);
  }, []);

  useEffect(() => {
    const el = mapElRef.current;
    if (!el) return;
    const map = new maplibregl.Map({
      container: el,
      style: MAP_STYLES[theme].url,
      center: [-95, 38],
      zoom: 2.8,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    fieldRef.current.setOpacity(0.75);

    const attach = () => {
      const firstSymbol = map.getStyle()?.layers?.find((l) => l.type === 'symbol')?.id;
      if (!map.getLayer('tair-field')) map.addLayer(fieldRef.current, firstSymbol);
      if (activeFieldRef.current) {
        fieldRef.current.setRamp(AIR_RAMPS[layerRef.current]);
        fieldRef.current.setField(activeFieldRef.current.grid, [activeFieldRef.current.values]);
      }
      if (!map.getSource('tair-fires')) {
        map.addSource('tair-fires', {
          type: 'geojson',
          data: showFiresRef.current ? firesRef.current : { type: 'FeatureCollection', features: [] },
        });
        map.addLayer({
          id: 'tair-fires-circle',
          type: 'circle',
          source: 'tair-fires',
          paint: {
            'circle-radius': 5.5,
            'circle-color': '#f97316',
            'circle-stroke-color': '#fef08a',
            'circle-stroke-width': 1.5,
            'circle-opacity': 0.9,
          },
        });
      }
    };
    map.on('load', attach);
    map.on('style.load', attach);
    map.on('click', (e) => {
      if (map.getLayer('tair-fires-circle')) {
        const hits = map.queryRenderedFeatures(e.point, { layers: ['tair-fires-circle'] });
        const props = hits[0]?.properties as { title?: string; date?: string } | undefined;
        if (props?.title) {
          setSelectedFire({ title: props.title, date: (props.date ?? '').slice(0, 10) });
        } else {
          setSelectedFire(null);
        }
      }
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
    if (!mapInstance || themeRef.current === theme) return;
    themeRef.current = theme;
    mapInstance.setStyle(MAP_STYLES[theme].url);
  }, [mapInstance, theme]);

  useEffect(() => {
    if (!mapInstance) return;
    const src = mapInstance.getSource('tair-fires') as maplibregl.GeoJSONSource | undefined;
    if (src) src.setData(showFires ? fires : { type: 'FeatureCollection', features: [] });
  }, [mapInstance, fires, showFires]);

  const hours = aeroHours(manifest, layer);
  const clampedHourIdx = Math.min(Math.max(0, hourIdx), Math.max(0, hours.length - 1));

  useEffect(() => {
    if (!manifest || !mapInstance || !hours.length) return;
    const hour = hours[clampedHourIdx] ?? hours[0] ?? 0;
    let live = true;
    fetchAeroField(manifest, layer, hour).then((res) => {
      if (!live || !res) return;
      activeFieldRef.current = res;
      fieldRef.current.setRamp(AIR_RAMPS[layer]);
      fieldRef.current.setField(res.grid, [res.values]);
      mapInstance.triggerRepaint();
    });
    return () => {
      live = false;
    };
  }, [manifest, layer, clampedHourIdx, hours, mapInstance]);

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
    if (!place) {
      setAirPoint(null);
      return;
    }
    let live = true;
    fetchAirPoint(place.lat, place.lon).then((d) => {
      if (live) setAirPoint(d);
    });
    return () => {
      live = false;
    };
  }, [place]);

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
      setPlace(next);
      saveHome(next);
      mapInstance?.easeTo({ center: [city.lon, city.lat], zoom: 5.0, duration: 600 });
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
      mapInstance?.easeTo({ center: [next.lon, next.lat], zoom: 5.5, duration: 600 });
    });
  }, [mapInstance]);

  const formatHover = useCallback((lon: number, lat: number) => {
    const f = activeFieldRef.current;
    if (!f) return '';
    const v = sampleField(f.values, f.grid, lon, lat);
    return Number.isFinite(v) ? `${Math.round(v)} µg/m³` : '';
  }, []);

  const forecastHour = hours[clampedHourIdx] ?? 0;
  const targetMs = manifest ? validTime(manifest.dir, forecastHour) : Date.now();
  const ptIdx = airPoint ? nearestIsoIndex(airPoint.times, targetMs) : 0;
  const aqiVal = airPoint?.usAqi[ptIdx] ?? NaN;
  const cat = aqiCategory(aqiVal);
  const pm25Val = airPoint?.pm25[ptIdx];
  const pm10Val = airPoint?.pm10[ptIdx];
  const ozoneVal = airPoint?.ozone[ptIdx];
  const no2Val = airPoint?.no2[ptIdx];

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
      {selectedFire && (
        <div className="season-toast">
          🔥 {selectedFire.title} {selectedFire.date ? `(${selectedFire.date})` : ''}
        </div>
      )}

      <aside className="action-rail" aria-label={t('mapControls')}>
        <button
          type="button"
          className={`rail-btn rail-primary ${drawer === 'layers' ? 'rail-on' : ''}`}
          onClick={() => setDrawer((d) => (d === 'layers' ? 'none' : 'layers'))}
        >
          <Icon name={layer === 'dust' ? 'smoke' : 'particles'} size={20} />
          <span className="rail-sub">{layer.toUpperCase()}</span>
        </button>
        <button
          type="button"
          className={`rail-btn ${showFires ? 'rail-on' : ''}`}
          onClick={() => setShowFires((v) => !v)}
        >
          <Icon name="alert" size={20} />
          <span className="rail-sub">Fires</span>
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

          <div className="season-outlook-box">
            <div className="season-period-meta">
              <strong style={{ color: cat.color }}>
                US AQI {Number.isFinite(aqiVal) ? Math.round(aqiVal) : '—'} · {cat.label}
              </strong>
              <span>+{forecastHour}h</span>
            </div>
            <div className="sister-grid-2">
              <div className="sister-tile">
                <span>PM2.5 / PM10</span>
                <strong>
                  {typeof pm25Val === 'number' && Number.isFinite(pm25Val) ? `${pm25Val.toFixed(1)} µg/m³` : '—'}
                </strong>
                <small>PM10: {typeof pm10Val === 'number' && Number.isFinite(pm10Val) ? `${Math.round(pm10Val)} µg/m³` : '—'}</small>
              </div>
              <div className="sister-tile">
                <span>Ozone (O₃) / NO₂</span>
                <strong>
                  {typeof ozoneVal === 'number' && Number.isFinite(ozoneVal) ? `${Math.round(ozoneVal)} µg/m³` : '—'}
                </strong>
                <small>NO₂: {typeof no2Val === 'number' && Number.isFinite(no2Val) ? `${Math.round(no2Val)} µg/m³` : '—'}</small>
              </div>
              <div className="sister-tile">
                <span>Cleanest window</span>
                <strong>{airPoint?.cleanestWindow ?? '—'}</strong>
                <small>Lowest 3-hour AQI today</small>
              </div>
              <div className="sister-tile">
                <span>Pollen (24h peak)</span>
                <strong>{airPoint?.pollenSummary ?? '—'}</strong>
                <small>Grass · Birch · Ragweed</small>
              </div>
            </div>
          </div>

          {airPoint && airPoint.usAqi.length > 0 && (
            <>
              <div className="season-card-toggles">
                <button
                  type="button"
                  className={`season-timeline-toggle ${showAqiChart ? 'active' : ''}`}
                  onClick={() => setShowAqiChart((v) => !v)}
                >
                  {showAqiChart ? 'Hide 48h AQI chart' : '48-hour AQI chart'}
                </button>
              </div>
              {showAqiChart && (
                <div className="season-outlook-box">
                  <div className="season-period-meta">
                    <strong>48-Hour US AQI Forecast</strong>
                    <span>Peak {Math.round(Math.max(...airPoint.usAqi.slice(0, 48).filter(Number.isFinite), 0))}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 52 }}>
                    {airPoint.usAqi.slice(0, 48).map((v, i) => {
                      const c = aqiCategory(v).color;
                      return (
                        <div
                          key={i}
                          title={`${airPoint.times[i]?.slice(5, 16)}: AQI ${Math.round(v)}`}
                          style={{
                            flex: 1,
                            height: `${Math.max(8, Math.min(100, (v / 200) * 100))}%`,
                            borderRadius: 2,
                            background: c,
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </aside>
      )}

      <SisterScale title="µg/m³" description="Particle concentration (µg/m³)" cells={PM25_CELLS} />

      <section className="season-dock" aria-label="Air quality forecast timeline">
        <div className="season-slider-row">
          <div className="season-period-label">
            <span>+{forecastHour}h</span>
            <small>GEFS-Aerosols · {fires.features.length} active fires</small>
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
              aria-label="Forecast hour"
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
              <button type="button" className="icon-btn" onClick={() => setDrawer('none')}>
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="season-field">
              <div className="season-layer-grid">
                {(
                  [
                    ['pm25', 'particles', 'Fine Particles (PM2.5)', 'GEFS-Aerosols 0.25°'],
                    ['pm10', 'particles', 'Coarse Particles (PM10)', 'GEFS-Aerosols 0.25°'],
                    ['dust', 'smoke', 'Surface Dust Plumes', 'GEFS-Aerosols 0.25°'],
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
          mapInstance?.easeTo({ center: [loc.lon, loc.lat], zoom: 5.0, duration: 600 });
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
        appId="air"
        appName="The Air, Probably"
        subtitle="AQI, Smoke & Fires"
        settings={settings}
        showShortcuts={mouse}
        shortcuts={[{ keys: ['Esc'], label: t('close') }]}
        sources={AIR_SOURCES}
        onUpdate={updateSettings}
        onClose={() => setDrawer('none')}
      />
    </div>
  );
}
