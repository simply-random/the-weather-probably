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
import { fetchTides, tideAt, tideDay, type Tides } from '../src/weather/tides';
import type { WeatherGrid } from '../src/weather/types';
import { loadSettings, MAP_STYLES, saveSettings, type UserSettings } from '../src/weather/units';
import {
  compassDir,
  fetchMarinePoint,
  fetchWaveField,
  fetchWaveManifest,
  getOceanSources,
  nearestIsoIndex,
  normalizeOceanLayer,
  OCEAN_RAMPS,
  surfQualityLabel,
  waveHours,
  type MarinePointData,
  type OceanLayer,
  type WaveManifest,
} from './data/client';
import { oct, setOceanLanguage, useOceanLanguage } from './i18n';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

type DrawerKind = 'none' | 'layers' | 'settings' | 'saved';

const WAVE_CELLS = [
  { label: '0', colour: '#0284c7', ink: '#ffffff' },
  { label: '1', colour: '#0ea5e9', ink: '#0f172a' },
  { label: '2.5', colour: '#14b8a6', ink: '#0f172a' },
  { label: '4.5', colour: '#f59e0b', ink: '#0f172a' },
  { label: '7', colour: '#ef4444', ink: '#ffffff' },
  { label: '10', colour: '#7e22ce', ink: '#ffffff' },
];

const PERIOD_CELLS = [
  { label: '4', colour: '#1e3a8a', ink: '#ffffff' },
  { label: '8', colour: '#0284c7', ink: '#ffffff' },
  { label: '12', colour: '#10b981', ink: '#0f172a' },
  { label: '16', colour: '#f59e0b', ink: '#0f172a' },
  { label: '20', colour: '#ef4444', ink: '#ffffff' },
];

const SST_CELLS = [
  { label: '0°', colour: '#1e3a8a', ink: '#ffffff' },
  { label: '8°', colour: '#0284c7', ink: '#ffffff' },
  { label: '16°', colour: '#14b8a6', ink: '#0f172a' },
  { label: '24°', colour: '#f59e0b', ink: '#0f172a' },
  { label: '30°', colour: '#dc2626', ink: '#ffffff' },
];

