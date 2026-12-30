import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HoverReadout } from '../src/components/HoverReadout';
import { TopBar } from '../src/components/TopBar';
import { formatCoords } from '../src/i18n';
import { useClickOutside } from '../src/state/useClickOutside';
import { useMouse } from '../src/state/useDesktop';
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
import { loadHere, loadHome, saveHere, saveHome, type Place } from '../src/weather/home';
import { loadSettings, saveSettings, type UserSettings } from '../src/weather/units';
import { ClimateActionRail } from './components/ClimateActionRail';
import { ClimateBottomDock } from './components/ClimateBottomDock';
import { ClimateLayersDrawer } from './components/ClimateLayersDrawer';
import { ClimateLegend } from './components/ClimateLegend';
import { ClimateOverviewDrawer } from './components/ClimateOverviewDrawer';
import { ClimatePlaceCard } from './components/ClimatePlaceCard';
import { ClimateSavedDrawer } from './components/ClimateSavedDrawer';
import { ClimateSettingsDrawer } from './components/ClimateSettingsDrawer';
import { findClimateAnalog, type AnalogCity } from './data/analogs';
import {
  fetchBaselineGrids,
  fetchClimateField,
  fetchClimateManifest,
  fetchHistoryStripes,
  fetchPlaceClimate,
  type BaselineGrids,
  type ClimateManifest,
  type HistoryStripesData,
  type PlaceClimateSummary,
} from './data/client';
import { formatClimateHash, parseClimateHash } from './data/urlState';
import { ct, setClimateLanguage, useClimateLanguage } from './i18n';
import { ClimateMap } from './map/ClimateMap';
import { DECADES, type ClimateDecade, type ClimateMapLayer, type ClimateScenario } from './types';

type DrawerKind = 'none' | 'layers' | 'overview' | 'settings' | 'saved';

function formatHoverVal(val: number, layer: ClimateMapLayer, unit: 'C' | 'F'): string {
  if (!Number.isFinite(val)) return '';
  if (layer === 'temp_anom' || layer === 'summer_anom' || layer === 'winter_anom') {
    const v = unit === 'F' ? val * 1.8 : val;
    return `${v >= 0 ? '+' : ''}${v.toFixed(1)}°${unit}`;
  }
  if (layer === 'precip_pct') {
    const r = Math.round(val);
    return `${r >= 0 ? '+' : ''}${r}%`;
  }
  const r = Math.round(val);
  return `${r >= 0 ? '+' : ''}${r} d/yr`;
}

