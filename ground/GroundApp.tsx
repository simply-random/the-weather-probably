import type { FeatureCollection } from 'geojson';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SisterSavedDrawer, SisterScale, SisterSettingsDrawer } from '../shared/SisterDrawerParts';
import { Icon } from '../src/components/Icon';
import { TopBar } from '../src/components/TopBar';
import { formatCoords, locale, t } from '../src/i18n';
import { createPlacePinElement, createUserLocationElement } from '../src/map/mapMarkers';
import { useClickOutside } from '../src/state/useClickOutside';
import { useMouse } from '../src/state/useDesktop';
import { useTheme } from '../src/state/useTheme';
import type { CityResult } from '../src/weather/citySearch';
import { isFavorite, loadFavorites, mergeFavorites, saveFavorites, toggleFavorite, type SavedLocation } from '../src/weather/favorites';
import { loadHere, loadHome, saveHere, saveHome, type Place } from '../src/weather/home';
import { loadSettings, MAP_STYLES, saveSettings, type UserSettings } from '../src/weather/units';
import {
  classifyFloodRatio,
  fetchEonetHazards,
  fetchQuakes,
  fetchRiverFlood,
  getGroundSources,
  haversineKm,
  type HazardCategory,
  type QuakeItem,
  type QuakeWindow,
  type RiverFloodInfo,
} from './data/client';
import { grt, setGroundLanguage, useGroundLanguage } from './i18n';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

type DrawerKind = 'none' | 'layers' | 'events' | 'settings' | 'saved';
const EMPTY_FC: FeatureCollection = { type: 'FeatureCollection', features: [] };

const QUAKE_CELLS = [
  { label: 'M2.5', colour: '#fde047', ink: '#0f172a' },
  { label: 'M4.0', colour: '#fb923c', ink: '#0f172a' },
  { label: 'M5.5', colour: '#ef4444', ink: '#ffffff' },
  { label: 'M6.5+', colour: '#991b1b', ink: '#ffffff' },
];

