import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionRail } from './components/ActionRail';
import { ForecastDock, RadarDock, formatPillTime } from './components/BottomDock';
import { Crosshair } from './components/Crosshair';
import { ForecastModal } from './components/ForecastModal';
import { Icon } from './components/Icon';
import { FrontsKey } from './components/FrontsKey';
import { HoverReadout } from './components/HoverReadout';
import { LayerDrawer, ModelDrawer, closestLayer, layerMetaOf, layerName, variantsOf } from './components/LayerDrawer';
import { AlertsKey, Legend, LiveRadarKey } from './components/Legend';
import { PlaceCard, WelcomeCard } from './components/PlaceCard';
import { WET_RATE } from './components/RainSoon';
import { StormToast, StormsKey } from './components/StormsKey';
import { useAir, useOutlook, useQuarters } from './state/useOutdoors';
import { SavedPlaces } from './components/SavedPlaces';
import { SettingsDrawer } from './components/SettingsDrawer';
import { TopBar } from './components/TopBar';
import { formatCoords, setLanguage, t, useLanguage } from './i18n';
import { WeatherMap } from './map/WeatherMap';
import { isSameCoord } from './map/mapMarkers';
import { PANEL_WIDTH, SAVED_WIDTH, useDesktop, useMouse, useScaleBesideMap, useWide } from './state/useDesktop';
import { useFields, usePlayback } from './state/useFields';
import { useForecastRun } from './state/useForecastRun';
import { useFronts, useLiveRadar, useMapAlerts, usePlaceAlerts, useSatellite, useStationObs, useStorms } from './state/useObservations';
import { useClickOutside } from './state/useClickOutside';
import { useNotify } from './state/useNotify';
import { usePlace } from './state/usePlace';
import { useShortcuts } from './state/useShortcuts';
import { useTheme } from './state/useTheme';
import { useZone } from './state/useZone';
import { loadChoices, saveChoices } from './weather/choices';
import type { DailyRow } from './weather/daily';
import { modelsFor, pickModel } from './weather/auto';
import { indexInList, listPlaces } from './weather/savedList';
import { airSummary } from './weather/extras';
import { isFavorite, loadFavorites, mergeFavorites, moveFavorite, saveFavorites, toggleFavorite, type SavedLocation } from './weather/favorites';
import { nearestHourIndex, sampleValue, validTime } from './weather/fieldData';
import { loadHere, loadHome, saveHere, saveHome, type HomePlace, type Place } from './weather/home';
import { alertLevel, type NwsAlertProperties } from './weather/overlays';
import {
  attachModelSpread,
  buildPointSnapshot,
  placeLayerFor,
  pointValueForLayer,
  slicePointMeteogram,
  type PointForecastHourly,
} from './weather/pointForecast';
import { savedPlaceUrls, warmOfflineCache } from './weather/offlineCache';
import { buildShareUrl, parseUrlState } from './weather/urlState';
import { placeFromMessage } from './weather/push';
import { SOON_HOURS, quartersAhead, withQuarters } from './weather/soon';
import { chanceAt, outlookDays, roundChance, uvAt } from './weather/outlook';
import type { StormPoint } from './weather/storms';
import { precipHeadline, tomorrowHeadline, unusualHeadline } from './weather/summary';
import { EXTRA_MODELS, MODELS, extraModelOf } from './weather/types';
import {
  formatBySettings,
  formatClock,
  formatCompactBadge,
  formatGridValue,
  formatHourTick,
  formatWeekday,
  loadSettings,
  saveSettings,
  type UserSettings,
} from './weather/units';
import { localTime, zoneNote } from './weather/zone';

const CARD_HOURS = 16;
const DESKTOP_CARD_HOURS = 24;
const MODAL_HOURS = 48;
const HOUR_MS = 3600e3;
/** Smaller moves than this (degrees) leave the device's place in the saved list as it is. */
const SAME_PLACE_DEG = 0.02;
const NO_HOURS: number[] = [];
const NO_POINTS: PointForecastHourly[] = [];

type Drawer = 'layers' | 'models' | 'settings' | 'favorites';

interface TimeAnchor {
  key: string;
  startMs: number;
}

function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(id);
  }, [everyMs]);
  return now;
}

/** Short message that clears itself. */
function useFlash(): [string, (msg: string) => void] {
  const [msg, setMsg] = useState('');
  const timer = useRef(0);
  const flash = useCallback((next: string) => {
    window.clearTimeout(timer.current);
    setMsg(next);
    timer.current = window.setTimeout(() => setMsg(''), 4000);
  }, []);
  return [msg, flash];
}

function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

