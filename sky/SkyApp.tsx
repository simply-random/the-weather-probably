import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import { sampleField } from '../src/weather/fieldData';
import { FieldLayer } from '../src/weather/fieldGl';
import { loadHere, loadHome, saveHere, saveHome, type Place } from '../src/weather/home';
import { loadSettings, MAP_STYLES, saveSettings, type UserSettings } from '../src/weather/units';
import {
  buildNightGrid,
  fetchPlaceSkyConditions,
  fetchSpaceWeather,
  getSkySources,
  SKY_GRID,
  SKY_RAMPS,
  type KpForecastPoint,
  type PlaceSkyConditions,
  type SkyLayer,
  type SpaceWeatherData,
} from './data/client';
import { setSkyLanguage, skt, useSkyLanguage } from './i18n';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

type DrawerKind = 'none' | 'layers' | 'space' | 'settings' | 'saved';

const AURORA_CELLS = [
  { label: '0', colour: 'rgba(148,163,184,0.32)', ink: 'var(--text)' },
  { label: '15', colour: '#22c55e', ink: '#0f172a' },
  { label: '35', colour: '#10b981', ink: '#0f172a' },
  { label: '60', colour: '#a855f7', ink: '#ffffff' },
  { label: '90', colour: '#ec4899', ink: '#ffffff' },
];

function getNightCells() {
  return [
    { label: skt('scaleDay'), colour: 'rgba(148,163,184,0.25)', ink: 'var(--text)' },
    { label: skt('scaleDusk'), colour: '#1e293b', ink: '#ffffff' },
    { label: skt('scaleDark'), colour: '#020617', ink: '#ffffff' },
  ];
}

function parseSkyHash(): { lat?: number; lon?: number; layer?: SkyLayer } {
  const parts = window.location.hash.replace(/^#/, '').split(',');
  const lat = Number(parts[0]);
  const lon = Number(parts[1]);
  const lay = parts[2] as SkyLayer | undefined;
  return {
    ...(Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? { lat, lon } : {}),
    ...(lay === 'aurora' || lay === 'aurora_clear' || lay === 'night' ? { layer: lay } : {}),
  };
}

function KpBarChart({ series, activeIdx }: { series: KpForecastPoint[]; activeIdx: number }) {
  if (!series.length) return null;
  const W = 300;
  const H = 74;
  const bw = W / series.length;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={skt('kpChartAria')}>
      <line x1={0} x2={W} y1={H - (5 / 9) * (H - 14) - 10} y2={H - (5 / 9) * (H - 14) - 10} stroke="#f59e0b" strokeDasharray="3 3" strokeOpacity={0.5} />
      {series.map((p, i) => {
        const bh = Math.max(3, (Math.min(9, p.kp) / 9) * (H - 16));
        const col = p.kp >= 6 ? '#ef4444' : p.kp >= 5 ? '#f59e0b' : p.kp >= 4 ? '#eab308' : '#22c55e';
        return (
          <rect
            key={i}
            x={i * bw + 1}
            y={H - 10 - bh}
            width={Math.max(2, bw - 2)}
            height={bh}
            rx={2}
            fill={col}
            opacity={i === activeIdx ? 1 : 0.65}
          />
        );
      })}
      <text x={2} y={H - 1} fontSize="8" fill="currentColor" opacity={0.6}>
        {series[0]?.timeTag.slice(5, 10)}
      </text>
      <text x={W - 2} y={H - 1} textAnchor="end" fontSize="8" fill="currentColor" opacity={0.6}>
        {skt('kpChartEndLabel', { date: series[series.length - 1]?.timeTag.slice(5, 10) ?? '' })}
      </text>
    </svg>
  );
}

function Sparkline({ values, color, zeroLine }: { values: number[]; color: string; zeroLine?: boolean }) {
  if (values.length < 2) return null;
  const W = 280;
  const H = 48;
  const min = Math.min(...values, zeroLine ? 0 : Infinity);
  const max = Math.max(...values, zeroLine ? 0 : -Infinity);
  const span = Math.max(1, max - min);
  const pts = values
    .map((v, i) => `${((i / (values.length - 1)) * W).toFixed(1)},${(H - 4 - ((v - min) / span) * (H - 8)).toFixed(1)}`)
    .join(' ');
  const y0 = zeroLine ? H - 4 - ((0 - min) / span) * (H - 8) : null;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H}>
      {y0 !== null && <line x1={0} x2={W} y1={y0} y2={y0} stroke="currentColor" strokeOpacity={0.25} strokeDasharray="3 3" />}
      <polyline fill="none" stroke={color} strokeWidth={2} points={pts} />
    </svg>
  );
}