function parseOceanHash(): { lat?: number; lon?: number; layer?: OceanLayer } {
  const parts = window.location.hash.replace(/^#/, '').split(',');
  const lat = Number(parts[0]);
  const lon = Number(parts[1]);
  const lay = normalizeOceanLayer(parts[2]);
  return {
    ...(Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? { lat, lon } : {}),
    ...(lay ? { layer: lay } : {}),
  };
}

function TideCurveSvg({ tides }: { tides: Tides }) {
  const now = Date.now();
  const start = now - 3 * 3600e3;
  const end = now + 21 * 3600e3;
  const W = 290;
  const H = 68;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 48; i += 1) {
    const ms = start + (i / 48) * (end - start);
    const h = tideAt(tides.turns, ms);
    if (Number.isFinite(h)) pts.push([(i / 48) * W, h]);
  }
  if (pts.length < 2) return null;
  const minH = Math.min(...pts.map((p) => p[1])) - 0.2;
  const maxH = Math.max(...pts.map((p) => p[1])) + 0.2;
  const yOf = (h: number) => H - 12 - ((h - minH) / Math.max(0.2, maxH - minH)) * (H - 22);
  const path = pts.map(([x, h], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${yOf(h).toFixed(1)}`).join(' ');
  const nowX = ((now - start) / (end - start)) * W;
  const nowH = tideAt(tides.turns, now);

  return (
    <div className="season-outlook-box">
      <div className="season-period-meta">
        <strong>{oct('tideStation', { name: tides.station.name })}</strong>
        <span>{oct('tideDistance', { km: Math.round(tides.km) })}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={oct('tideCurveAria')}>
        <path d={path} fill="none" stroke="#38bdf8" strokeWidth={2.2} />
        <line x1={nowX} x2={nowX} y1={4} y2={H - 10} stroke="currentColor" strokeOpacity={0.35} strokeDasharray="3 3" />
        {Number.isFinite(nowH) && <circle cx={nowX} cy={yOf(nowH)} r={4} fill="#38bdf8" stroke="#fff" strokeWidth={1.5} />}
        <text x={2} y={H - 2} fontSize="8" fill="currentColor" opacity={0.6}>
          {oct('tideMinus3h')}
        </text>
        <text x={nowX} y={H - 2} textAnchor="middle" fontSize="8" fill="currentColor" opacity={0.85}>
          {oct('tideNow', { height: Number.isFinite(nowH) ? `${nowH.toFixed(1)} ${oct('unitM')}` : '—' })}
        </text>
        <text x={W - 2} y={H - 2} textAnchor="end" fontSize="8" fill="currentColor" opacity={0.6}>
          {oct('tidePlus21h')}
        </text>
      </svg>
    </div>
  );
}

function formatMarineTime(iso: string): string {
  const ms = Date.parse(iso.endsWith('Z') ? iso : `${iso}Z`);
  if (!Number.isFinite(ms)) return iso.slice(5, 16);
  return new Date(ms).toLocaleString(locale(), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SurfWindowChart({ marine }: { marine: MarinePointData }) {
  const step = 3;
  const pts: Array<{ label: string; wave: number; score: number }> = [];
  for (let i = 0; i < Math.min(120, marine.times.length); i += step) {
    const w = marine.waveHeightM[i];
    const p = marine.wavePeriodS[i];
    if (typeof w !== 'number' || !Number.isFinite(w)) continue;
    pts.push({ label: formatMarineTime(marine.times[i]), wave: w, score: surfQualityLabel(w, p ?? NaN).score });
  }
  if (!pts.length) return null;
  const maxW = Math.max(2.5, ...pts.map((p) => p.wave));
  const best = pts.reduce((a, b) => (b.score > a.score ? b : a), pts[0]);

  return (
    <div className="season-outlook-box">
      <div className="season-period-meta">
        <strong>{oct('surfWindowTitle')}</strong>
        <span>{oct('surfWindowBest', { time: best.label, score: best.score })}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 54 }}>
        {pts.map((p, i) => (
          <div
            key={i}
            title={oct('surfWindowBarTitle', { time: p.label, wave: p.wave.toFixed(1), score: p.score })}
            style={{
              flex: 1,
              height: `${Math.max(8, (p.wave / maxW) * 100)}%`,
              borderRadius: 2,
              background: p.score >= 75 ? '#14b8a6' : p.score >= 50 ? '#38bdf8' : '#64748b',
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function OceanApp() {
  const lang = useOceanLanguage();
  const init = useRef(parseOceanHash());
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
  const [layer, setLayer] = useState<OceanLayer>(() => init.current.layer ?? 'wave');
  const [drawer, setDrawer] = useState<DrawerKind>('none');
  const [manifest, setManifest] = useState<WaveManifest | null>(null);
  const [hourIdx, setHourIdx] = useState(0);
  const [marine, setMarine] = useState<MarinePointData | null>(null);
  const [tides, setTides] = useState<Tides | null>(null);
  const [showSurfChart, setShowSurfChart] = useState(false);
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<FieldLayer>(new FieldLayer('tocean-field'));
  const pinRef = useRef<maplibregl.Marker | null>(null);
  const userRef = useRef<maplibregl.Marker | null>(null);
  const activeFieldRef = useRef<{ grid: WeatherGrid; values: Float32Array } | null>(null);
  const layerRef = useRef<OceanLayer>(layer);
  const themeRef = useRef(theme);
  layerRef.current = layer;

  useClickOutside(drawer !== 'none', () => setDrawer('none'));

  useEffect(() => {
    const hash = place ? `#${place.lat.toFixed(2)},${place.lon.toFixed(2)},${layer}` : `#,,${layer}`;
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
  }, [place, layer]);

  useEffect(() => {
    fetchWaveManifest().then((m) => {
      setManifest(m);
      if (m) {
        const hrs = waveHours(m, layerRef.current);
        if (hrs.length) setHourIdx(nearestHourIndex(m.dir, hrs, Date.now()));
      }
    });
  }, []);

  useEffect(() => {
    const el = mapElRef.current;
    if (!el) return;
    const map = new maplibregl.Map({
      container: el,
      style: MAP_STYLES[theme].url,
      center: [-125, 32],
      zoom: 2.2,
      attributionControl: false,
      pitchWithRotate: false,
      dragRotate: false,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
    fieldRef.current.setOpacity(0.76);
    const attach = () => {
      const firstSymbol = map.getStyle()?.layers?.find((l) => l.type === 'symbol')?.id;
      if (!map.getLayer('tocean-field')) map.addLayer(fieldRef.current, firstSymbol);
      if (activeFieldRef.current) {
        fieldRef.current.setRamp(OCEAN_RAMPS[layerRef.current]);
        fieldRef.current.setField(activeFieldRef.current.grid, [activeFieldRef.current.values]);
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

  const hours = waveHours(manifest, layer);
  const clampedHourIdx = Math.min(Math.max(0, hourIdx), Math.max(0, hours.length - 1));

  useEffect(() => {
    if (!manifest || !mapInstance || !hours.length) return;
    const hour = hours[clampedHourIdx] ?? hours[0] ?? 0;
    let live = true;
    fetchWaveField(manifest, layer, hour).then((res) => {
      if (!live || !res) return;
      activeFieldRef.current = res;
      fieldRef.current.setRamp(OCEAN_RAMPS[layer]);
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
      setMarine(null);
      setTides(null);
      return;
    }
    let live = true;
    fetchMarinePoint(place.lat, place.lon).then((d) => {
      if (live) setMarine(d);
    });
    fetchTides(place.lon, place.lat, tideDay(Date.now()))
      .then((td) => {
        if (live) setTides(td);
      })
      .catch(() => {
        if (live) setTides(null);
      });
    return () => {
      live = false;
    };
  }, [place]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      if (patch.language && patch.language !== prev.language) setOceanLanguage(patch.language).catch(() => {});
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
    if (!Number.isFinite(v)) return '';
    if (layerRef.current === 'waveperiod') return `${v.toFixed(1)} ${oct('unitSec')}`;
    if (layerRef.current === 'seatemp') return `${v.toFixed(1)} °C`;
    return `${v.toFixed(1)} ${oct('unitM')}`;
  }, []);

  const forecastHour = hours[clampedHourIdx] ?? 0;
  const targetMs = manifest ? validTime(manifest.dir, forecastHour) : Date.now();
  const marineIdx = marine ? nearestIsoIndex(marine.times, targetMs) : 0;
  const waveM = marine?.waveHeightM[marineIdx];
  const periodS = marine?.wavePeriodS[marineIdx];
  const swellM = marine?.swellHeightM[marineIdx];
  const sstC = marine?.sstC[marineIdx];
  const curMs = marine?.currentSpeedMs[marineIdx];
  const curDir = marine?.currentDirDeg[marineIdx];
  const surf = useMemo(() => surfQualityLabel(waveM ?? NaN, periodS ?? NaN), [waveM, periodS, lang]);
  const sources = useMemo(() => getOceanSources(), [lang]);
  const fmtSst = (c: number | undefined) =>
    c === undefined || !Number.isFinite(c) ? '—' : settings.temp === 'F' ? `${Math.round(c * 1.8 + 32)}°F` : `${c.toFixed(1)}°C`;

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
          <Icon name={layer === 'waveperiod' ? 'period' : layer === 'swell' ? 'swell' : layer === 'seatemp' ? 'temperature' : 'wave'} size={20} />
          <span className="rail-sub">
            {layer === 'waveperiod'
              ? oct('railPeriod')
              : layer === 'swell'
                ? oct('railSwell')
                : layer === 'seatemp'
                  ? oct('railSst')
                  : oct('railWaves')}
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
              <strong>{surf.label}</strong>
              <span>{oct('surfScoreHour', { score: surf.score, hour: forecastHour })}</span>
            </div>
            <div className="sister-grid-2">
              <div className="sister-tile">
                <span>{oct('tileWaveSwell')}</span>
                <strong>{waveM !== undefined && Number.isFinite(waveM) ? `${waveM.toFixed(1)} ${oct('unitM')}` : '—'}</strong>
                <small>
                  {oct('tileSwellSub', {
                    swell: swellM !== undefined && Number.isFinite(swellM) ? `${swellM.toFixed(1)} ${oct('unitM')}` : '—',
                    dir: compassDir(marine?.waveDirDeg[marineIdx]),
                  })}
                </small>
              </div>
              <div className="sister-tile">
                <span>{oct('tilePeakPeriod')}</span>
                <strong>{periodS !== undefined && Number.isFinite(periodS) ? `${periodS.toFixed(1)} ${oct('unitSec')}` : '—'}</strong>
                <small>{oct('tilePeriodHint')}</small>
              </div>
              <div className="sister-tile">
                <span>{oct('tileCurrent')}</span>
                <strong>
                  {curMs !== undefined && Number.isFinite(curMs) ? `${(curMs * 1.944).toFixed(1)} ${oct('unitKt')}` : '—'}
                </strong>
                <small>{oct('tileCurrentFlow', { dir: compassDir(curDir) })}</small>
              </div>
              <div className="sister-tile">
                <span>{oct('tileSst')}</span>
                <strong>{fmtSst(sstC)}</strong>
                <small>{oct('tileSstSource')}</small>
              </div>
            </div>
          </div>

          {tides && <TideCurveSvg tides={tides} />}

          {marine && (
            <>
              <div className="season-card-toggles">
                <button
                  type="button"
                  className={`season-timeline-toggle ${showSurfChart ? 'active' : ''}`}
                  onClick={() => setShowSurfChart((v) => !v)}
                >
                  {showSurfChart ? oct('hideSurfWindow') : oct('showSurfWindow')}
                </button>
              </div>
              {showSurfChart && <SurfWindowChart marine={marine} />}
            </>
          )}
        </aside>
      )}

      <SisterScale
        title={layer === 'waveperiod' ? oct('unitSec') : layer === 'seatemp' ? '°C' : oct('unitM')}
        description={
          layer === 'waveperiod'
            ? oct('scalePeriodDesc')
            : layer === 'seatemp'
              ? oct('scaleSstDesc')
              : layer === 'swell'
                ? oct('scaleSwellDesc')
                : oct('scaleWaveDesc')
        }
        cells={layer === 'waveperiod' ? PERIOD_CELLS : layer === 'seatemp' ? SST_CELLS : WAVE_CELLS}
      />

      <section className="season-dock" aria-label={oct('timelineAria')}>
        <div className="season-slider-row">
          <div className="season-period-label">
            <span>{oct('forecastHourOffset', { hour: forecastHour })}</span>
            <small>
              {oct('layerSourceGfsWave')} {manifest?.dir ? `· ${manifest.dir.slice(0, 8)}` : ''}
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
              aria-label={oct('forecastHourAria')}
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
                    ['wave', 'wave', oct('layerWave'), oct('layerSourceGfsWave')],
                    ['swell', 'swell', oct('layerSwell'), oct('layerSourceGfsWave')],
                    ['waveperiod', 'period', oct('layerWavePeriod'), oct('layerSourceGfsWave')],
                    ['seatemp', 'temperature', oct('layerSeaTemp'), oct('layerSourceGfsWave')],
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
        appId="ocean"
        appName={oct('appName')}
        subtitle={oct('subtitle')}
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
