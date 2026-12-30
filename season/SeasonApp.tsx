import type { FeatureCollection } from 'geojson';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from '../src/components/TopBar';
import { formatCoords } from '../src/i18n';
import { useTheme } from '../src/state/useTheme';
import type { CityResult } from '../src/weather/citySearch';
import {
  isFavorite,
  loadFavorites,
  saveFavorites,
  toggleFavorite,
  type SavedLocation,
} from '../src/weather/favorites';
import { loadHome, saveHome, type Place } from '../src/weather/home';
import { loadSettings, saveSettings, type UserSettings } from '../src/weather/units';
import { SeasonBottomDock } from './components/SeasonBottomDock';
import { SeasonPlaceCard } from './components/SeasonPlaceCard';
import { SeasonSavedDrawer } from './components/SeasonSavedDrawer';
import { SeasonSettingsDrawer } from './components/SeasonSettingsDrawer';
import { SeasonSignalsDrawer } from './components/SeasonSignalsDrawer';
import {
  fetchEnsoPlume,
  fetchLongrangeField,
  fetchLongrangeManifest,
  fetchPlaceOutlook,
  pickRunForPeriod,
  type EnsoPlumeData,
  type LoadedRun,
  type PlacePeriodOutlooks,
} from './data/client';
import {
  fetchCpcOutlooks,
  fetchEnsoStatus,
  fetchMjo,
  fetchSeaIce,
  fetchSignalGrid,
  fetchSnow,
  fetchUsdm,
  SIGNAL_GRID,
  type CpcOutlooksData,
  type EnsoStatusData,
  type MjoData,
  type SeaIceData,
  type SignalOverlay,
  type SnowData,
} from './data/signals';
import { fetchSkillGrid, maskFieldBySkill, sampleSkillAt, seasonOfDate } from './data/skill';
import { setSeasonLanguage, st, useSeasonLanguage } from './i18n';
import { SeasonMap } from './map/SeasonMap';
import { PERIODS, type SeasonVar } from './types';

