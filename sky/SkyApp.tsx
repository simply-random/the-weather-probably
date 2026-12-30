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
import { sampleField } from '../src/weather/fieldData';
import { FieldLayer } from '../src/weather/fieldGl';
import { loadHere, loadHome, saveHere, saveHome, type Place } from '../src/weather/home';
import { loadSettings, MAP_STYLES, saveSettings, type UserSettings } from '../src/weather/units';
import {
  buildNightGrid,
  fetchPlaceSkyConditions,
  fetchSpaceWeather,
  SKY_GRID,
  SKY_RAMPS,
  SKY_SOURCES,
  type PlaceSkyConditions,
  type SkyLayer,
  type SpaceWeatherData,
} from './data/client';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

type DrawerKind = 'none' | 'layers' | 'space' | 'settings' | 'saved';

const AURORA_CELLS = [
  { label: '0', colour: 'rgba(148,163,184,0.32)', ink: 'var(--text)' },
  { label: '15', colour: '#22c55e', ink: '#0f172a' },
  { label: '35', colour: '#10b981', ink: '#0f172a' },
  { label: '60', colour: '#a855f7', ink: '#ffffff' },
  { label: '90', colour: '#ec4899', ink: '#ffffff' },
];

const NIGHT_CELLS = [
  { label: 'Day', colour: 'rgba(148,163,184,0.25)', ink: 'var(--text)' },
  { label: 'Dusk', colour: '#1e293b', ink: '#ffffff' },
  { label: 'Dark', colour: '#020617', ink: '#ffffff' },
];