export function ClimateApp() {
  useClimateLanguage();
  const initialHash = useRef(parseClimateHash(window.location.hash));
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  const theme = useTheme(settings.theme);
  const mouse = useMouse();

  const [favorites, setFavorites] = useState<SavedLocation[]>(() => loadFavorites());
  const [here, setHere] = useState<Place | null>(() => loadHere());
  const [place, setPlace] = useState<Place | null>(() => {
    const h = initialHash.current;
    if (h.lat !== undefined && h.lon !== undefined) {
      return { lat: h.lat, lon: h.lon, label: formatCoords(h.lat, h.lon) };
    }
    return loadHome();
  });

  const [scenario, setScenario] = useState<ClimateScenario>(() => initialHash.current.scenario ?? 'ssp245');
  const [decade, setDecade] = useState<ClimateDecade>(() => initialHash.current.decade ?? 2070);
  const [layer, setLayer] = useState<ClimateMapLayer>(() => initialHash.current.layer ?? 'temp_anom');

  const [manifest, setManifest] = useState<ClimateManifest | null>(null);
  const [baseline, setBaseline] = useState<BaselineGrids | null>(null);
  const [stripes, setStripes] = useState<HistoryStripesData | null>(null);
  const [activeField, setActiveField] = useState<Float32Array | null>(null);
  const [placeSummary, setPlaceSummary] = useState<PlaceClimateSummary | null>(null);
  const [loadingPlace, setLoadingPlace] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showAnalogLink, setShowAnalogLink] = useState(true);

  const [drawer, setDrawer] = useState<DrawerKind>('none');
  const [mapInstance, setMapInstance] = useState<ClimateMap['map'] | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<ClimateMap | null>(null);
  const activeFieldRef = useRef<Float32Array | null>(null);
  const manifestRef = useRef<ClimateManifest | null>(null);
  const layerRef = useRef<ClimateMapLayer>(layer);
  const unitRef = useRef<'C' | 'F'>(settings.temp);

  activeFieldRef.current = activeField;
  manifestRef.current = manifest;
  layerRef.current = layer;
  unitRef.current = settings.temp;

  useClickOutside(drawer !== 'none', () => setDrawer('none'));

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Persist URL hash
  useEffect(() => {
    const nextHash = formatClimateHash({
      lat: place?.lat,
      lon: place?.lon,
      scenario,
      decade,
      layer,
    });
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }, [place, scenario, decade, layer]);

  // Load manifest, baseline grids, and warming stripes once
  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchClimateManifest(), fetchHistoryStripes().catch(() => null)])
      .then(async ([m, st]) => {
        if (cancelled) return;
        setManifest(m);
        setStripes(st);
        const base = await fetchBaselineGrids(m);
        if (!cancelled) setBaseline(base);
      })
      .catch((err) => {
        if (!cancelled) setToast(err instanceof Error ? err.message : ct('loadError'));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Load active map field when scenario/decade/layer changes
  useEffect(() => {
    if (!manifest) return;
    let cancelled = false;
    fetchClimateField(manifest, scenario, decade, layer)
      .then((arr) => {
        if (cancelled) return;
        setActiveField(arr);
        mapRef.current?.setField(manifest.grid, arr, layer);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [manifest, scenario, decade, layer]);

  // Load place summary when place/scenario/decade changes
  useEffect(() => {
    if (!manifest || !baseline || !place) {
      setPlaceSummary(null);
      return;
    }
    let cancelled = false;
    setLoadingPlace(true);
    fetchPlaceClimate(manifest, baseline, scenario, decade, place.lat, place.lon)
      .then((summary) => {
        if (!cancelled) setPlaceSummary(summary);
      })
      .catch(() => {
        if (!cancelled) setPlaceSummary(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPlace(false);
      });
    return () => {
      cancelled = true;
    };
  }, [manifest, baseline, place, scenario, decade]);

  // Compute Climate Analog City
  const analog: AnalogCity | null = useMemo(() => {
    if (!baseline || !placeSummary) return null;
    const a = placeSummary.active;
    const futSummer = placeSummary.baselineSummer + a.summerAnom;
    const futWinter = placeSummary.baselineWinter + a.winterAnom;
    const futPrecip = placeSummary.baselinePrecip * (1 + a.precipPct / 100);
    return findClimateAnalog(baseline, placeSummary.lat, placeSummary.lon, futSummer, futWinter, futPrecip);
  }, [baseline, placeSummary]);

  // Sync analog link on map
  useEffect(() => {
    if (showAnalogLink && place && analog) {
      mapRef.current?.setAnalogLink(place, analog);
    } else {
      mapRef.current?.setAnalogLink(null, null);
    }
  }, [showAnalogLink, place, analog]);

  // Initialize MapLibre
  useEffect(() => {
    const el = mapElRef.current;
    if (!el) return;
    const map = new ClimateMap(el, theme, {
      onTap: (lon, lat) => {
        const next: Place = { lat, lon, label: formatCoords(lat, lon) };
        setPlace(next);
        saveHome(next);
      },
    });
    mapRef.current = map;
    setMapInstance(map.map);
    return () => {
      setMapInstance(null);
      map.destroy();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mapRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (place) {
      mapRef.current?.setPin(place.lon, place.lat);
    } else {
      mapRef.current?.clearPin();
    }
  }, [place]);

  useEffect(() => {
    if (here) mapRef.current?.setUserLocation(here.lon, here.lat);
  }, [here]);

  // Keyboard shortcuts (←/→ decades, S scenario, Esc close drawers)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        setDecade((d) => DECADES[Math.max(0, DECADES.indexOf(d) - 1)]);
      } else if (e.key === 'ArrowRight') {
        setDecade((d) => DECADES[Math.min(DECADES.length - 1, DECADES.indexOf(d) + 1)]);
      } else if (e.key === 's' || e.key === 'S') {
        setScenario((sc) => (sc === 'ssp245' ? 'ssp585' : 'ssp245'));
      } else if (e.key === 'Escape') {
        setDrawer('none');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      if (patch.language && patch.language !== prev.language) {
        setClimateLanguage(patch.language).catch(() => {});
      }
      return next;
    });
  }, []);

  const handleSelectCity = useCallback((city: CityResult) => {
    const next: Place = { lat: city.lat, lon: city.lon, label: city.name, subtitle: city.subtitle };
    setPlace(next);
    saveHome(next);
    mapRef.current?.flyTo(city.lon, city.lat, 4.5);
  }, []);

  const handleLocate = useCallback(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: Place = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          label: formatCoords(pos.coords.latitude, pos.coords.longitude),
        };
        setHere(next);
        saveHere(next);
        setPlace(next);
        saveHome(next);
        mapRef.current?.flyTo(next.lon, next.lat, 5.0);
      },
      () => {},
      { timeout: 10000 },
    );
  }, []);

  const formatHover = useCallback((lon: number, lat: number): string => {
    const field = activeFieldRef.current;
    const m = manifestRef.current;
    if (!field || !m) return '';
    const val = sampleField(field, m.grid, lon, lat);
    return formatHoverVal(val, layerRef.current, unitRef.current);
  }, []);

  const warmingById = useMemo(() => {
    const out: Record<string, number> = {};
    if (!manifest || !activeField || layer !== 'temp_anom') return out;
    for (const loc of favorites) {
      out[loc.id] = sampleField(activeField, manifest.grid, loc.lon, loc.lat);
    }
    return out;
  }, [manifest, activeField, layer, favorites]);

  const globalWarmingC = manifest?.globalWarming?.[scenario]?.[String(decade)];

  return (
    <div className={`app-shell ${drawer !== 'none' ? 'drawer-open' : ''}`}>
      <div ref={mapElRef} className="map-stage" />

      <TopBar
        searchRef={searchRef}
        favoriteCount={favorites.length}
        onPick={handleSelectCity}
        onOpenFavorites={() => setDrawer((d) => (d === 'saved' ? 'none' : 'saved'))}
        onLocate={handleLocate}
      />

      {mouse && <HoverReadout map={mapInstance} format={formatHover} />}
      {toast && <div className="season-toast">{toast}</div>}

      <ClimateActionRail
        layer={layer}
        layersOpen={drawer === 'layers'}
        overviewOpen={drawer === 'overview'}
        settingsOpen={drawer === 'settings'}
        onOpenLayers={() => setDrawer((d) => (d === 'layers' ? 'none' : 'layers'))}
        onOpenOverview={() => setDrawer((d) => (d === 'overview' ? 'none' : 'overview'))}
        onOpenSettings={() => setDrawer((d) => (d === 'settings' ? 'none' : 'settings'))}
        onZoom={(delta) => mapRef.current?.zoomBy(delta)}
      />

      {place && (
        <ClimatePlaceCard
          place={place}
          manifest={manifest}
          summary={placeSummary}
          analog={analog}
          stripes={stripes}
          scenario={scenario}
          decade={decade}
          unit={settings.temp}
          saved={isFavorite(favorites, place.lon, place.lat)}
          showAnalogLink={showAnalogLink}
          loading={loadingPlace}
          onSelectDecade={setDecade}
          onToggleSave={() => {
            const next = toggleFavorite(favorites, {
              name: place.label,
              subtitle: place.subtitle,
              lon: place.lon,
              lat: place.lat,
            });
            setFavorites(next);
            saveFavorites(next);
          }}
          onToggleAnalogLink={() => setShowAnalogLink((v) => !v)}
          onJumpAnalog={(a) => {
            const next: Place = { lat: a.lat, lon: a.lon, label: a.name };
            setPlace(next);
            saveHome(next);
            mapRef.current?.flyTo(a.lon, a.lat, 4.5);
          }}
          onClose={() => {
            setPlace(null);
            mapRef.current?.clearPin();
          }}
        />
      )}

      <ClimateLegend layer={layer} unit={settings.temp} />

      <ClimateBottomDock
        scenario={scenario}
        decade={decade}
        globalWarmingC={globalWarmingC}
        unit={settings.temp}
        onScenario={setScenario}
        onDecade={setDecade}
      />

      <ClimateLayersDrawer
        open={drawer === 'layers'}
        layer={layer}
        showAnalogLink={showAnalogLink}
        onSelect={(next) => {
          setLayer(next);
          setDrawer('none');
        }}
        onToggleAnalogLink={() => setShowAnalogLink((v) => !v)}
        onClose={() => setDrawer('none')}
      />

      <ClimateOverviewDrawer
        open={drawer === 'overview'}
        manifest={manifest}
        stripes={stripes}
        scenario={scenario}
        onScenario={setScenario}
        onClose={() => setDrawer('none')}
      />

      <ClimateSettingsDrawer
        open={drawer === 'settings'}
        settings={settings}
        showShortcuts={mouse}
        onUpdate={updateSettings}
        onClose={() => setDrawer('none')}
      />

      <ClimateSavedDrawer
        open={drawer === 'saved'}
        favorites={favorites}
        warmingById={warmingById}
        unit={settings.temp}
        onSelect={(loc) => {
          const next: Place = { lat: loc.lat, lon: loc.lon, label: loc.name, subtitle: loc.subtitle };
          setPlace(next);
          saveHome(next);
          mapRef.current?.flyTo(loc.lon, loc.lat, 4.5);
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
    </div>
  );
}