function parseGroundHash(): { lat?: number; lon?: number } {
  const parts = window.location.hash.replace(/^#/, '').split(',');
  const lat = Number(parts[0]);
  const lon = Number(parts[1]);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? { lat, lon } : {};
}

function categoryLabel(cat: HazardCategory): string {
  switch (cat) {
    case 'all':
      return grt('catAll');
    case 'quakes':
      return grt('catQuakes');
    case 'volcanoes':
      return grt('catVolcanoes');
    case 'fires':
      return grt('catFires');
    case 'floods':
      return grt('catFloods');
  }
}

function eonetCategoryLabel(cat: string): string {
  if (cat === 'volcanoes') return grt('catVolcanoes');
  if (cat === 'wildfires') return grt('catFires');
  if (cat === 'floods') return grt('catFloods');
  return cat;
}

function windowLabel(w: QuakeWindow): string {
  return w === 'day' ? grt('window24h') : w === 'week' ? grt('window7d') : grt('window30d');
}

function formatIsoDate(raw: string): string {
  if (!raw) return '';
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? raw.slice(0, 10) : d.toLocaleDateString(locale(), { month: 'short', day: 'numeric', year: 'numeric' });
}

export function GroundApp() {
  useGroundLanguage();
  const init = useRef(parseGroundHash());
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
  const [filter, setFilter] = useState<HazardCategory>('all');
  const [quakeWindow, setQuakeWindow] = useState<QuakeWindow>('week');
  const [minMag, setMinMag] = useState<2.5 | 4.5>(2.5);
  const [drawer, setDrawer] = useState<DrawerKind>('none');
  const [quakes, setQuakes] = useState<{ fc: FeatureCollection; items: QuakeItem[] }>({ fc: EMPTY_FC, items: [] });
  const [hazards, setHazards] = useState({ volcanoes: EMPTY_FC, fires: EMPTY_FC, floods: EMPTY_FC });
  const [river, setRiver] = useState<RiverFloodInfo | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<{ title: string; detail: string; url?: string } | null>(null);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const pinRef = useRef<maplibregl.Marker | null>(null);
  const userRef = useRef<maplibregl.Marker | null>(null);
  const quakesRef = useRef(quakes);
  const hazardsRef = useRef(hazards);
  const filterRef = useRef(filter);
  const themeRef = useRef(theme);
  quakesRef.current = quakes;
  hazardsRef.current = hazards;
  filterRef.current = filter;

  useClickOutside(drawer !== 'none', () => setDrawer('none'));

  useEffect(() => {
    const hash = place ? `#${place.lat.toFixed(2)},${place.lon.toFixed(2)}` : '';
    if (hash && window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [place]);

  useEffect(() => {
    fetchQuakes(quakeWindow, minMag).then(setQuakes);
  }, [quakeWindow, minMag]);

  useEffect(() => {
    fetchEonetHazards().then(setHazards);
  }, []);

  useEffect(() => {
    const el = mapElRef.current;
    if (!el) return;
    const map = new maplibregl.Map({
      container: el,
      style: MAP_STYLES[theme].url,
      center: [-110, 24],
      zoom: 2.0,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

    const attach = () => {
      const f = filterRef.current;
      if (!map.getSource('tg-quakes')) {
        map.addSource('tg-quakes', {
          type: 'geojson',
          data: f === 'all' || f === 'quakes' ? quakesRef.current.fc : EMPTY_FC,
        });
        map.addLayer({
          id: 'tg-quakes-circle',
          type: 'circle',
          source: 'tg-quakes',
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['coalesce', ['get', 'mag'], 2.5], 2.5, 4, 5, 9, 7, 18],
            'circle-color': [
              'interpolate',
              ['linear'],
              ['coalesce', ['get', 'mag'], 2.5],
              2.5,
              '#fde047',
              4.0,
              '#fb923c',
              5.5,
              '#ef4444',
              6.5,
              '#991b1b',
            ],
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1,
            'circle-opacity': 0.85,
          },
        });
      }
      if (!map.getSource('tg-volcanoes')) {
        map.addSource('tg-volcanoes', {
          type: 'geojson',
          data: f === 'all' || f === 'volcanoes' ? hazardsRef.current.volcanoes : EMPTY_FC,
        });
        map.addLayer({
          id: 'tg-volcanoes-circle',
          type: 'circle',
          source: 'tg-volcanoes',
          paint: { 'circle-radius': 7, 'circle-color': '#dc2626', 'circle-stroke-color': '#fef08a', 'circle-stroke-width': 2 },
        });
      }
      if (!map.getSource('tg-fires')) {
        map.addSource('tg-fires', {
          type: 'geojson',
          data: f === 'all' || f === 'fires' ? hazardsRef.current.fires : EMPTY_FC,
        });
        map.addLayer({
          id: 'tg-fires-circle',
          type: 'circle',
          source: 'tg-fires',
          paint: { 'circle-radius': 5.5, 'circle-color': '#f97316', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1 },
        });
      }
      if (!map.getSource('tg-floods')) {
        map.addSource('tg-floods', {
          type: 'geojson',
          data: f === 'all' || f === 'floods' ? hazardsRef.current.floods : EMPTY_FC,
        });
        map.addLayer({
          id: 'tg-floods-circle',
          type: 'circle',
          source: 'tg-floods',
          paint: { 'circle-radius': 6.5, 'circle-color': '#0ea5e9', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 },
        });
      }
    };

    map.on('load', attach);
    map.on('style.load', attach);
    map.on('click', (e) => {
      const hitLayers = ['tg-quakes-circle', 'tg-volcanoes-circle', 'tg-fires-circle', 'tg-floods-circle'].filter((id) =>
        map.getLayer(id),
      );
      if (hitLayers.length) {
        const hits = map.queryRenderedFeatures(e.point, { layers: hitLayers });
        const top = hits[0];
        if (top?.properties) {
          const p = top.properties as Record<string, unknown>;
          if (top.layer.id === 'tg-quakes-circle') {
            const m = Number(p.mag ?? 0).toFixed(1);
            const dt = p.time ? new Date(Number(p.time)) : null;
            const tStr =
              dt && !Number.isNaN(dt.getTime())
                ? `${dt.toLocaleDateString(locale(), { month: 'short', day: 'numeric' })} ${dt.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}`
                : '';
            setSelectedEvent({
              title: `M${m} · ${String(p.place ?? grt('earthquakeFallback'))}`,
              detail: `${tStr}${Number(p.tsunami) === 1 ? ` · ${grt('tsunamiAlert')}` : ''}`,
              url: typeof p.url === 'string' ? p.url : undefined,
            });
          } else {
            const cat = eonetCategoryLabel(String(p.category ?? ''));
            const dateStr = formatIsoDate(String(p.date ?? ''));
            setSelectedEvent({
              title: String(p.title ?? grt('hazardEventFallback')),
              detail: [cat, dateStr].filter(Boolean).join(' · '),
            });
          }
        } else {
          setSelectedEvent(null);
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

  // Sync filtered GeoJSON layers
  useEffect(() => {
    if (!mapInstance) return;
    const setData = (id: string, fc: FeatureCollection) => {
      const src = mapInstance.getSource(id) as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(fc);
    };
    setData('tg-quakes', filter === 'all' || filter === 'quakes' ? quakes.fc : EMPTY_FC);
    setData('tg-volcanoes', filter === 'all' || filter === 'volcanoes' ? hazards.volcanoes : EMPTY_FC);
    setData('tg-fires', filter === 'all' || filter === 'fires' ? hazards.fires : EMPTY_FC);
    setData('tg-floods', filter === 'all' || filter === 'floods' ? hazards.floods : EMPTY_FC);
  }, [mapInstance, quakes, hazards, filter]);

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
      setRiver(null);
      return;
    }
    let live = true;
    fetchRiverFlood(place.lat, place.lon).then((r) => {
      if (live) setRiver(r);
    });
    return () => {
      live = false;
    };
  }, [place]);

  const nearbyQuakes = useMemo(() => {
    if (!place) return [];
    return quakes.items
      .map((q) => ({ ...q, distKm: Math.round(haversineKm(place.lat, place.lon, q.lat, q.lon)) }))
      .filter((q) => q.distKm <= 500)
      .sort((a, b) => b.mag - a.mag)
      .slice(0, 3);
  }, [place, quakes.items]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      if (patch.language && patch.language !== prev.language) setGroundLanguage(patch.language).catch(() => {});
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

      {selectedEvent && (
        <div className="season-toast">
          <strong>{selectedEvent.title}</strong> · {selectedEvent.detail}
          {selectedEvent.url && (
            <>
              {' '}
              <a href={selectedEvent.url} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>
                {grt('usgsLink')}
              </a>
            </>
          )}
        </div>
      )}

      <aside className="action-rail" aria-label={t('mapControls')}>
        <button
          type="button"
          className={`rail-btn rail-primary ${drawer === 'layers' ? 'rail-on' : ''}`}
          onClick={() => setDrawer((d) => (d === 'layers' ? 'none' : 'layers'))}
        >
          <Icon name="alert" size={20} />
          <span className="rail-sub">{categoryLabel(filter)}</span>
        </button>
        <button
          type="button"
          className={`rail-btn ${drawer === 'events' ? 'rail-on' : ''}`}
          onClick={() => setDrawer((d) => (d === 'events' ? 'none' : 'events'))}
        >
          <Icon name="wave" size={20} />
          <span className="rail-sub">{grt('railFeed')}</span>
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
              <strong>{grt('localHazardCheck')}</strong>
              <span>
                {grt('nearbyQuakesSummary', {
                  count: nearbyQuakes.length,
                  mag: minMag,
                  window: windowLabel(quakeWindow),
                })}
              </span>
            </div>
            <div className="sister-grid-2">
              <div className="sister-tile">
                <span>{grt('strongestNearbyQuake')}</span>
                <strong>{nearbyQuakes[0] ? `M${nearbyQuakes[0].mag.toFixed(1)}` : grt('none')}</strong>
                <small>
                  {nearbyQuakes[0]
                    ? grt('quakeDistancePlace', { dist: nearbyQuakes[0].distKm, place: nearbyQuakes[0].place })
                    : grt('quietNearby', { window: windowLabel(quakeWindow) })}
                </small>
              </div>
              <div className="sister-tile">
                <span>{grt('riverFloodOutlook')}</span>
                <strong>{river ? classifyFloodRatio(river.ratio) : grt('loading')}</strong>
                <small>
                  {river?.peak7dM3s !== null && river?.peak7dM3s !== undefined
                    ? grt('peak7dFlow', { value: river.peak7dM3s.toFixed(1) })
                    : grt('glofasModel')}
                </small>
              </div>
            </div>
            {river && river.dailyFlow.length >= 2 && (
              <div style={{ marginTop: 8 }}>
                <div className="season-period-meta" style={{ fontSize: 11 }}>
                  <span>{grt('riverDischarge7d')}</span>
                  <span>{grt('normalFlow', { value: river.meanM3s ? `${river.meanM3s.toFixed(1)} m³/s` : '—' })}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 42 }}>
                  {river.dailyFlow.map((val, i) => {
                    const maxV = Math.max(...river.dailyFlow, river.meanM3s ?? 1, 0.5);
                    const high = river.meanM3s && val > river.meanM3s * 1.6;
                    const dateLabel = formatIsoDate(river.dailyDates[i] ?? '');
                    return (
                      <div
                        key={i}
                        title={`${dateLabel}: ${val.toFixed(1)} m³/s`}
                        style={{
                          flex: 1,
                          height: `${Math.max(10, (val / maxV) * 100)}%`,
                          borderRadius: 3,
                          background: high ? '#ef4444' : '#0ea5e9',
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </aside>
      )}

      <SisterScale title={grt('scaleMagTitle')} description={grt('scaleMagDesc')} cells={QUAKE_CELLS} />

      <section className="season-dock" aria-label={grt('dockAriaLabel')}>
        <div className="season-dock-row">
          <div className="season-period-label">
            <span>{grt('liveEarthHazards')}</span>
            <small>
              {grt('hazardCounts', {
                quakes: quakes.items.length,
                volcanoes: hazards.volcanoes.features.length,
                fires: hazards.fires.features.length,
                floods: hazards.floods.features.length,
              })}
            </small>
          </div>
          <div className="season-seg">
            {(['all', 'quakes', 'volcanoes', 'fires', 'floods'] as const).map((cat) => (
              <button key={cat} type="button" className={filter === cat ? 'active' : ''} onClick={() => setFilter(cat)}>
                {categoryLabel(cat)}
              </button>
            ))}
          </div>
        </div>
      </section>

      {drawer === 'layers' && (
        <div className="drawer-backdrop">
          <aside className="drawer-sheet season-drawer" aria-label={t('layers')}>
            <div className="drawer-handle" />
            <div className="season-drawer-head">
              <h3>{grt('hazardLayers')}</h3>
              <button type="button" className="icon-btn" onClick={() => setDrawer('none')}>
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="season-field">
              <div className="season-layer-grid">
                {(
                  [
                    ['all', grt('layerAllHazards'), grt('srcUsgsEonet')],
                    [
                      'quakes',
                      grt('layerEarthquakes', { count: quakes.items.length }),
                      grt('srcUsgsFeed', { mag: minMag, window: windowLabel(quakeWindow) }),
                    ],
                    ['volcanoes', grt('layerVolcanoes', { count: hazards.volcanoes.features.length }), grt('srcNasaEonet')],
                    ['fires', grt('layerWildfires', { count: hazards.fires.features.length }), grt('srcNasaEonet')],
                    ['floods', grt('layerFloods', { count: hazards.floods.features.length }), grt('srcNasaEonet')],
                  ] as const
                ).map(([id, label, src]) => (
                  <button
                    key={id}
                    type="button"
                    className={`season-layer-tile ${filter === id ? 'active' : ''}`}
                    onClick={() => {
                      setFilter(id);
                      setDrawer('none');
                    }}
                  >
                    <Icon name="alert" size={18} />
                    <span className="season-layer-text">
                      <span>{label}</span>
                      <small className="season-layer-src">{src}</small>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="season-field">
              <label>{grt('quakeWindowAndMag')}</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <div className="season-seg">
                  {(['day', 'week', 'month'] as const).map((w) => (
                    <button key={w} type="button" className={quakeWindow === w ? 'active' : ''} onClick={() => setQuakeWindow(w)}>
                      {windowLabel(w)}
                    </button>
                  ))}
                </div>
                <div className="season-seg">
                  {([2.5, 4.5] as const).map((m) => (
                    <button key={m} type="button" className={minMag === m ? 'active' : ''} onClick={() => setMinMag(m)}>
                      M{m}+
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {drawer === 'events' && (
        <div className="drawer-backdrop">
          <aside className="drawer-sheet drawer-tall season-drawer" aria-label={grt('strongestQuakesAria')}>
            <div className="drawer-handle" />
            <div className="season-drawer-head">
              <h3>{grt('strongestQuakesTitle', { window: windowLabel(quakeWindow) })}</h3>
              <button type="button" className="icon-btn" onClick={() => setDrawer('none')}>
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="settings-scroll">
              <div className="season-saved-list">
                {quakes.items.slice(0, 15).map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    className="season-saved-pick"
                    onClick={() => {
                      setPlace({ lat: q.lat, lon: q.lon, label: q.place });
                      mapInstance?.easeTo({ center: [q.lon, q.lat], zoom: 5.5, duration: 600 });
                      setDrawer('none');
                    }}
                  >
                    <span className="season-saved-name">{q.place}</span>
                    <span className="season-saved-chip">M{q.mag.toFixed(1)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="season-field">
              <label>{grt('quakeWindowAndMag')}</label>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <div className="season-seg">
                  {(['day', 'week', 'month'] as const).map((w) => (
                    <button key={w} type="button" className={quakeWindow === w ? 'active' : ''} onClick={() => setQuakeWindow(w)}>
                      {windowLabel(w)}
                    </button>
                  ))}
                </div>
                <div className="season-seg">
                  {([2.5, 4.5] as const).map((m) => (
                    <button key={m} type="button" className={minMag === m ? 'active' : ''} onClick={() => setMinMag(m)}>
                      M{m}+
                    </button>
                  ))}
                </div>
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
        appId="ground"
        appName={grt('title')}
        subtitle={grt('subtitle')}
        settings={settings}
        showShortcuts={mouse}
        shortcuts={[{ keys: ['Esc'], label: t('close') }]}
        sources={getGroundSources()}
        onUpdate={updateSettings}
        onClose={() => setDrawer('none')}
      />
    </div>
  );
}