export function SkyApp() {
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const theme = useTheme(settings.theme);
  const mouse = useMouse();

  const [favorites, setFavorites] = useState<SavedLocation[]>(() => loadFavorites());
  const [here, setHere] = useState<Place | null>(() => loadHere());
  const [place, setPlace] = useState<Place | null>(() => loadHome());
  const [layer, setLayer] = useState<SkyLayer>('aurora');
  const [drawer, setDrawer] = useState<DrawerKind>('none');
  const [space, setSpace] = useState<SpaceWeatherData | null>(null);
  const [placeSky, setPlaceSky] = useState<PlaceSkyConditions | null>(null);
  const [kpIdx, setKpIdx] = useState(0);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<FieldLayer>(new FieldLayer('tsky-field'));
  const pinRef = useRef<maplibregl.Marker | null>(null);
  const userRef = useRef<maplibregl.Marker | null>(null);
  const gridRef = useRef<Float32Array | null>(null);
  const layerRef = useRef<SkyLayer>(layer);
  layerRef.current = layer;

  useClickOutside(drawer !== 'none', () => setDrawer('none'));

  // Fetch live NOAA SWPC space weather on load
  useEffect(() => {
    let live = true;
    fetchSpaceWeather().then((data) => {
      if (!live) return;
      setSpace(data);
      const obsIdx = data.kpSeries.reduce((acc, p, i) => (p.observed ? i : acc), 0);
      setKpIdx(obsIdx);
    });
    return () => {
      live = false;
    };
  }, []);

  // Init MapLibre
  useEffect(() => {
    const el = mapElRef.current;
    if (!el) return;
    const map = new maplibregl.Map({
      container: el,
      style: MAP_STYLES[theme].url,
      center: [-30, 52],
      zoom: 2.0,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    fieldRef.current.setOpacity(0.8);

    const attach = () => {
      const style = map.getStyle();
      const firstSymbol = style?.layers?.find((l) => l.type === 'symbol')?.id;
      if (!map.getLayer('tsky-field')) map.addLayer(fieldRef.current, firstSymbol);
      if (gridRef.current) {
        fieldRef.current.setRamp(SKY_RAMPS[layerRef.current]);
        fieldRef.current.setField(SKY_GRID, [gridRef.current]);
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
    mapInstance.setStyle(MAP_STYLES[theme].url);
  }, [mapInstance, theme]);

  // Update active WebGL2 field
  useEffect(() => {
    if (!mapInstance) return;
    const data = layer === 'aurora' ? space?.auroraGrid ?? null : buildNightGrid();
    if (!data) return;
    gridRef.current = data;
    fieldRef.current.setRamp(SKY_RAMPS[layer]);
    fieldRef.current.setField(SKY_GRID, [data]);
    mapInstance.triggerRepaint();
  }, [mapInstance, space, layer]);

  // Pin & user location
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

  // Place cloud-adjusted aurora & stargazing conditions
  useEffect(() => {
    if (!place) {
      setPlaceSky(null);
      return;
    }
    let live = true;
    const auroraProb = space ? sampleField(space.auroraGrid, SKY_GRID, place.lon, place.lat) : 0;
    fetchPlaceSkyConditions(place.lat, place.lon, Number.isFinite(auroraProb) ? auroraProb : 0).then((res) => {
      if (live) setPlaceSky(res);
    });
    return () => {
      live = false;
    };
  }, [place, space]);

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
      mapInstance?.easeTo({ center: [city.lon, city.lat], zoom: 4.5, duration: 600 });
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
      mapInstance?.easeTo({ center: [next.lon, next.lat], zoom: 5.0, duration: 600 });
    });
  }, [mapInstance]);

  const formatHover = useCallback((lon: number, lat: number) => {
    if (!gridRef.current) return '';
    const v = sampleField(gridRef.current, SKY_GRID, lon, lat);
    if (!Number.isFinite(v) || v < 2) return '';
    return layerRef.current === 'aurora' ? `${Math.round(v)}% aurora` : `${Math.round(v)}% dark`;
  }, []);

  const activeKp = space?.kpSeries[kpIdx];
  const placeAuroraProb = place && space ? Math.round(sampleField(space.auroraGrid, SKY_GRID, place.lon, place.lat) || 0) : 0;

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
          <Icon name={layer === 'aurora' ? 'night' : 'sun'} size={20} />
          <span className="rail-sub">{layer === 'aurora' ? 'Aurora' : 'Night'}</span>
        </button>
        <button
          type="button"
          className={`rail-btn ${drawer === 'space' ? 'rail-on' : ''}`}
          onClick={() => setDrawer((d) => (d === 'space' ? 'none' : 'space'))}
        >
          <Icon name="wave" size={20} />
          <span className="rail-sub">Space</span>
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
                {placeSky ? ` · Mag ${placeSky.magLatDeg}°` : ''}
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
              <strong>Tonight&apos;s Sky</strong>
              <span>Kp {space ? space.currentKp.toFixed(1) : '—'} · {space?.scales.gScale ?? 'G0'}</span>
            </div>
            <div className="sister-grid-2">
              <div className="sister-tile">
                <span>Aurora chance (cloud-adj)</span>
                <strong>{placeSky ? `${placeSky.auroraViewingScore}%` : `${placeAuroraProb}%`}</strong>
                <small>OVATION overhead: {placeAuroraProb}%</small>
              </div>
              <div className="sister-tile">
                <span>Stargazing score</span>
                <strong>{placeSky ? `${placeSky.stargazingScore} / 100` : '—'}</strong>
                <small>Clouds: {placeSky?.cloudCoverPct ?? '—'}%</small>
              </div>
              <div className="sister-tile">
                <span>Moon</span>
                <strong>{placeSky ? `${placeSky.moonIllumPct}%` : '—'}</strong>
                <small>{placeSky?.moonPhaseName ?? '—'}</small>
              </div>
              <div className="sister-tile">
                <span>Next meteor shower</span>
                <strong>{placeSky?.nextShower.name ?? '—'}</strong>
                <small>
                  {placeSky ? `${placeSky.nextShower.peak} (in ${placeSky.nextShower.daysAway}d)` : '—'}
                </small>
              </div>
            </div>
          </div>
        </aside>
      )}

      <SisterScale
        title={layer === 'aurora' ? '%' : 'Sky'}
        description={layer === 'aurora' ? 'Aurora probability (%)' : 'Darkness'}
        cells={layer === 'aurora' ? AURORA_CELLS : NIGHT_CELLS}
      />

      <section className="season-dock" aria-label="Kp index timeline">
        <div className="season-slider-row">
          <div className="season-period-label">
            <span>Kp {activeKp ? activeKp.kp.toFixed(1) : space?.currentKp.toFixed(1) ?? '—'}</span>
            <small>
              {activeKp ? activeKp.timeTag.slice(5, 16) : 'Live OVATION'} · {space?.scales.gScale ?? 'G0'} · Wind{' '}
              {space?.solarWind.speedKms ?? '—'} km/s
            </small>
          </div>
          {space && space.kpSeries.length > 1 && (
            <input
              type="range"
              className="season-slider"
              min={0}
              max={space.kpSeries.length - 1}
              step={1}
              value={kpIdx}
              onChange={(e) => setKpIdx(Number(e.target.value))}
              aria-label="Kp timeline"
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
                <button
                  type="button"
                  className={`season-layer-tile ${layer === 'aurora' ? 'active' : ''}`}
                  onClick={() => {
                    setLayer('aurora');
                    setDrawer('none');
                  }}
                >
                  <Icon name="night" size={18} />
                  <span className="season-layer-text">
                    <span>OVATION Aurora Oval</span>
                    <small className="season-layer-src">NOAA SWPC · 30m</small>
                  </span>
                </button>
                <button
                  type="button"
                  className={`season-layer-tile ${layer === 'night' ? 'active' : ''}`}
                  onClick={() => {
                    setLayer('night');
                    setDrawer('none');
                  }}
                >
                  <Icon name="sun" size={18} />
                  <span className="season-layer-text">
                    <span>Astronomical Night</span>
                    <small className="season-layer-src">Live solar terminator</small>
                  </span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {drawer === 'space' && (
        <div className="drawer-backdrop">
          <aside className="drawer-sheet drawer-tall season-drawer" aria-label="Space Weather">
            <div className="drawer-handle" />
            <div className="season-drawer-head">
              <h3>Space Weather</h3>
              <button type="button" className="icon-btn" onClick={() => setDrawer('none')}>
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="settings-scroll">
              <div className="sister-grid-2">
                <div className="sister-tile">
                  <span>Solar Wind Speed</span>
                  <strong>{space?.solarWind.speedKms ?? '—'} km/s</strong>
                  <small>Density: {space?.solarWind.density ?? '—'} p/cm³</small>
                </div>
                <div className="sister-tile">
                  <span>IMF Bz / Bt</span>
                  <strong>{space?.solarWind.bzNt ?? '—'} nT</strong>
                  <small>Total Bt: {space?.solarWind.btNt ?? '—'} nT</small>
                </div>
                <div className="sister-tile">
                  <span>Current / 3d Peak Kp</span>
                  <strong>
                    {space ? `${space.currentKp.toFixed(1)} / ${space.maxKp3d.toFixed(1)}` : '—'}
                  </strong>
                  <small>≥ 5 = G1 Geomagnetic Storm</small>
                </div>
                <div className="sister-tile">
                  <span>NOAA Scales</span>
                  <strong>
                    {space ? `${space.scales.gScale} · ${space.scales.rScale} · ${space.scales.sScale}` : '—'}
                  </strong>
                  <small>Geomagnetic · Radio · Solar</small>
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
          mapInstance?.easeTo({ center: [loc.lon, loc.lat], zoom: 4.5, duration: 600 });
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
        appId="sky"
        appName="The Sky, Probably"
        subtitle="Aurora & Stargazing"
        settings={settings}
        showShortcuts={mouse}
        shortcuts={[{ keys: ['Esc'], label: t('close') }]}
        sources={SKY_SOURCES}
        onUpdate={updateSettings}
        onClose={() => setDrawer('none')}
      />
    </div>
  );
}