export function App() {
  const language = useLanguage();
  const desktop = useDesktop();
  const scaleBesideMap = useScaleBesideMap();
  const wide = useWide();
  const mouse = useMouse();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const mapWrapRef = useRef<HTMLDivElement | null>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cardAnchor = useRef<TimeAnchor | null>(null);
  const modalAnchor = useRef<TimeAnchor | null>(null);

  const [settings, setSettings] = useState<UserSettings>(loadSettings);
  const [favorites, setFavorites] = useState<SavedLocation[]>(loadFavorites);
  const [here, setHere] = useState<Place | null>(loadHere);
  const [map, setMap] = useState<WeatherMap | null>(null);
  const [zoom, setZoom] = useState(3.8);
  const [saved] = useState(loadChoices);
  const [initialUrl] = useState(() => parseUrlState(window.location.search));
  // null: Auto
  const [chosenModel, setModel] = useState(initialUrl?.model !== undefined ? initialUrl.model : saved.model);
  const [layer, setLayer] = useState(initialUrl?.layer ?? saved.layer);
  // The selected moment. Slider position is derived from it, so it survives layer, model and run changes.
  const [targetMs, setTargetMs] = useState(() => initialUrl?.timeMs ?? Date.now());
  const [playing, setPlaying] = useState(false);
  const [radarOn, setRadarOn] = useState(initialUrl?.radar ?? saved.liveRadar);
  const [liveKind, setLiveKind] = useState(initialUrl?.liveKind ?? saved.liveKind);
  const [chosenPlace, setPlace] = useState<Place | null>(() => {
    if (initialUrl?.place) {
      const { lat, lon, label } = initialUrl.place;
      return { lat, lon, label: label || formatCoords(lat, lon) };
    }
    return loadHome();
  });
  const online = useOnline();
  // The map's model has to reach this time. Not `targetMs`: moving the slider shouldn't switch models.
  const [needMs, setNeedMs] = useState(() => initialUrl?.timeMs ?? 0);
  const shownMs = useRef(0);
  const [welcome, setWelcome] = useState(!chosenPlace);
  const [locating, setLocating] = useState(false);
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  const [savedDocked, setSavedDocked] = useState(saved.savedList);
  const savedOpen = wide ? savedDocked : drawer === 'favorites';
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedAlert, setSelectedAlert] = useState<NwsAlertProperties | null>(null);
  const [selectedStorm, setSelectedStorm] = useState<StormPoint | null>(null);
  // The device's location is named in the current language, whichever it was found in
  const place = useMemo(
    () => (chosenPlace?.located ? { ...chosenPlace, label: t('myLocation') } : chosenPlace),
    [chosenPlace, language],
  );
  const [flashMsg, flash] = useFlash();
  const notify = useNotify(favorites, here, settings, language);
  const nowMs = useNow(60 * 1000);
  const clock = useZone(place);
  const { zone } = clock;

  useEffect(() => saveSettings(settings), [settings]);
  useEffect(
    () => saveChoices({ model: chosenModel, layer, liveRadar: radarOn, liveKind, savedList: savedDocked }),
    [chosenModel, layer, radarOn, liveKind, savedDocked],
  );
  useEffect(() => {
    setLanguage(settings.language).catch(() => flash(t('notUpdated')));
  }, [settings.language, flash]);
  useEffect(() => saveFavorites(favorites), [favorites]);
  useEffect(() => saveHere(here), [here]);
  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Returning to the app hours later: move on from a time that has already passed
  const skipPastTime = useCallback(() => {
    setTargetMs((prev) => (prev < Date.now() - HOUR_MS ? Date.now() : prev));
  }, []);
  const auto = !chosenModel;
  const { model, manifest, runs: allRuns, checkedMs, error: runError, refresh } = useForecastRun(
    (known, checked) =>
      extraModelOf(layer) ??
      pickModel(modelsFor(chosenModel, chosenPlace, known, checked), known, needMs, auto ? layer : undefined),
    flash,
    skipPastTime,
  );
  /** Of the weather models only: waves and particles have no temperature or rain to compare. */
  const runs = useMemo(
    () => Object.fromEntries(Object.entries(allRuns).filter(([id]) => MODELS.some((m) => m.id === id))),
    [allRuns],
  );
  /** Best first. The first gives the place's forecast, whichever is on the map. */
  const models = useMemo(
    () => modelsFor(chosenModel, chosenPlace, runs, checkedMs),
    [chosenModel, chosenPlace, runs, checkedMs],
  );

  /** The layer on the map comes from a data set of its own, whichever weather model is in use. */
  const extraLayer = Boolean(extraModelOf(layer));
  const weatherModel = extraLayer ? pickModel(models, runs, needMs) : model;

  const hours = manifest ? manifest.hours[layer] ?? manifest.steps : NO_HOURS;
  const hourIdx = manifest ? nearestHourIndex(manifest.dir, hours, targetMs) : 0;
  const timeMs = manifest && hours.length ? validTime(manifest.dir, hours[hourIdx]) : targetMs;

  // A newer HRRR run can end sooner than the one before: stay at the time on the map, with a model that reaches it
  useEffect(() => {
    if (shownMs.current) setNeedMs(shownMs.current);
  }, [runs]);
  useEffect(() => {
    shownMs.current = timeMs;
  });

  const selectTime = useCallback((ms: number) => {
    setPlaying(false);
    setTargetMs(ms);
  }, []);

  const showPlace = useCallback((next: Place) => {
    setWelcome(false);
    setPlace(next);
    setNeedMs(shownMs.current);
  }, []);

  const savedModels = useCallback(
    (at: { lon: number; lat: number }) => modelsFor(chosenModel, at, runs, checkedMs),
    [chosenModel, runs, checkedMs],
  );

  /** Go to a place the user chose by name or location, and open on it next time. */
  const goHome = useCallback(
    (next: HomePlace, zoomTo = 7) => {
      saveHome(next);
      showPlace(next);
      map?.goTo(next.lon, next.lat, zoomTo);
    },
    [map, showPlace],
  );

  // A notification was tapped while the app was open
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const next = placeFromMessage(e.data);
      if (!next) return;
      setDrawer(null);
      setModalOpen(false);
      goHome(next);
      setTargetMs(Date.now());
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [goHome]);

  const foundHere = useCallback(({ coords }: GeolocationPosition): Place => {
    const next: Place = { lon: coords.longitude, lat: coords.latitude, label: t('myLocation'), located: true };
    setHere((prev) =>
      prev && Math.abs(prev.lon - next.lon) < SAME_PLACE_DEG && Math.abs(prev.lat - next.lat) < SAME_PLACE_DEG ? prev : next,
    );
    return next;
  }, []);

  const locate = useCallback(
    (quiet: boolean) => {
      const failed = () => {
        setLocating(false);
        if (!quiet) flash(t('locationFailed'));
      };
      if (!navigator.geolocation) {
        failed();
        return;
      }
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (found) => {
          setLocating(false);
          goHome(foundHere(found));
        },
        failed,
        { enableHighAccuracy: false, timeout: 8000 },
      );
    },
    [flash, goHome, foundHere],
  );

  // The saved list starts with where the device is now. Look only if that is already allowed
  useEffect(() => {
    if (!savedOpen) return;
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        if (p.state === 'granted') navigator.geolocation.getCurrentPosition(foundHere, () => {}, { timeout: 8000 });
        else if (p.state === 'denied') setHere(null);
      })
      .catch(() => {});
  }, [savedOpen, foundHere]);

  const satelliteOn = radarOn && liveKind === 'satellite';
  const radar = useLiveRadar(map, radarOn && !satelliteOn, playing);
  const satellite = useSatellite(map, satelliteOn, playing, nowMs);
  const live = satelliteOn ? satellite : radar;

  // Map callbacks are set once; they reach current functions through this ref
  const handlers = useRef({ showPlace, radarError: radar.reportFailure, satelliteError: satellite.reportFailure });
  useEffect(() => {
    handlers.current = { showPlace, radarError: radar.reportFailure, satelliteError: satellite.reportFailure };
  });
  const theme = useTheme(settings.theme);
  const start = useRef({ theme, tilted: settings.pitch3d });

  useEffect(() => {
    if (!mapWrapRef.current || !particleCanvasRef.current) return;
    const wm = new WeatherMap(
      mapWrapRef.current,
      particleCanvasRef.current,
      start.current,
      {
        onTap: (lon, lat) => handlers.current.showPlace({ lon, lat, label: formatCoords(lat, lon) }),
        onAlertTap: setSelectedAlert,
        onStormTap: setSelectedStorm,
        onCityTap: (c) => handlers.current.showPlace({ lon: c.lon, lat: c.lat, label: c.name }),
        onZoom: setZoom,
        onRadarError: () => handlers.current.radarError(),
        onSatelliteError: () => handlers.current.satelliteError(),
      },
    );
    const startPlace = initialUrl?.place ?? loadHome();
    if (startPlace) wm.goTo(startPlace.lon, startPlace.lat, 6, false);
    setMap(wm);
    return () => {
      setMap(null);
      wm.destroy();
    };
  }, []);

  // Open on where the user is now, but only if they already allowed it: never ask before they do anything
  const locatedOnStart = useRef(false);
  useEffect(() => {
    if (!map || locatedOnStart.current) return;
    locatedOnStart.current = true;
    const home = loadHome();
    if (home && !home.located) return;
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        if (p.state === 'granted') locate(true);
      })
      .catch(() => {});
  }, [map, locate]);

  useEffect(() => map?.setTheme(theme), [map, theme]);
  useEffect(() => map?.updateLanguage(), [map, language]);
  useEffect(() => map?.setTilted(settings.pitch3d), [map, settings.pitch3d]);
  useEffect(() => map?.setFieldOpacity(radarOn ? 0 : settings.opacity), [map, radarOn, settings.opacity]);
  const userLoc = here ?? (place?.located ? place : null);
  useEffect(() => map?.setUserLocation(userLoc), [map, userLoc]);
  useEffect(
    () => map?.setPin(place && !place.located && !isSameCoord(place, userLoc) ? place : null),
    [map, place, userLoc],
  );
  useEffect(
    () => map?.setPanelWidth(PANEL_WIDTH + (wide && savedOpen ? SAVED_WIDTH : 0)),
    [map, wide, savedOpen],
  );

  const { field, error: fieldError } = useFields({
    map,
    manifest,
    layer,
    hours,
    hourIdx,
    zoom,
    playing,
    visible: !radarOn,
    showWind: settings.showParticles,
    showIsobars: settings.showIsobars,
    refreshRun: refresh,
  });
  usePlayback({
    map,
    manifest,
    layer,
    hours,
    hourIdx,
    active: playing && !radarOn,
    onStep: (hour) => manifest && setTargetMs(validTime(manifest.dir, hour)),
  });

  useEffect(() => {
    map?.setBadges(
      settings.showCityBadges && !radarOn && field
        ? (lon, lat) => {
            const v = sampleValue(field, lon, lat);
            return Number.isFinite(v) ? formatCompactBadge(layer, settings, v) : null;
          }
        : null,
    );
  }, [map, field, layer, settings, radarOn, language]);

  useEffect(() => {
    map?.setValues(
      settings.showValues && !radarOn && field
        ? (lon, lat) => formatGridValue(layer, settings, sampleValue(field, lon, lat))
        : null,
    );
  }, [map, field, layer, settings, radarOn, language]);

  // Fall back when the selected model doesn't publish the current layer (e.g. ECMWF has no radar)
  useEffect(() => {
    // Auto may still find a model that has it
    if (!manifest || manifest.layers[layer] || (auto && !checkedMs)) return;
    setLayer(closestLayer(layer, manifest));
    flash(t('layerMissing', { layer: layerName(layer), model: manifest.title }));
  }, [manifest, layer, auto, checkedMs, flash]);

  const mapAlerts = useMapAlerts(map, settings.showAlerts, flash);
  const fronts = useFronts(map, settings.showFronts, radarOn ? live.frame?.timeMs ?? nowMs : timeMs, flash);
  const storms = useStorms(map, settings.showStorms);
  const placeLayer = placeLayerFor(layer);
  const placeAlerts = usePlaceAlerts(place?.lon, place?.lat);
  const stationObs = useStationObs(place?.lon, place?.lat);
  const { forecast, daily, agreement, loading, compare, byModel } = usePlace(
    place, runs[models[0]] ?? null, models.slice(1), runs, placeLayer, timeMs, nowMs, clock, refresh,
  );

  const placeKey = place ? `${place.lon},${place.lat}` : '';
  const snapshot = useMemo(() => forecast && buildPointSnapshot(forecast, timeMs), [forecast, timeMs]);
  /** Hours around the selected time. They stay put while it is among them, so picking an hour doesn't scroll them. */
  const strip = (anchor: typeof cardAnchor, count: number) => {
    if (!forecast) return [];
    const from = (ms: number) => attachModelSpread(slicePointMeteogram(forecast, placeLayer, ms, count), byModel);
    if (anchor.current?.key === placeKey) {
      const points = from(anchor.current.startMs);
      if (points.length && timeMs >= points[0].t - HOUR_MS / 2 && timeMs <= points[points.length - 1].t) return points;
    }
    anchor.current = { key: placeKey, startMs: timeMs };
    return from(timeMs);
  };
  // Only from the model that gives the place's forecast, so the two never disagree
  const quarters = useQuarters(runs[models[0]], place);
  const soon = quarters && forecast ? quartersAhead(quarters, nowMs, SOON_HOURS) : [];
  const soonText = forecast
    ? precipHeadline(withQuarters(forecast.hourly, quarters ?? [], nowMs), nowMs, (ms) => formatHourTick(ms, settings.hour24, zone))
    : '';
  const outlook = useOutlook(allRuns.outlook, allRuns.nbm, place);
  const air = useAir(place ? allRuns.aero : undefined, place?.lon ?? 0, place?.lat ?? 0);
  const airInfo = useMemo(() => airSummary(air, timeMs), [air, timeMs]);
  const dayOutlook = useMemo(
    () => outlookDays(outlook, place?.lat ?? 0, place?.lon ?? 0, zone, nowMs),
    // Hours that are over drop out of today's chance, so now and then is enough
    [outlook, place?.lat, place?.lon, zone, Math.floor(nowMs / HOUR_MS)],
  );
  // About the hours from now, so not shown beside a time days ahead
  const headlines = forecast && Math.abs(timeMs - nowMs) <= 12 * HOUR_MS
    ? [
        soonText,
        tomorrowHeadline(daily, settings),
        unusualHeadline(dayOutlook.get(localTime(nowMs, zone).day)?.unusual, settings),
        airInfo?.notable && airInfo.level ? t('airValue', { level: t(`air.${airInfo.level}`) }) : '',
      ]
    : [];
  const zoneName = place ? zoneNote(timeMs, zone) : '';
  const activeDay = localTime(timeMs, zone).day;
  const ext = forecast?.extension;
  const modelNote = !forecast
    ? ''
    : [
        ext
          ? t('hoursFrom', {
              model: forecast.model,
              other: ext.source,
              time: `${formatWeekday(ext.fromMs, zone)} ${formatHourTick(ext.fromMs, settings.hour24, zone)}`,
            })
          : t('modelIs', { model: forecast.model }),
        ext && t('daysFrom', { model: forecast.dailyModel }),
      ]
        .filter(Boolean)
        .join(' · ');

  // The map can show another model than the panel does for the same time
  const panelModel = ext && timeMs >= ext.fromMs - HOUR_MS / 2 ? ext.source : forecast?.model;
  const sourceNote =
    forecast && manifest && !extraLayer && panelModel !== manifest.title
      ? t('sourceDiffers', { source: panelModel === forecast.model ? forecast.source : panelModel! })
      : '';

  /** Move to a time in the place's forecast. The map turns to another model for times this one doesn't reach. */
  const selectPlaceTime = (ms: number) => {
    const next = pickModel(models, runs, ms, auto ? layer : undefined);
    if (!extraLayer && models.indexOf(next) > models.indexOf(model)) {
      const label = (id: string) => MODELS.find((m) => m.id === id)?.label ?? id;
      flash(t('mapSwitched', { model: label(model), other: label(next) }));
    }
    setNeedMs(ms);
    selectTime(ms);
  };
  const selectDay = (row: DailyRow) => {
    const isToday = row.dayKey === localTime(nowMs, zone).day;
    const startMs = isToday ? nowMs : row.startMs;
    cardAnchor.current = { key: placeKey, startMs };
    modalAnchor.current = { key: placeKey, startMs };
    selectPlaceTime(isToday ? nowMs : row.middayMs);
  };

  /** Open a place from the saved list at what the list showed: one day, or now. */
  const openSaved = (next: Place, day: DailyRow | null, nextZone: string | undefined) => {
    goHome(next);
    const today = localTime(nowMs, nextZone).day;
    const later = day && day.dayKey !== today ? day : null;
    // Another hour of today is close enough, and may have been picked to compare places
    if (!later && localTime(timeMs, nextZone).day === today) return;
    const startMs = later ? later.startMs : nowMs;
    cardAnchor.current = { key: `${next.lon},${next.lat}`, startMs };
    modalAnchor.current = cardAnchor.current;
    const ms = later ? later.middayMs : nowMs;
    setNeedMs(ms);
    selectTime(ms);
  };

  const savedPlaces = useMemo(() => listPlaces(favorites, here, t('myLocation')), [favorites, here, language]);

  // Proactively cache saved places' point files in the service worker for offline backcountry use
  useEffect(() => {
    if (!online || !savedPlaces.length || !Object.keys(allRuns).length) return;
    warmOfflineCache(savedPlaceUrls(savedPlaces, allRuns, savedModels));
  }, [online, savedPlaces, allRuns, savedModels]);

  // Keep the browser URL in sync so any view can be bookmarked or shared directly
  const shareUrl = useMemo(
    () =>
      buildShareUrl(window.location.href, {
        place: place ? { lat: place.lat, lon: place.lon, label: place.located ? undefined : place.label } : undefined,
        layer,
        model: chosenModel,
        timeMs: Math.abs(timeMs - nowMs) > 20 * 60e3 ? timeMs : undefined,
        radar: radarOn,
        liveKind,
      }),
    [place, layer, chosenModel, timeMs, nowMs, radarOn, liveKind],
  );
  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const next = new URL(shareUrl);
        if (next.search !== window.location.search) {
          window.history.replaceState(null, '', `${next.pathname}${next.search}${window.location.hash}`);
        }
      } catch {
        // ignore history errors in restricted environments
      }
    }, 300);
    return () => window.clearTimeout(id);
  }, [shareUrl]);

  const handleShare = useCallback(async () => {
    const title = place ? t('forecastFor', { place: place.label }) : t('title');
    if (navigator.share) {
      try {
        await navigator.share({ title, url: shareUrl });
        return;
      } catch (e) {
        if ((e as { name?: string })?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      flash(t('linkCopied'));
    } catch {
      flash(t('notUpdated'));
    }
  }, [place, shareUrl, flash]);
  const stepSaved = (step: -1 | 1) => {
    const next = savedPlaces[indexInList(savedPlaces, place) + step];
    if (next) goHome({ lon: next.lon, lat: next.lat, label: next.label, subtitle: next.subtitle, ...(next.located && { located: true }) });
  };

  const isFav = place ? isFavorite(favorites, place.lon, place.lat) : false;
  const toggleFav = () => {
    if (!place) return;
    setFavorites((prev) =>
      toggleFavorite(prev, { name: place.label, subtitle: place.subtitle, lon: place.lon, lat: place.lat }),
    );
  };

  const toggleRadar = () => {
    setPlaying(false);
    setRadarOn((v) => !v);
  };
  const togglePlay = () => setPlaying((p) => !p);
  const closeDrawer = () => setDrawer(null);
  useClickOutside(drawer !== null, closeDrawer);
  // On desktop the buttons stay in reach while a drawer is open, so a second click closes it
  const toggleDrawer = (which: Drawer) => setDrawer((cur) => (cur === which ? null : which));

  const selectHour = (idx: number) => {
    if (manifest && hours[idx] !== undefined) selectTime(validTime(manifest.dir, hours[idx]));
  };
  const selectFrame = (idx: number) => {
    setPlaying(false);
    live.selectFrame(idx);
  };

  useShortcuts({
    onStep: (delta) => {
      if (!radarOn) selectHour(hourIdx + delta);
      else if (live.frames[live.frameIdx + delta]) selectFrame(live.frameIdx + delta);
    },
    onTogglePlay: () => {
      if (!modalOpen) togglePlay();
    },
    onSearch: () => {
      if (modalOpen) return;
      setDrawer(null);
      searchRef.current?.focus();
    },
    onEscape: () => {
      if (modalOpen) setModalOpen(false);
      else if (drawer) setDrawer(null);
      else {
        setSelectedAlert(null);
        setSelectedStorm(null);
      }
    },
  });

  const layerMeta = layerMetaOf(layer);
  const modelLabel = [...MODELS, ...EXTRA_MODELS].find((m) => m.id === model)?.label ?? model.toUpperCase();
  const error = runError || fieldError;
  const toast = error || (!online ? t('offlineNotice') : '') || flashMsg || (manifest ? '' : t('loadingModel', { model: modelLabel }));
  const frontsStatus = !settings.showFronts
    ? null
    : fronts.chart
      ? t('frontsAt', { time: formatPillTime(fronts.chart.timeMs, settings.hour24, zone) })
      : fronts.failed
        ? t('frontsFailed')
        : fronts.loading
          ? t('loading')
          : t('frontsNone');
  const alertsStatus = mapAlerts.kinds.length
    ? t('alertsTap')
    : mapAlerts.failed
      ? t('alertsFailed')
      : mapAlerts.checkedAt
        ? t('alertsNone')
        : t('loading');
  // The two radar services use different palettes
  const scale =
    radarOn && radar.frame?.source !== 'iem' ? (
      <LiveRadarKey />
    ) : (
      <Legend layer={radarOn ? 'radar' : layer} settings={settings} />
    );
  const overlayKeys = (
    <>
      {frontsStatus !== null && <FrontsKey status={frontsStatus} />}
      {storms.storms && settings.showStorms && <StormsKey storms={storms.storms} />}
      {settings.showAlerts && <AlertsKey kinds={mapAlerts.kinds} status={alertsStatus} />}
    </>
  );
  const selectedLevel = selectedAlert && alertLevel(selectedAlert.event);
  const stormsNote = !settings.showStorms ? '' : storms.failed ? t('notUpdated') : storms.checked && !storms.storms ? t('stormsNone') : '';
  const alertsNote = !settings.showAlerts
    ? ''
    : mapAlerts.failed
      ? t('notUpdated')
      : mapAlerts.checkedAt
        ? t('checkedAt', { time: formatClock(mapAlerts.checkedAt, settings.hour24) })
        : t('loading');

  return (
    <div className={`app-shell ${wide && savedOpen ? 'saved-on-side' : ''} ${satelliteOn ? 'satellite-on' : ''} ${drawer ? 'drawer-open' : ''}`}>
      <div ref={mapWrapRef} className="map-container" />
      <canvas ref={particleCanvasRef} className="particles-canvas" />

      {settings.showCrosshair && (
        <Crosshair
          map={map?.map ?? null}
          format={(lon, lat) => (radarOn ? t(satelliteOn ? 'satellite' : 'railRadar') : formatBySettings(layer, settings, sampleValue(field, lon, lat)))}
        />
      )}

      {mouse && !radarOn && field && (
        <HoverReadout
          map={map?.map ?? null}
          format={(lon, lat) => {
            const v = sampleValue(field, lon, lat);
            return Number.isFinite(v) ? formatBySettings(layer, settings, v) : '';
          }}
        />
      )}

      <TopBar
        searchRef={searchRef}
        favoriteCount={favorites.length}
        onPick={(c) => goHome({ lon: c.lon, lat: c.lat, label: c.name, subtitle: c.subtitle })}
        onOpenFavorites={() => (wide ? setSavedDocked((v) => !v) : toggleDrawer('favorites'))}
        onLocate={() => locate(false)}
      />

      {toast && <div className={`toast ${error ? 'toast-err' : ''}`}>{toast}</div>}

      {selectedAlert && (
        <div className="alert-toast" style={{ borderLeftColor: selectedAlert.color }}>
          <div className="alert-toast-head">
            <strong className="with-icon">
              <Icon name="alert" size={16} /> {selectedAlert.event}
            </strong>
            <button type="button" className="close-btn" onClick={() => setSelectedAlert(null)} aria-label={t('dismiss')}>
              <Icon name="close" size={16} />
            </button>
          </div>
          <div className="alert-toast-msg">{selectedAlert.headline}</div>
          {selectedLevel && <div className="alert-level">{t(`alertLevel.${selectedLevel}`)}</div>}
          {selectedAlert.areaDesc && <small className="alert-toast-area">{selectedAlert.areaDesc}</small>}
        </div>
      )}

      {selectedStorm && settings.showStorms && (
        <StormToast point={selectedStorm} settings={settings} zone={zone} onClose={() => setSelectedStorm(null)} />
      )}

      <ActionRail
        layer={layer}
        layerMeta={layerMeta}
        variants={variantsOf(layerMeta).filter((v) => !manifest || manifest.layers[v.id])}
        radarOn={radarOn}
        liveKind={liveKind}
        settings={settings}
        modelLabel={modelLabel}
        autoModel={auto || extraLayer}
        onOpenLayers={() => toggleDrawer('layers')}
        onSelectLayer={setLayer}
        onToggleRadar={toggleRadar}
        onChangeSettings={updateSettings}
        onOpenModels={() => toggleDrawer('models')}
        onOpenSettings={() => toggleDrawer('settings')}
        onZoom={(delta) => map?.zoomBy(delta)}
      />

      {place && !modalOpen && (
        <PlaceCard
          place={place}
          when={Math.abs(timeMs - nowMs) <= 1.5 * HOUR_MS ? t('now') : formatPillTime(timeMs, settings.hour24, zone)}
          timeMs={timeMs}
          nowMs={nowMs}
          snapshot={snapshot}
          observation={stationObs}
          headlines={headlines}
          soon={headlines.length && soon.some((q) => q.rate >= WET_RATE) ? soon : []}
          points={strip(cardAnchor, desktop ? DESKTOP_CARD_HOURS : CARD_HOURS)}
          extension={forecast?.extension ?? null}
          days={daily}
          agreement={agreement}
          outlook={dayOutlook}
          chance={roundChance(chanceAt(outlook, timeMs)?.pct ?? NaN)}
          uv={uvAt(outlook, place.lat, place.lon, timeMs)}
          air={airInfo}
          activeDay={activeDay}
          roomy={desktop}
          zone={zone}
          zoneName={zoneName}
          modelNote={modelNote}
          onOpenModels={() => toggleDrawer('models')}
          sourceNote={sourceNote}
          alerts={placeAlerts.alerts}
          alertsFailed={placeAlerts.failed}
          loading={loading}
          layer={placeLayer}
          layerValue={snapshot ? pointValueForLayer(snapshot, placeLayer) : NaN}
          mapLayer={layer}
          mapValue={
            layer !== placeLayer && !radarOn && field && !(extraLayer && !Number.isFinite(sampleValue(field, place.lon, place.lat)))
              ? `${layerName(layer)}: ${formatBySettings(layer, settings, sampleValue(field, place.lon, place.lat))}`
              : ''
          }
          settings={settings}
          savedNames={savedPlaces.map((p) => p.label)}
          savedIndex={desktop ? -1 : indexInList(savedPlaces, place)}
          onStep={stepSaved}
          isFav={isFav}
          onToggleFav={toggleFav}
          onShare={() => void handleShare()}
          onExpand={() => {
            setPlaying(false);
            setModalOpen(true);
          }}
          onClose={() => setPlace(null)}
          onSelectTime={selectPlaceTime}
          onSelectDay={selectDay}
        />
      )}
      {welcome && !place && (
        <WelcomeCard locating={locating} onLocate={() => locate(false)} onClose={() => setWelcome(false)} />
      )}

      {scaleBesideMap && !satelliteOn && <div className="scale-column">{scale}</div>}

      {radarOn ? (
        <RadarDock
          scale={!scaleBesideMap && scale}
          overlayKeys={overlayKeys}
          kind={liveKind}
          onKind={(kind) => {
            setPlaying(false);
            setLiveKind(kind);
          }}
          live={live}
          settings={settings}
          zone={zone}
          nowMs={nowMs}
          playing={playing}
          onTogglePlay={togglePlay}
          onSelectFrame={selectFrame}
          onExit={toggleRadar}
        />
      ) : (
        <ForecastDock
          scale={!scaleBesideMap && scale}
          overlayKeys={overlayKeys}
          map={map?.map ?? null}
          field={field}
          manifest={manifest}
          layer={layer}
          layerLabel={layerName(layer)}
          settings={settings}
          hours={hours}
          hourIdx={hourIdx}
          timeMs={timeMs}
          zone={zone}
          nowMs={nowMs}
          playing={playing}
          onTogglePlay={togglePlay}
          onSelectHour={selectHour}
        />
      )}

      {drawer === 'layers' && (
        <LayerDrawer
          layer={layer}
          liveRadar={radarOn}
          manifest={runs[weatherModel] ?? null}
          runs={allRuns}
          autoRuns={auto ? models.flatMap((id) => runs[id] ?? []) : []}
          stayOpen={desktop}
          onSelect={(id) => {
            setRadarOn(false);
            setLayer(id);
          }}
          onClose={closeDrawer}
        />
      )}
      <ModelDrawer
        open={drawer === 'models'}
        model={weatherModel}
        auto={auto}
        runs={runs}
        nowMs={nowMs}
        onSelect={(id) => {
          setRadarOn(false);
          // Show what was picked: the layer on the map wouldn't change
          if (extraLayer) setLayer('temp2m');
          setNeedMs(id ? 0 : timeMs);
          setModel(id);
        }}
        onClose={closeDrawer}
      />
      <SettingsDrawer
        open={drawer === 'settings'}
        settings={settings}
        alertsNote={alertsNote}
        stormsNote={stormsNote}
        notify={notify}
        showShortcuts={mouse}
        onChange={updateSettings}
        onClose={closeDrawer}
      />
      {savedOpen && (
        <SavedPlaces
          docked={wide}
          favorites={favorites}
          here={here}
          current={place}
          settings={settings}
          nowMs={nowMs}
          runs={runs}
          allRuns={allRuns}
          settled={checkedMs > 0}
          modelsOf={savedModels}
          refreshRuns={refresh}
          onSelect={(next, day, nextZone) => {
            openSaved(next, day, nextZone);
            if (!wide) closeDrawer();
          }}
          onMove={(id, to) => setFavorites((prev) => moveFavorite(prev, id, to))}
          onRemove={(loc) => setFavorites((prev) => prev.filter((f) => f.id !== loc.id))}
          onImport={(places) => setFavorites((prev) => mergeFavorites(prev, places))}
          onClose={() => (wide ? setSavedDocked(false) : closeDrawer())}
        />
      )}

      {place && (
        <ForecastModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          label={place.label}
          lon={place.lon}
          lat={place.lat}
          layer={placeLayer}
          activeTimeMs={timeMs}
          manifest={runs[weatherModel] ?? null}
          placeHourly={forecast?.hourly ?? NO_POINTS}
          runs={allRuns}
          nowMs={nowMs}
          soon={soon}
          soonText={soonText}
          settings={settings}
          savedNames={savedPlaces.map((p) => p.label)}
          savedIndex={desktop ? -1 : indexInList(savedPlaces, place)}
          onStep={stepSaved}
          isFav={isFav}
          onToggleFav={toggleFav}
          onShare={() => void handleShare()}
          onSelectTime={selectPlaceTime}
          onSelectDay={selectDay}
          currentSnapshot={snapshot}
          observation={stationObs}
          air={air}
          airInfo={airInfo}
          hourlyPoints={modalOpen ? strip(modalAnchor, MODAL_HOURS) : []}
          extension={forecast?.extension ?? null}
          dailyRows={daily}
          agreement={agreement}
          outlook={outlook}
          dayOutlook={dayOutlook}
          zone={zone}
          zoneName={zoneName}
          modelRows={compare}
          alerts={placeAlerts.alerts}
          alertsFailed={placeAlerts.failed}
          modelNote={modelNote}
          source={forecast?.source ?? ''}
          dailySource={forecast?.dailySource ?? ''}
          loading={loading}
        />
      )}
    </div>
  );
}
