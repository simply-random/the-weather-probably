import type { FeatureCollection } from 'geojson';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TopBar } from '../src/components/TopBar';
import { formatCoords } from '../src/i18n';
import { useClickOutside } from '../src/state/useClickOutside';
import { useTheme } from '../src/state/useTheme';
import type { CityResult } from '../src/weather/citySearch';
import {
  isFavorite,
  loadFavorites,
  mergeFavorites,
  saveFavorites,
  toggleFavorite,
  type SavedLocation,
} from '../src/weather/favorites';
import { sampleField } from '../src/weather/fieldData';
import { isSameCoord } from '../src/map/mapMarkers';
import { loadHere, loadHome, saveHere, saveHome, type Place } from '../src/weather/home';
import type { WeatherGrid } from '../src/weather/types';
import { loadSettings, saveSettings, type UserSettings } from '../src/weather/units';
import { SeasonActionRail } from './components/SeasonActionRail';
import { SeasonBottomDock } from './components/SeasonBottomDock';
import { SeasonLegend } from './components/SeasonLegend';
import { SeasonPlaceCard } from './components/SeasonPlaceCard';
import { SeasonSavedDrawer, type SavedPlaceChip } from './components/SeasonSavedDrawer';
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
  compareModels,
  droughtAtPoint,
  ensoContextNote,
  fetchEnsoComposite,
  fetchMonthlyNormalTemp,
  pickCpcForPeriod,
  polarVortexContextNote,
  sampleNormalTemp,
} from './data/context';
import { chipTint } from './data/ramps';
import {
  fetchAoNao,
  fetchCpcOutlooks,
  fetchEnsoStatus,
  fetchMjo,
  fetchPolarVortex,
  fetchSeaIce,
  fetchSignalGrid,
  fetchSnow,
  fetchTeleconnections,
  fetchUsdm,
  SIGNAL_GRID,
  type AoNaoData,
  type CpcOutlooksData,
  type EnsoStatusData,
  type MjoData,
  type PolarVortexData,
  type SeaIceData,
  type SignalOverlay,
  type SnowData,
  type TeleconnectionsData,
} from './data/signals';
import { fetchSkillGrid, maskFieldBySkill, sampleSkillAt, seasonOfDate } from './data/skill';
import { formatSeasonHash, parseSeasonHash } from './data/urlState';
import { setSeasonLanguage, st, useSeasonLanguage } from './i18n';
import { SeasonMap } from './map/SeasonMap';
import { PERIODS, type SeasonVar } from './types';

function targetMonthForPeriod(meta: { start: string } | undefined): number {
  if (meta?.start) {
    const m = Number(meta.start.slice(5, 7));
    if (m >= 1 && m <= 12) return m;
  }
  return new Date().getUTCMonth() + 1;
}

