import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { formatCoords, locale, t } from '../i18n';
import { useSavedAlerts } from '../state/useObservations';
import { useSavedNotices } from '../state/useSavedNotices';
import { useSavedForecasts, type ListedForecast, type ListedPlace } from '../state/useSavedForecasts';
import { isWetDay, type DailyRow } from '../weather/daily';
import {
  FAVORITES_FILE, MAX_FAVORITES_FILE, exportFavorites, mergeFavorites, parseFavorites, type SavedLocation,
} from '../weather/favorites';
import type { Place } from '../weather/home';
import { noticeText, pickNotices, type Notice } from '../weather/notices';
import type { NwsAlertProperties } from '../weather/overlays';
import { buildPointSnapshot } from '../weather/pointForecast';
import { listPlaces } from '../weather/savedList';
import { briefHeadline } from '../weather/summary';
import type { WeatherManifest } from '../weather/types';
import {
  formatBySettings, formatClock, formatHourTick, formatPrecipTotal, isNightAt, wxIcon, wxIconText, type UserSettings, type WxIcon,
} from '../weather/units';
import { localTime } from '../weather/zone';
import { TempBar, dayIcon } from './DailyRows';
import { Icon, WeatherIcon } from './Icon';

const DAYS = 7;
/** Dragging this close (px) to the end of the list scrolls it. */
const SCROLL_EDGE = 28;
/** How long the result of an import stays, in ms. */
const NOTE_MS = 8000;

interface SavedPlacesProps {
  /** Beside the map, where it stays open; otherwise a drawer over it. */
  docked: boolean;
  favorites: SavedLocation[];
  /** Where the device is, when known. */
  here: Place | null;
  /** The place whose forecast is open. */
  current: Place | null;
  settings: UserSettings;
  nowMs: number;
  runs: Record<string, WeatherManifest>;
  /** With the sea and particle forecasts, which `runs` leaves out. */
  allRuns: Record<string, WeatherManifest>;
  settled: boolean;
  modelsOf: (place: ListedPlace) => string[];
  refreshRuns: () => Promise<boolean>;
  /** `day`: the day the list was showing, or null for now. */
  onSelect: (place: Place, day: DailyRow | null, zone: string | undefined) => void;
  onMove: (id: string, to: number) => void;
  onRemove: (loc: SavedLocation) => void;
  onImport: (places: SavedLocation[]) => void;
  onClose: () => void;
}

/** Hand over the saved places as a file: with the share sheet on a phone that can, otherwise as a download. */
async function saveFile(favorites: SavedLocation[]): Promise<void> {
  const file = new File([exportFavorites(favorites)], FAVORITES_FILE, { type: 'application/json' });
  if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return; // closed by the user
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = FAVORITES_FILE;
  link.click();
  // Some browsers start reading it only after the click
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The next days by the device's calendar, as shown on the buttons. */
function dayTabs(nowMs: number): Array<{ key: string; weekday: string; date: number; label: string }> {
  const now = new Date(nowMs);
  return Array.from({ length: DAYS }, (_, i) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
    return {
      key: localTime(day.getTime()).day,
      weekday: day.toLocaleDateString(locale(), { weekday: 'short' }),
      date: day.getDate(),
      label: day.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' }),
    };
  });
}

interface RowView {
  icon: WxIcon;
  temp: number;
  low: number;
  high: number;
  text: string;
  day: DailyRow | null;
}

/** What a row says about now (`dayKey` null) or about one day; null when the forecast doesn't cover it. */
function viewOf(place: ListedPlace, f: ListedForecast, dayKey: string | null, nowMs: number, settings: UserSettings): RowView | null {
  if (dayKey) {
    const day = f.days.find((d) => d.dayKey === dayKey);
    if (!day) return null;
    const icon = dayIcon(day);
    const text = [
      wxIconText(icon),
      isWetDay(day) && formatPrecipTotal(day.totalPrecip, settings.precip),
      Number.isFinite(day.maxWind) && t('windValue', { value: formatBySettings('wind10m', settings, day.maxWind) }),
    ];
    return { icon, temp: day.maxTemp, low: day.minTemp, high: day.maxTemp, text: text.filter(Boolean).join(' · '), day };
  }
  const now = buildPointSnapshot(f.forecast, nowMs);
  if (!now || !Number.isFinite(now.temp)) return null;
  const today = f.days.find((d) => d.dayKey === localTime(nowMs, f.zone).day);
  return {
    icon: wxIcon(now.wx, now.cloud, now.precip, isNightAt(place.lat, place.lon, nowMs)),
    temp: now.temp,
    // The day can come from another model than the hour: never show a temperature outside its own range
    low: Math.min(now.temp, today?.minTemp ?? Infinity),
    high: Math.max(now.temp, today?.maxTemp ?? -Infinity),
    text: briefHeadline(f.forecast.hourly, f.days, nowMs, settings, (ms) => formatHourTick(ms, settings.hour24, f.zone)),
    day: null,
  };
}