export function SkyApp() {
  useSkyLanguage();
  const init = useRef(parseSkyHash());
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
  const [layer, setLayer] = useState<SkyLayer>(() => init.current.layer ?? 'aurora_clear');
  const [drawer, setDrawer] = useState<DrawerKind>('none');
  const [space, setSpace] = useState<SpaceWeatherData | null>(null);
  const [placeSky, setPlaceSky] = useState<PlaceSkyConditions | null>(null);
  const [showHourly, setShowHourly] = useState(false);
  const [kpIdx, setKpIdx] = useState(0);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<FieldLayer>(new FieldLayer('tsky-field'));
  const pinRef = useRef<maplibregl.Marker | null>(null);
  const userRef = useRef<maplibregl.Marker | null>(null);
  const gridRef = useRef<Float32Array | null>(null);
  const layerRef = useRef<SkyLayer>(layer);
  const themeRef = useRef(theme);
  layerRef.current = layer;

  useClickOutside(drawer !== 'none', () => setDrawer('none'));

  // Persist URL hash
  useEffect(() => {
    const hash = place ? `#${place.lat.toFixed(2)},${place.lon.toFixed(2)},${layer}` : `#,,${layer}`;
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [place, layer]);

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
    if (!mapInstance || themeRef.current === theme) return;
    themeRef.current = theme;
    mapInstance.setStyle(MAP_STYLES[theme].url);
  }, [mapInstance, theme]);

  useEffect(() => {
    if (!mapInstance) return;
    const data =
      layer === 'aurora'
        ? space?.auroraGrid ?? null
        : layer === 'aurora_clear'
          ? space?.auroraClearGrid ?? null
          : buildNightGrid();
    if (!data) return;
    gridRef.current = data;
    fieldRef.current.setRamp(SKY_RAMPS[layer]);
    fieldRef.current.setField(SKY_GRID, [data]);
    mapInstance.triggerRepaint();
  }, [mapInstance, space, layer]);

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
      if (patch.language && patch.language !== prev.language) setSkyLanguage(patch.language).catch(() => {});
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
    const pct = Math.round(v);
    return layerRef.current === 'night' ? skt('hoverDark', { pct }) : skt('hoverAurora', { pct });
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
          <Icon name={layer === 'night' ? 'sun' : 'night'} size={20} />
          <span className="rail-sub">
            {layer === 'night' ? skt('railNight') : layer === 'aurora_clear' ? skt('railClear') : skt('railAurora')}
          </span>
        </button>
        <button
          type="button"
          className={`rail-btn ${drawer === 'space' ? 'rail-on' : ''}`}
          onClick={() => setDrawer((d) => (d === 'space' ? 'none' : 'space'))}
        >
          <Icon name="wave" size={20} />
          <span className="rail-sub">{skt('railSpace')}</span>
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
                {placeSky ? ` · ${skt('magLat', { deg: placeSky.magLatDeg })}` : ''}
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
              <strong>{skt('tonightsSky')}</strong>
              <span>Kp {space ? space.currentKp.toFixed(1) : '—'} · {space?.scales.gScale ?? 'G0'}</span>
            </div>
            <div className="sister-grid-2">
              <div className="sister-tile">
                <span>{skt('auroraCloudAdj')}</span>
                <strong>{placeSky ? `${placeSky.auroraViewingScore}%` : `${placeAuroraProb}%`}</strong>
                <small>{skt('overheadPct', { pct: placeAuroraProb })}</small>
              </div>
              <div className="sister-tile">
                <span>{skt('stargazingScore')}</span>
                <strong>{placeSky ? `${placeSky.stargazingScore} / 100` : '—'}</strong>
                <small>{skt('cloudsPct', { pct: placeSky?.cloudCoverPct ?? '—' })}</small>
              </div>
              <div className="sister-tile">
                <span>{skt('moon')}</span>
                <strong>{placeSky ? `${placeSky.moonIllumPct}%` : '—'}</strong>
                <small>{placeSky ? skt(placeSky.moonPhaseKey) : '—'}</small>
              </div>
              <div className="sister-tile">
                <span>{skt('nextMeteorShower')}</span>
                <strong>{placeSky ? skt(placeSky.nextShower.id) : '—'}</strong>
                <small>
                  {placeSky
                    ? skt('showerPeakInDays', {
                        peak: new Date(placeSky.nextShower.peakDateMs).toLocaleDateString(locale(), {
                          month: 'short',
                          day: 'numeric',
                          timeZone: 'UTC',
                        }),
                        days: placeSky.nextShower.daysAway,
                      })
                    : '—'}
                </small>
              </div>
            </div>
          </div>

          {placeSky && placeSky.hourly.length > 0 && (
            <>
              <div className="season-card-toggles">
                <button
                  type="button"
                  className={`season-timeline-toggle ${showHourly ? 'active' : ''}`}
                  onClick={() => setShowHourly((v) => !v)}
                >
                  {showHourly ? skt('hideHourlySky') : skt('showHourlySky')}
                </button>
              </div>
              {showHourly && (
                <div className="season-outlook-box">
                  <div className="season-period-meta">
                    <strong>{skt('hourlyStargazingTitle')}</strong>
                    <span>{skt('higherClearer')}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 52 }}>
                    {placeSky.hourly.map((h, i) => (
                      <div
                        key={i}
                        title={skt('hourlyBarTooltip', { hour: h.hourLabel, score: h.score, clouds: h.cloudPct })}
                        style={{
                          flex: 1,
                          height: `${Math.max(10, h.score)}%`,
                          borderRadius: 3,
                          background: h.score >= 70 ? '#22c55e' : h.score >= 40 ? '#eab308' : '#64748b',
                        }}
                      />
                    ))}
                  </div>
                  <div className="season-period-meta" style={{ fontSize: 10 }}>
                    <span>{placeSky.hourly[0]?.hourLabel}</span>
                    <span>{placeSky.hourly[placeSky.hourly.length - 1]?.hourLabel}</span>
                  </div>
                </div>
              )}
            </>
          )}
        </aside>
      )}

      <SisterScale
        title={layer === 'night' ? skt('scaleSkyTitle') : '%'}
        description={layer === 'night' ? skt('scaleDarknessDesc') : skt('scaleAuroraDesc')}
        cells={layer === 'night' ? getNightCells() : AURORA_CELLS}
      />

      <section className="season-dock" aria-label={skt('kpTimelineAria')}>
        <div className="season-slider-row">
          <div className="season-period-label">
            <span>Kp {activeKp ? activeKp.kp.toFixed(1) : space?.currentKp.toFixed(1) ?? '—'}</span>
            <small>
              {activeKp ? activeKp.timeTag.slice(5, 16) : skt('liveOvation')} · {space?.scales.gScale ?? 'G0'} ·{' '}
              {skt('dockWind', { speed: space?.solarWind.speedKms ?? '—' })}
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
              aria-label={skt('kpSliderAria')}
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
                  className={`season-layer-tile ${layer === 'aurora_clear' ? 'active' : ''}`}
                  onClick={() => {
                    setLayer('aurora_clear');
                    setDrawer('none');
                  }}
                >
                  <Icon name="night" size={18} />
                  <span className="season-layer-text">
                    <span>{skt('layerAuroraClear')}</span>
                    <small className="season-layer-src">{skt('layerAuroraClearSrc')}</small>
                  </span>
                </button>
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
                    <span>{skt('layerAurora')}</span>
                    <small className="season-layer-src">{skt('layerAuroraSrc')}</small>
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
                    <span>{skt('layerNight')}</span>
                    <small className="season-layer-src">{skt('layerNightSrc')}</small>
                  </span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      {drawer === 'space' && (
        <div className="drawer-backdrop">
          <aside className="drawer-sheet drawer-tall season-drawer" aria-label={skt('spaceWeather')}>
            <div className="drawer-handle" />
            <div className="season-drawer-head">
              <h3>{skt('spaceWeather')}</h3>
              <button type="button" className="icon-btn" onClick={() => setDrawer('none')}>
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="settings-scroll">
              <div className="sister-grid-2" style={{ marginBottom: 10 }}>
                <div className="sister-tile">
                  <span>{skt('solarWindSpeed')}</span>
                  <strong>{space?.solarWind.speedKms ?? '—'} km/s</strong>
                  <small>{skt('densityValue', { value: space?.solarWind.density ?? '—' })}</small>
                </div>
                <div className="sister-tile">
                  <span>{skt('imfBzBt')}</span>
                  <strong>{space?.solarWind.bzNt ?? '—'} nT</strong>
                  <small>{skt('imfSouthwardHint')}</small>
                </div>
                <div className="sister-tile">
                  <span>{skt('currentPeakKp')}</span>
                  <strong>{space ? `${space.currentKp.toFixed(1)} / ${space.maxKp3d.toFixed(1)}` : '—'}</strong>
                  <small>{skt('kpStormThreshold')}</small>
                </div>
                <div className="sister-tile">
                  <span>{skt('noaaScales')}</span>
                  <strong>{space ? `${space.scales.gScale} · ${space.scales.rScale} · ${space.scales.sScale}` : '—'}</strong>
                  <small>{skt('noaaScalesDesc')}</small>
                </div>
              </div>

              {space && space.kpSeries.length > 0 && (
                <div className="season-outlook-box" style={{ marginBottom: 10 }}>
                  <div className="season-period-meta">
                    <strong>{skt('kpForecastTitle')}</strong>
                    <span>{skt('peakKp', { kp: space.maxKp3d.toFixed(1) })}</span>
                  </div>
                  <KpBarChart series={space.kpSeries} activeIdx={kpIdx} />
                </div>
              )}

              {space && space.solarWind.bzSeries.length > 2 && (
                <div className="season-outlook-box">
                  <div className="season-period-meta">
                    <strong>{skt('imfBzTrendTitle')}</strong>
                    <span>{space.solarWind.bzNt ?? '—'} nT</span>
                  </div>
                  <Sparkline values={space.solarWind.bzSeries} color="#a855f7" zeroLine />
                </div>
              )}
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
        appName={skt('title')}
        subtitle={skt('subtitle')}
        settings={settings}
        showShortcuts={mouse}
        shortcuts={[{ keys: ['Esc'], label: t('close') }]}
        sources={getSkySources()}
        onUpdate={updateSettings}
        onClose={() => setDrawer('none')}
      />
    </div>
  );
}