export function SeasonApp() {
  useSeasonLanguage();
  const initialHash = useRef(parseSeasonHash(window.location.hash));
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const theme = useTheme(settings.theme);

  const [favorites, setFavorites] = useState<SavedLocation[]>(() => loadFavorites());
  const [here, setHere] = useState<Place | null>(() => loadHere());
  const [place, setPlace] = useState<Place | null>(() => {
    const h = initialHash.current;
    if (h.lat !== undefined && h.lon !== undefined) {
      return { lat: h.lat, lon: h.lon, label: formatCoords(h.lat, h.lon) };
    }
    return loadHome();
  });
  const [variable, setVariable] = useState<SeasonVar>(() => initialHash.current.variable ?? 'temp');
  const [periodIndex, setPeriodIndex] = useState(() => initialHash.current.periodIndex ?? 3);
  const [drawer, setDrawer] = useState<'none' | 'saved' | 'signals' | 'settings'>('none');
  const [overlay, setOverlay] = useState<SignalOverlay>(() => initialHash.current.overlay ?? 'none');
  const [toast, setToast] = useState<string | null>(null);
  const [hoverText, setHoverText] = useState<string | null>(null);

  const [s2sRun, setS2sRun] = useState<LoadedRun | null>(null);
  const [c3sRun, setC3sRun] = useState<LoadedRun | null>(null);
  const [cfsRun, setCfsRun] = useState<LoadedRun | null>(null);
  const [placeOutlooks, setPlaceOutlooks] = useState<PlacePeriodOutlooks | null>(null);
  const [c3sPlaceOutlooks, setC3sPlaceOutlooks] = useState<PlacePeriodOutlooks | null>(null);
  const [cfsPlaceOutlooks, setCfsPlaceOutlooks] = useState<PlacePeriodOutlooks | null>(null);
  const [activeSkillGrid, setActiveSkillGrid] = useState<Float32Array | null>(null);
  const [normalTempGrid, setNormalTempGrid] = useState<Float32Array | null>(null);
  const [ensoCompGrid, setEnsoCompGrid] = useState<Float32Array | null>(null);
  const [savedSummaries, setSavedSummaries] = useState<Record<string, SavedPlaceChip>>({});

  // Signals state
  const [ensoStatus, setEnsoStatus] = useState<EnsoStatusData | null>(null);
  const [ensoPlume, setEnsoPlume] = useState<EnsoPlumeData | null>(null);
  const [polarVortex, setPolarVortex] = useState<PolarVortexData | null>(null);
  const [aoNao, setAoNao] = useState<AoNaoData | null>(null);
  const [teleconnections, setTeleconnections] = useState<TeleconnectionsData | null>(null);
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
  const activeGridRef = useRef<{ grid: WeatherGrid; values: Float32Array; kind: SeasonVar | 'sst' | 'soil' | 'past30' } | null>(null);

  const selectPlace = useCallback((next: Place, fly = true) => {
    setPlace(next);
    saveHome(next);
    if (fly) mapRef.current?.flyTo(next.lon, next.lat);
  }, []);

  useEffect(() => saveHere(here), [here]);

  // Refresh user location silently if permission was already granted
  useEffect(() => {
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        if (p.state === 'granted') {
          navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
              const next: Place = {
                lon: coords.longitude,
                lat: coords.latitude,
                label: formatCoords(coords.latitude, coords.longitude),
                located: true,
              };
              setHere((prev) => (isSameCoord(prev, next) ? prev : next));
            },
            () => {},
            { enableHighAccuracy: false, timeout: 8000 },
          );
        } else if (p.state === 'denied') {
          setHere(null);
        }
      })
      .catch(() => {});
  }, []);

  // Load manifests & signal summaries on mount
  useEffect(() => {
    const ac = new AbortController();
    fetchLongrangeManifest('s2s', 'gefs', ac.signal).then((r) => !ac.signal.aborted && r && setS2sRun(r));
    fetchLongrangeManifest('c3s', 'c3s', ac.signal).then((r) => !ac.signal.aborted && r && setC3sRun(r));
    fetchLongrangeManifest('seasonal', 'cfs', ac.signal).then((r) => !ac.signal.aborted && r && setCfsRun(r));
    fetchEnsoStatus(ac.signal).then((d) => !ac.signal.aborted && d && setEnsoStatus(d));
    fetchEnsoPlume(ac.signal).then((d) => !ac.signal.aborted && d && setEnsoPlume(d));
    fetchPolarVortex(ac.signal).then((d) => !ac.signal.aborted && d && setPolarVortex(d));
    fetchAoNao(ac.signal).then((d) => !ac.signal.aborted && d && setAoNao(d));
    fetchTeleconnections(ac.signal).then((d) => !ac.signal.aborted && d && setTeleconnections(d));
    fetchMjo(ac.signal).then((d) => !ac.signal.aborted && d && setMjo(d));
    fetchSeaIce(ac.signal).then((d) => !ac.signal.aborted && d && setSeaIce(d));
    fetchSnow(ac.signal).then((d) => !ac.signal.aborted && d && setSnow(d));
    fetchUsdm(ac.signal).then((d) => !ac.signal.aborted && d && setUsdm(d));
    fetchCpcOutlooks(ac.signal).then((d) => !ac.signal.aborted && d && setCpcOutlooks(d));
    return () => ac.abort();
  }, []);

  const formatHover = useCallback((lon: number, lat: number) => {
    const cur = activeGridRef.current;
    if (!cur) {
      setHoverText(null);
      return;
    }
    const v = sampleField(cur.values, cur.grid, lon, lat);
    if (!Number.isFinite(v)) {
      setHoverText(null);
      return;
    }
    if (cur.kind === 'sst') {
      setHoverText(`SST ${v >= 0 ? '+' : ''}${v.toFixed(1)} °C`);
    } else if (cur.kind === 'past30') {
      setHoverText(`${st('overlayPast30')}: ${v >= 0 ? '+' : ''}${v.toFixed(1)} °C`);
    } else if (cur.kind === 'soil') {
      setHoverText(`Soil ${v >= 0 ? '+' : ''}${Math.round(v)} mm`);
    } else if (Math.abs(v) < 40) {
      setHoverText(st('equalChances'));
    } else {
      const pct = Math.round(Math.abs(v) / 5) * 5;
      const word =
        cur.kind === 'temp'
          ? v > 0
            ? st('warmer')
            : st('colder')
          : v > 0
            ? st('wetter')
            : st('drier');
      setHoverText(`${word} ${pct}%`);
    }
  }, []);

  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el) return;
    const map = new SeasonMap(el, theme, {
      onTap: (lon, lat) => {
        selectPlace({ lon, lat, label: formatCoords(lat, lon) }, false);
      },
      onCpcTap: (label) => setToast(label),
      onHover: formatHover,
      onHoverEnd: () => setHoverText(null),
    });
    mapRef.current = map;
    const initial = place;
    const initialUser = here ?? (initial?.located ? initial : null);
    map.setUserLocation(initialUser);
    if (initial) {
      if (!initial.located && !isSameCoord(initial, initialUser)) {
        map.setPin(initial.lon, initial.lat);
      }
      map.flyTo(initial.lon, initial.lat, 3.8);
    }
    return () => {
      map.destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const userLoc = here ?? (place?.located ? place : null);
  useEffect(() => {
    mapRef.current?.setUserLocation(userLoc);
  }, [userLoc]);

  useEffect(() => {
    if (place && !place.located && !isSameCoord(place, userLoc)) {
      mapRef.current?.setPin(place.lon, place.lat);
    } else {
      mapRef.current?.clearPin();
    }
  }, [place, userLoc]);

  useEffect(() => {
    mapRef.current?.setTheme(theme);
  }, [theme]);

  // Keyboard shortcuts: Left/Right step periods, T/P toggle variable, Escape closes drawers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        setDrawer('none');
      } else if (e.key === 'ArrowRight') {
        setPeriodIndex((i) => Math.min(PERIODS.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setPeriodIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 't' || e.key === 'T') {
        setVariable('temp');
      } else if (e.key === 'p' || e.key === 'P') {
        setVariable('precip');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const activePeriod = PERIODS[periodIndex] ?? PERIODS[0];
  const activeRun = pickRunForPeriod(activePeriod.id, { s2s: s2sRun, c3s: c3sRun, cfs: cfsRun });
  const activeMeta = activeRun?.manifest.periods.find((p) => p.id === activePeriod.id);
  const currentSeason = seasonOfDate();

  // Sync shareable URL hash
  useEffect(() => {
    const nextHash = formatSeasonHash({
      lat: place?.lat,
      lon: place?.lon,
      periodId: activePeriod.id,
      variable,
      overlay,
    });
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }, [place?.lat, place?.lon, activePeriod.id, variable, overlay]);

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

  // Load monthly normal temperature for the active period's month
  const targetMonth = targetMonthForPeriod(activeMeta);
  useEffect(() => {
    const ac = new AbortController();
    fetchMonthlyNormalTemp(targetMonth, ac.signal).then((g) => {
      if (!ac.signal.aborted) setNormalTempGrid(g);
    });
    return () => ac.abort();
  }, [targetMonth]);

  // Load empirical ENSO composite when El Niño / La Niña is active
  useEffect(() => {
    const ssta = ensoStatus?.nino34Ssta;
    if (ssta === null || ssta === undefined || Math.abs(ssta) < 0.5) {
      setEnsoCompGrid(null);
      return;
    }
    const phase = ssta >= 0.5 ? 'el_nino' : 'la_nina';
    const ac = new AbortController();
    fetchEnsoComposite(phase, currentSeason, ac.signal).then((g) => {
      if (!ac.signal.aborted) setEnsoCompGrid(g);
    });
    return () => ac.abort();
  }, [ensoStatus?.nino34Ssta, currentSeason]);

  // Populate Saved Places outlook chips when Saved drawer is open
  useEffect(() => {
    if (drawer !== 'saved' || !activeRun || !favorites.length) return;
    const ac = new AbortController();
    Promise.all(
      favorites.map(async (loc) => {
        const out = await fetchPlaceOutlook(activeRun.baseUrl, activeRun.manifest, loc.lon, loc.lat, ac.signal);
        const o = out?.[activePeriod.id]?.[variable];
        if (!o) return null;
        const pNear = 100 - o.pBelow - o.pAbove;
        let text = st('equalChances');
        if (o.pAbove >= 40 && o.pAbove >= o.pBelow && o.pAbove >= pNear) {
          text = `${variable === 'temp' ? st('warmer') : st('wetter')} ${Math.round(o.pAbove / 5) * 5}%`;
        } else if (o.pBelow >= 40 && o.pBelow > o.pAbove && o.pBelow >= pNear) {
          text = `${variable === 'temp' ? st('colder') : st('drier')} ${Math.round(o.pBelow / 5) * 5}%`;
        }
        return [loc.id, { text, color: chipTint(variable, o.pBelow, o.pAbove) }] as const;
      }),
    ).then((entries) => {
      if (ac.signal.aborted) return;
      const next: Record<string, SavedPlaceChip> = {};
      for (const e of entries) if (e) next[e[0]] = e[1];
      setSavedSummaries(next);
    });
    return () => ac.abort();
  }, [drawer, activeRun, favorites, activePeriod.id, variable]);

  // Render active map layer + GeoJSON overlays
  useEffect(() => {
    mapRef.current?.setUsdm(overlay === 'usdm' ? usdm : null);
    mapRef.current?.setCpc(overlay === 'cpc' ? pickCpcForPeriod(cpcOutlooks, activePeriod.id, variable) : null);

    if (overlay === 'sst' || overlay === 'soil' || overlay === 'past30') {
      const cacheKey = `signal:${overlay}`;
      const cached = fieldCacheRef.current.get(cacheKey);
      if (cached) {
        activeGridRef.current = { grid: SIGNAL_GRID, values: cached, kind: overlay };
        mapRef.current?.setField(SIGNAL_GRID, cached, overlay);
        return;
      }
      const ac = new AbortController();
      fetchSignalGrid(overlay, ac.signal).then((vals) => {
        if (ac.signal.aborted || !vals) return;
        fieldCacheRef.current.set(cacheKey, vals);
        activeGridRef.current = { grid: SIGNAL_GRID, values: vals, kind: overlay };
        mapRef.current?.setField(SIGNAL_GRID, vals, overlay);
      });
      return () => ac.abort();
    }

    if (!activeRun) {
      activeGridRef.current = null;
      mapRef.current?.clearField();
      return;
    }
    const { baseUrl, manifest } = activeRun;
    const cacheKey = `${manifest.model}:${manifest.run}:${variable}:${activePeriod.id}`;
    const apply = (values: Float32Array) => {
      const masked = activeSkillGrid ? maskFieldBySkill(values, activeSkillGrid, 0) : values;
      activeGridRef.current = { grid: manifest.grid, values: masked, kind: variable };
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
        if (!ac.signal.aborted) {
          activeGridRef.current = null;
          mapRef.current?.clearField();
        }
      });
    return () => ac.abort();
  }, [activeRun, variable, activePeriod.id, activeSkillGrid, overlay, usdm, cpcOutlooks]);

  // Fetch and merge place outlooks across CFSv2, C3S, and GEFS (keeping C3S & CFS separate for agreement)
  useEffect(() => {
    if (!place || (!s2sRun && !c3sRun && !cfsRun)) {
      setPlaceOutlooks(null);
      setC3sPlaceOutlooks(null);
      setCfsPlaceOutlooks(null);
      return;
    }
    const ac = new AbortController();
    Promise.all([
      cfsRun ? fetchPlaceOutlook(cfsRun.baseUrl, cfsRun.manifest, place.lon, place.lat, ac.signal) : Promise.resolve(null),
      c3sRun ? fetchPlaceOutlook(c3sRun.baseUrl, c3sRun.manifest, place.lon, place.lat, ac.signal) : Promise.resolve(null),
      s2sRun ? fetchPlaceOutlook(s2sRun.baseUrl, s2sRun.manifest, place.lon, place.lat, ac.signal) : Promise.resolve(null),
    ]).then(([cfsP, c3sP, s2sP]) => {
      if (ac.signal.aborted) return;
      setCfsPlaceOutlooks(cfsP);
      setC3sPlaceOutlooks(c3sP);
      const merged: PlacePeriodOutlooks = {};
      if (cfsP) Object.assign(merged, cfsP);
      if (c3sP) Object.assign(merged, c3sP);
      if (s2sP) Object.assign(merged, s2sP);
      setPlaceOutlooks(Object.keys(merged).length > 0 ? merged : null);
    });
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
        const next: Place = { lon, lat, label: formatCoords(lat, lon), located: true };
        setHere(next);
        selectPlace(next, true);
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

  const dateRange = activeMeta
    ? activeMeta.label ?? `${activeMeta.start.slice(5)} – ${activeMeta.end.slice(5)}`
    : undefined;
  const placeSkillRpss = place && activeSkillGrid ? sampleSkillAt(activeSkillGrid, place.lon, place.lat) : null;
  const usualTemp =
    place && normalTempGrid ? sampleNormalTemp(normalTempGrid, place.lon, place.lat, settings.temp) : null;
  const modelAgreement = compareModels(activePeriod.id, variable, c3sPlaceOutlooks, cfsPlaceOutlooks);
  const droughtLevel = place ? droughtAtPoint(usdm, place.lon, place.lat) : null;
  const ensoHint = place ? ensoContextNote(ensoStatus, place.lat, place.lon, ensoCompGrid) : null;
  const vortexHint = place ? polarVortexContextNote(polarVortex, place.lat) : null;

  useClickOutside(drawer !== 'none', () => setDrawer('none'));

  return (
    <div className={`app-shell ${drawer !== 'none' ? 'drawer-open' : ''}`}>
      <div ref={mapContainerRef} className="map-stage" />

      <TopBar
        searchRef={searchRef}
        favoriteCount={favorites.length}
        onPick={handlePickCity}
        onOpenFavorites={() => setDrawer((d) => (d === 'saved' ? 'none' : 'saved'))}
        onLocate={handleLocate}
      />

      {hoverText && <div className="season-hover-pill">{hoverText}</div>}
      {toast && <div className="season-toast">{toast}</div>}

      <SeasonActionRail
        variable={variable}
        overlay={overlay}
        signalsOpen={drawer === 'signals'}
        settingsOpen={drawer === 'settings'}
        onSelectLayer={(v) => {
          setVariable(v);
          setOverlay('none');
        }}
        onOpenSignals={() => setDrawer((d) => (d === 'signals' ? 'none' : 'signals'))}
        onOpenSettings={() => setDrawer((d) => (d === 'settings' ? 'none' : 'settings'))}
        onZoom={(delta) => mapRef.current?.zoomBy(delta)}
      />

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
          usualTemp={usualTemp}
          modelAgreement={modelAgreement}
          droughtLevel={droughtLevel}
          ensoHint={ensoHint}
          vortexHint={vortexHint}
          onSelectPeriod={setPeriodIndex}
          onToggleSave={handleToggleSave}
          onClose={() => {
            setPlace(null);
            mapRef.current?.clearPin();
          }}
        />
      )}

      <SeasonLegend variable={variable} overlay={overlay} />

      <SeasonBottomDock
        periodIndex={periodIndex}
        dateRange={dateRange}
        onPeriodIndex={setPeriodIndex}
      />

      <SeasonSavedDrawer
        open={drawer === 'saved'}
        favorites={favorites}
        summaries={savedSummaries}
        onPick={(loc) => {
          selectPlace({ lon: loc.lon, lat: loc.lat, label: loc.name, subtitle: loc.subtitle }, true);
          setDrawer('none');
        }}
        onRemove={handleRemoveFavorite}
        onImport={(incoming) => {
          setFavorites((prev) => {
            const next = mergeFavorites(prev, incoming);
            saveFavorites(next);
            return next;
          });
        }}
        onToast={setToast}
        onClose={() => setDrawer('none')}
      />

      <SeasonSignalsDrawer
        open={drawer === 'signals'}
        ensoStatus={ensoStatus}
        ensoPlume={ensoPlume}
        polarVortex={polarVortex}
        aoNao={aoNao}
        teleconnections={teleconnections}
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