export function SeasonApp() {
  useSeasonLanguage();
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const theme = useTheme(settings.theme);

  const [favorites, setFavorites] = useState<SavedLocation[]>(() => loadFavorites());
  const [place, setPlace] = useState<Place | null>(() => loadHome());
  const [variable, setVariable] = useState<SeasonVar>('temp');
  const [periodIndex, setPeriodIndex] = useState(3); // Weeks 3–4
  const [drawer, setDrawer] = useState<'none' | 'saved' | 'signals' | 'settings'>('none');
  const [overlay, setOverlay] = useState<SignalOverlay>('none');
  const [toast, setToast] = useState<string | null>(null);

  const [s2sRun, setS2sRun] = useState<LoadedRun | null>(null);
  const [c3sRun, setC3sRun] = useState<LoadedRun | null>(null);
  const [cfsRun, setCfsRun] = useState<LoadedRun | null>(null);
  const [placeOutlooks, setPlaceOutlooks] = useState<PlacePeriodOutlooks | null>(null);
  const [activeSkillGrid, setActiveSkillGrid] = useState<Float32Array | null>(null);

  // Signals state
  const [ensoStatus, setEnsoStatus] = useState<EnsoStatusData | null>(null);
  const [ensoPlume, setEnsoPlume] = useState<EnsoPlumeData | null>(null);
  const [mjo, setMjo] = useState<MjoData | null>(null);
  const [seaIce, setSeaIce] = useState<SeaIceData | null>(null);
  const [snow, setSnow] = useState<SnowData | null>(null);
  const [usdm, setUsdm] = useState<FeatureCollection | null>(null);
  const [cpcOutlooks, setCpcOutlooks] = useState<CpcOutlooksData | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<SeasonMap | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const fieldCacheRef = useRef<Map<string, Float32Array>>(new Map());
  const skillCacheRef = useRef<Map<string, Float32Array | null>>(new Map());

  const selectPlace = useCallback((next: Place, fly = true) => {
    setPlace(next);
    saveHome(next);
    mapRef.current?.setPin(next.lon, next.lat);
    if (fly) mapRef.current?.flyTo(next.lon, next.lat);
  }, []);

  // Load manifests & signal summaries on mount
  useEffect(() => {
    const ac = new AbortController();
    fetchLongrangeManifest('s2s', 'gefs', ac.signal).then((r) => !ac.signal.aborted && r && setS2sRun(r));
    fetchLongrangeManifest('c3s', 'c3s', ac.signal).then((r) => !ac.signal.aborted && r && setC3sRun(r));
    fetchLongrangeManifest('seasonal', 'cfs', ac.signal).then((r) => !ac.signal.aborted && r && setCfsRun(r));
    fetchEnsoStatus(ac.signal).then((d) => !ac.signal.aborted && d && setEnsoStatus(d));
    fetchEnsoPlume(ac.signal).then((d) => !ac.signal.aborted && d && setEnsoPlume(d));
    fetchMjo(ac.signal).then((d) => !ac.signal.aborted && d && setMjo(d));
    fetchSeaIce(ac.signal).then((d) => !ac.signal.aborted && d && setSeaIce(d));
    fetchSnow(ac.signal).then((d) => !ac.signal.aborted && d && setSnow(d));
    fetchUsdm(ac.signal).then((d) => !ac.signal.aborted && d && setUsdm(d));
    fetchCpcOutlooks(ac.signal).then((d) => !ac.signal.aborted && d && setCpcOutlooks(d));
    return () => ac.abort();
  }, []);

  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el) return;
    const map = new SeasonMap(el, theme, {
      onTap: (lon, lat) => {
        selectPlace({ lon, lat, label: formatCoords(lat, lon) }, false);
      },
    });
    mapRef.current = map;
    const initial = loadHome();
    if (initial) {
      map.setPin(initial.lon, initial.lat);
      map.flyTo(initial.lon, initial.lat, 3.8);
    }
    return () => {
      map.destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mapRef.current?.setTheme(theme);
  }, [theme]);

  const activePeriod = PERIODS[periodIndex] ?? PERIODS[0];
  const activeRun = pickRunForPeriod(activePeriod.id, { s2s: s2sRun, c3s: c3sRun, cfs: cfsRun });
  const currentSeason = seasonOfDate();

  // Load skill grid for active (season, variable, period)
  useEffect(() => {
    const key = `${currentSeason}:${variable}:${activePeriod.id}`;
    if (skillCacheRef.current.has(key)) {
      setActiveSkillGrid(skillCacheRef.current.get(key) ?? null);
      return;
    }
    const ac = new AbortController();
    fetchSkillGrid(currentSeason, variable, activePeriod.id, ac.signal).then((grid) => {
      if (ac.signal.aborted) return;
      skillCacheRef.current.set(key, grid);
      setActiveSkillGrid(grid);
    });
    return () => ac.abort();
  }, [currentSeason, variable, activePeriod.id]);

  // Render active map layer (forecast field masked by skill, OR SST/Soil signal grid) + GeoJSON overlays
  useEffect(() => {
    mapRef.current?.setUsdm(overlay === 'usdm' ? usdm : null);
    mapRef.current?.setCpc(
      overlay === 'cpc' ? (variable === 'temp' ? cpcOutlooks?.wk34_temp ?? null : cpcOutlooks?.wk34_precip ?? null) : null,
    );

    if (overlay === 'sst' || overlay === 'soil') {
      const cacheKey = `signal:${overlay}`;
      const cached = fieldCacheRef.current.get(cacheKey);
      if (cached) {
        mapRef.current?.setField(SIGNAL_GRID, cached, overlay);
        return;
      }
      const ac = new AbortController();
      fetchSignalGrid(overlay, ac.signal).then((vals) => {
        if (ac.signal.aborted || !vals) return;
        fieldCacheRef.current.set(cacheKey, vals);
        mapRef.current?.setField(SIGNAL_GRID, vals, overlay);
      });
      return () => ac.abort();
    }

    if (!activeRun) {
      mapRef.current?.clearField();
      return;
    }
    const { baseUrl, manifest } = activeRun;
    const cacheKey = `${manifest.model}:${manifest.run}:${variable}:${activePeriod.id}`;
    const apply = (values: Float32Array) => {
      const masked = activeSkillGrid ? maskFieldBySkill(values, activeSkillGrid, 0) : values;
      mapRef.current?.setField(manifest.grid, masked, variable);
    };
    const cached = fieldCacheRef.current.get(cacheKey);
    if (cached) {
      apply(cached);
      return;
    }
    const ac = new AbortController();
    fetchLongrangeField(baseUrl, manifest, variable, activePeriod.id, ac.signal)
      .then((values) => {
        if (ac.signal.aborted) return;
        fieldCacheRef.current.set(cacheKey, values);
        apply(values);
      })
      .catch(() => {
        if (!ac.signal.aborted) mapRef.current?.clearField();
      });
    return () => ac.abort();
  }, [activeRun, variable, activePeriod.id, activeSkillGrid, overlay, usdm, cpcOutlooks]);

  // Fetch and merge place outlooks across CFSv2, C3S, and GEFS
  useEffect(() => {
    if (!place || (!s2sRun && !c3sRun && !cfsRun)) {
      setPlaceOutlooks(null);
      return;
    }
    const ac = new AbortController();
    const order = [cfsRun, c3sRun, s2sRun].filter((r): r is LoadedRun => r !== null);
    Promise.all(order.map((r) => fetchPlaceOutlook(r.baseUrl, r.manifest, place.lon, place.lat, ac.signal))).then(
      (parts) => {
        if (ac.signal.aborted) return;
        const merged: PlacePeriodOutlooks = {};
        for (const p of parts) {
          if (p) Object.assign(merged, p);
        }
        setPlaceOutlooks(Object.keys(merged).length > 0 ? merged : null);
      },
    );
    return () => ac.abort();
  }, [place, s2sRun, c3sRun, cfsRun]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      if (patch.language !== undefined && patch.language !== prev.language) {
        void setSeasonLanguage(patch.language);
      }
      return next;
    });
  }, []);

  const handlePickCity = useCallback(
    (city: CityResult) => {
      selectPlace({ lon: city.lon, lat: city.lat, label: city.name, subtitle: city.subtitle }, true);
    },
    [selectPlace],
  );

  const handleLocate = useCallback(() => {
    if (!navigator.geolocation) {
      setToast(st('locationDenied'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        selectPlace({ lon, lat, label: formatCoords(lat, lon), located: true }, true);
      },
      () => setToast(st('locationDenied')),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }, [selectPlace]);

  const handleToggleSave = useCallback(() => {
    if (!place) return;
    setFavorites((prev) => {
      const next = toggleFavorite(prev, {
        name: place.label,
        subtitle: place.subtitle,
        lon: place.lon,
        lat: place.lat,
      });
      saveFavorites(next);
      return next;
    });
  }, [place]);

  const handleRemoveFavorite = useCallback((loc: SavedLocation) => {
    setFavorites((prev) => {
      const next = prev.filter((item) => item.id !== loc.id);
      saveFavorites(next);
      return next;
    });
  }, []);

  const activeMeta = activeRun?.manifest.periods.find((p) => p.id === activePeriod.id);
  const dateRange = activeMeta
    ? activeMeta.label ?? `${activeMeta.start.slice(5)} – ${activeMeta.end.slice(5)}`
    : undefined;
  const placeSkillRpss = place && activeSkillGrid ? sampleSkillAt(activeSkillGrid, place.lon, place.lat) : null;

  return (
    <div className="app-shell">
      <div ref={mapContainerRef} className="map-stage" />

      <TopBar
        searchRef={searchRef}
        favoriteCount={favorites.length}
        onPick={handlePickCity}
        onOpenFavorites={() => setDrawer('saved')}
        onLocate={handleLocate}
      />

      {toast && <div className="season-toast">{toast}</div>}

      {place && (
        <SeasonPlaceCard
          place={place}
          saved={isFavorite(favorites, place.lon, place.lat)}
          variable={variable}
          tempUnit={settings.temp}
          periodIndex={periodIndex}
          manifest={activeRun?.manifest ?? null}
          outlooks={placeOutlooks}
          skillRpss={placeSkillRpss}
          onSelectPeriod={setPeriodIndex}
          onToggleSave={handleToggleSave}
          onClose={() => {
            setPlace(null);
            mapRef.current?.clearPin();
          }}
        />
      )}

      <SeasonBottomDock
        variable={variable}
        overlay={overlay}
        periodIndex={periodIndex}
        dateRange={dateRange}
        onVariable={setVariable}
        onPeriodIndex={setPeriodIndex}
        onOpenSignals={() => setDrawer('signals')}
        onOpenSettings={() => setDrawer('settings')}
      />

      <SeasonSavedDrawer
        open={drawer === 'saved'}
        favorites={favorites}
        onPick={(loc) => {
          selectPlace({ lon: loc.lon, lat: loc.lat, label: loc.name, subtitle: loc.subtitle }, true);
          setDrawer('none');
        }}
        onRemove={handleRemoveFavorite}
        onClose={() => setDrawer('none')}
      />

      <SeasonSignalsDrawer
        open={drawer === 'signals'}
        ensoStatus={ensoStatus}
        ensoPlume={ensoPlume}
        mjo={mjo}
        seaIce={seaIce}
        snow={snow}
        overlay={overlay}
        onOverlay={setOverlay}
        onClose={() => setDrawer('none')}
      />

      <SeasonSettingsDrawer
        open={drawer === 'settings'}
        settings={settings}
        onUpdate={updateSettings}
        onClose={() => setDrawer('none')}
      />
    </div>
  );
}