function AlertLine({ alerts }: { alerts: NwsAlertProperties[] }) {
  if (!alerts.length) return null;
  return (
    <span className="saved-alert" style={{ borderLeftColor: alerts[0].color }}>
      <Icon name="alert" size={14} />
      {alerts.length > 1 ? t('andMore', { event: alerts[0].event, n: alerts.length - 1 }) : alerts[0].event}
    </span>
  );
}

const NOTICE_ICONS = { aurora: 'night', air: 'particles', swell: 'swell' } as const;

/** The saved places with their weather, starting with where the device is. */
export function SavedPlaces(props: SavedPlacesProps) {
  const { docked, favorites, here, current, settings, nowMs, runs, onSelect, onMove, onRemove, onImport, onClose } = props;
  const [editing, setEditing] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [seen, setSeen] = useState<ReadonlySet<string>>(new Set());
  const [importNote, setImportNote] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const myLocation = t('myLocation');

  const places = useMemo(() => listPlaces(favorites, here, myLocation), [favorites, here, myLocation]);

  const forecasts = useSavedForecasts(places, seen, props.modelsOf, runs, props.settled, nowMs, props.refreshRuns);
  const alerts = useSavedAlerts(places);
  const notices = useSavedNotices(places, seen, forecasts, props.allRuns, nowMs);

  // Forecasts are downloaded for the rows that have been in view
  const observer = useRef<IntersectionObserver | null>(null);
  const watchRow = useCallback((el: HTMLLIElement | null) => {
    if (!el) return;
    observer.current ??= new IntersectionObserver((entries) => {
      const ids = entries.filter((e) => e.isIntersecting).map((e) => (e.target as HTMLElement).dataset.id!);
      if (ids.length) setSeen((prev) => (ids.every((id) => prev.has(id)) ? prev : new Set([...prev, ...ids])));
    });
    const watching = observer.current;
    watching.observe(el);
    return () => watching.unobserve(el);
  }, []);
  useEffect(
    () => () => {
      observer.current?.disconnect();
      observer.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!importNote) return;
    const timer = setTimeout(() => setImportNote(''), NOTE_MS);
    return () => clearTimeout(timer);
  }, [importNote]);

  const importFile = async (file: File) => {
    const text = file.size <= MAX_FAVORITES_FILE ? await file.text().catch(() => '') : '';
    const incoming = parseFavorites(text);
    if (!incoming) {
      setImportNote(t('importFailed'));
      return;
    }
    const added = mergeFavorites(favorites, incoming).length - favorites.length;
    onImport(incoming);
    setImportNote(t('importDone', { added, known: incoming.length - added }));
  };

  const tabs = dayTabs(nowMs);
  // The first button is about now. A day that has passed since it was picked falls back to it
  const tabIdx = Math.max(0, tabs.findIndex((d) => d.key === pickedDay));
  const dayKey = tabIdx > 0 ? tabs[tabIdx].key : null;
  const rows = places.map((place) => {
    const f = forecasts[place.id];
    return { place, f, view: f ? viewOf(place, f, dayKey, nowMs, settings) : null };
  });
  const views = rows.flatMap((r) => r.view ?? []);
  const from = Math.min(...views.map((v) => v.low));
  const span = Math.max(Math.max(...views.map((v) => v.high)) - from, 1);

  const startDrag = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setDragging(id);
    const move = (ev: PointerEvent) => {
      const list = listRef.current;
      if (!list) return;
      const box = list.getBoundingClientRect();
      if (ev.clientY < box.top + SCROLL_EDGE) list.scrollTop -= 10;
      else if (ev.clientY > box.bottom - SCROLL_EDGE) list.scrollTop += 10;
      const at = [...list.children].findIndex((row) => ev.clientY < row.getBoundingClientRect().bottom);
      onMove(id, at < 0 ? list.children.length - 1 : at);
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      setDragging(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };
  const moveByKey = (e: KeyboardEvent<HTMLButtonElement>, id: string, idx: number) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    e.stopPropagation();
    const grip = e.currentTarget;
    onMove(id, idx + (e.key === 'ArrowUp' ? -1 : 1));
    // The row can lose the focus when it moves
    requestAnimationFrame(() => grip.focus());
  };

  const body = (
    <>
      <div className="drawer-header">
        <strong>{t('savedLocations')}</strong>
        <div className="saved-actions">
          {(favorites.length > 0 || editing) && (
            <button type="button" className="saved-edit" onClick={() => setEditing((v) => !v)}>
              {editing ? t('done') : t('edit')}
            </button>
          )}
          <button type="button" className="close-btn" onClick={onClose} aria-label={t('close')}>
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>

      {editing && favorites.length > 0 && (
        <ul className="saved-list" ref={listRef}>
          {favorites.map((loc, idx) => (
            <li key={loc.id} className={`saved-edit-row ${dragging === loc.id ? 'saved-dragging' : ''}`}>
              <button type="button" className="fav-del" onClick={() => onRemove(loc)} aria-label={t('removeNamed', { name: loc.name })}>
                <Icon name="minus" size={16} />
              </button>
              <span className="saved-name">
                <strong>{loc.name}</strong>
                <small>{loc.subtitle || formatCoords(loc.lat, loc.lon)}</small>
              </span>
              <button
                type="button"
                className="saved-grip"
                onPointerDown={(e) => startDrag(e, loc.id)}
                onKeyDown={(e) => moveByKey(e, loc.id, idx)}
                aria-label={t('moveNamed', { name: loc.name })}
              >
                <Icon name="grip" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {!editing && places.length > 0 && (
        <>
          <div className="saved-days">
            {tabs.map((d, i) => (
              <button
                key={d.key}
                type="button"
                className={`day-tab ${i === tabIdx ? 'day-tab-active' : ''}`}
                aria-label={d.label}
                aria-pressed={i === tabIdx}
                onClick={() => setPickedDay(d.key)}
              >
                <small>{d.weekday}</small>
                {d.date}
              </button>
            ))}
          </div>
          <ul className="saved-list">
            {rows.map(({ place, f, view }) => {
              const on = current?.lon === place.lon && current.lat === place.lat;
              const note = [f && !dayKey && formatClock(nowMs, settings.hour24, f.zone), place.subtitle];
              return (
                <li key={place.id} ref={watchRow} data-id={place.id}>
                  <button
                    type="button"
                    className={`saved-row ${on ? 'saved-on' : ''}`}
                    aria-current={on || undefined}
                    onClick={() =>
                      onSelect(
                        { lon: place.lon, lat: place.lat, label: place.label, subtitle: place.subtitle, ...(place.located && { located: true }) },
                        view?.day ?? null,
                        f?.zone,
                      )
                    }
                  >
                    <span className="saved-top">
                      <span className="saved-name">
                        <strong>
                          {place.located && <Icon name="locate" size={13} />}
                          {place.label}
                        </strong>
                        <small>{note.filter(Boolean).join(' · ')}</small>
                      </span>
                      {view && (
                        <>
                          <WeatherIcon name={view.icon} size={24} label={wxIconText(view.icon)} />
                          <b className="saved-temp">{formatBySettings('temp2m', settings, view.temp)}</b>
                        </>
                      )}
                    </span>
                    <span className="saved-more">
                      <span className="saved-text">
                        {view ? view.text : f === undefined ? t('loadingForecast') : t('noForecast')}
                      </span>
                      {view && <TempBar low={view.low} high={view.high} from={from} span={span} settings={settings} />}
                    </span>
                    <AlertLine alerts={alerts.byId[place.id] ?? []} />
                    {pickNotices(notices[place.id] ?? [], dayKey).map((n: Notice) => (
                      <span key={n.kind} className="saved-notice">
                        <Icon name={NOTICE_ICONS[n.kind]} size={14} />
                        {noticeText(n, nowMs, settings, f?.zone)}
                      </span>
                    ))}
                  </button>
                </li>
              );
            })}
          </ul>
          {alerts.failed && <div className="pin-note">{t('alertsUnchecked')}</div>}
        </>
      )}

      {(editing ? favorites : places).length === 0 && <EmptyNote />}

      <div className="saved-import-note" role="status">
        {importNote}
      </div>
      {(editing || favorites.length === 0) && (
        <div className="saved-files">
          <button type="button" className="saved-edit" onClick={() => fileRef.current?.click()}>
            {t('importPlaces')}
          </button>
          {favorites.length > 0 && (
            <button type="button" className="saved-edit" onClick={() => void saveFile(favorites)}>
              {t('exportPlaces')}
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ''; // so the same file can be picked again
              if (file) void importFile(file);
            }}
          />
        </div>
      )}
    </>
  );

  if (docked) {
    return (
      <section className="saved-panel" aria-label={t('savedLocations')}>
        {body}
      </section>
    );
  }
  return (
    <div className="drawer-backdrop drawer-left">
      <div className="drawer-sheet">
        <div className="drawer-handle" />
        {body}
      </div>
    </div>
  );
}

function EmptyNote() {
  const [before, after] = t('favoritesEmpty').split('{star}');
  return (
    <div className="fav-empty">
      {before}
      <Icon name="star" size={15} />
      {after}
    </div>
  );
}
