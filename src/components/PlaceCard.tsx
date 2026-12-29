import { t } from '../i18n';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useSwipe } from '../state/useSwipe';
import type { Place } from '../weather/home';
import type { Quarter } from '../weather/soon';
import type { NwsAlertProperties } from '../weather/overlays';
import { compass } from '../weather/ramps';
import { conditionText } from '../weather/summary';
import { formatBySettings, isNightAt, wxIcon, type UserSettings } from '../weather/units';
import type { Agreement, DailyRow } from '../weather/daily';
import { AIR_LEVEL_COLOURS, type AirSummary } from '../weather/extras';
import type { DayOutlook } from '../weather/outlook';
import type { StationObservation } from '../weather/stationObs';
import { DailyRows, DayStrip } from './DailyRows';
import type { CurrentSnapshot } from './ForecastModal';
import { Brand } from './Brand';
import { Icon, WeatherIcon } from './Icon';
import { layerName } from './LayerDrawer';
import { RainSoon } from './RainSoon';
import { Meteogram, type MeteogramPoint } from './Meteogram';

/** Card above the bottom dock. Publishes its height so the map buttons can stay clear of it. */
function Sheet({ label, hold = false, children }: {
  label: string;
  /** Keep the height, while another place loads. */
  hold?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const holding = useRef(hold);
  const height = useRef(0);
  useLayoutEffect(() => {
    holding.current = hold;
    ref.current!.style.minHeight = hold && height.current ? `${height.current}px` : '';
  }, [hold]);
  useEffect(() => {
    const el = ref.current!;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      if (!holding.current) height.current = el.offsetHeight;
      root.style.setProperty('--sheet-height', `${el.offsetHeight}px`);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--sheet-height');
    };
  }, []);
  return (
    <section ref={ref} className="pin-sheet" aria-label={label}>
      {children}
    </section>
  );
}

/** With more places than this, their number is shown instead of dots. */
const MAX_DOTS = 12;

/** Which saved place this is, with buttons to the ones beside it. */
export function PlaceDots({ names, index, onStep }: { names: string[]; index: number; onStep: (step: -1 | 1) => void }) {
  const button = (step: -1 | 1) => {
    const name = names[index + step];
    return (
      <button
        type="button"
        className={step < 0 ? 'pin-prev' : 'pin-next'}
        disabled={name === undefined}
        onClick={() => onStep(step)}
        aria-label={name === undefined ? undefined : t(step < 0 ? 'previousPlace' : 'nextPlace', { name })}
        aria-hidden={name === undefined || undefined}
      >
        <Icon name="chevron" size={14} />
      </button>
    );
  };
  const position = `${index + 1} / ${names.length}`;
  return (
    <div className="pin-dots">
      {button(-1)}
      {names.length > MAX_DOTS ? (
        <span>{position}</span>
      ) : (
        <span role="img" aria-label={position}>
          {names.map((_, i) => (
            <i key={i} className={i === index ? 'pin-dot-on' : ''} />
          ))}
        </span>
      )}
      {button(1)}
    </div>
  );
}

/** Layers whose value the card already shows. */
const SHOWN_LAYERS = new Set(['temp2m', 'feels', 'wx', 'wind10m']);

/** Layers for which the card has a value of its own, in the US from a more exact model than the map's. */
const OWN_VALUES = new Set(['pop', 'uv']);

interface PlaceCardProps {
  place: Place;
  /** The time the numbers are for, e.g. "Now". */
  when: string;
  timeMs: number;
  nowMs: number;
  snapshot: CurrentSnapshot | null;
  observation: StationObservation | null;
  /** Short statements about the coming hours and tomorrow. */
  headlines: string[];
  /** The next hours in steps of 15 minutes, when it rains or snows in them. */
  soon: Quarter[];
  points: MeteogramPoint[];
  extension: { fromMs: number; source: string } | null;
  days: DailyRow[];
  agreement: Map<string, Agreement>;
  outlook: Map<string, DayOutlook>;
  /** Chance (%) of rain or snow around the selected time, and the UV index then; NaN when unknown. */
  chance: number;
  uv: number;
  air: AirSummary | null;
  activeDay: string;
  /** Room for a list of days; otherwise they are shown side by side. */
  roomy: boolean;
  zone?: string;
  /** Name of the place's time zone, when it differs from the device's. */
  zoneName: string;
  /** Which models the hours and days come from. */
  modelNote: string;
  onOpenModels: () => void;
  /** Set when the numbers are not from the run on the map. */
  sourceNote: string;
  alerts: NwsAlertProperties[];
  alertsFailed: boolean;
  loading: boolean;
  layer: string;
  /** That layer's value at the place. */
  layerValue: number;
  /** The layer on the map, and its value here when place forecasts don't have it. */
  mapLayer: string;
  mapValue: string;
  settings: UserSettings;
  /** Names of the saved places to step through, and which of them this is; -1 when it isn't one. */
  savedNames: string[];
  savedIndex: number;
  onStep: (step: -1 | 1) => void;
  isFav: boolean;
  onToggleFav: () => void;
  onShare: () => void;
  onExpand: () => void;
  onClose: () => void;
  onSelectTime: (ms: number) => void;
  onSelectDay: (row: DailyRow) => void;
}

export function PlaceCard(props: PlaceCardProps) {
  const { place, snapshot: now, settings, layer, layerValue, alerts, points, loading, isFav } = props;
  const night = isNightAt(place.lat, place.lon, props.timeMs);
  const fmt = (id: string, v: number) => formatBySettings(id, settings, v);
  const headlines = props.headlines.filter(Boolean);
  const savedIndex = props.savedNames.length > 1 ? props.savedIndex : -1;
  const { moving, handlers } = useSwipe(savedIndex, props.savedNames.length, props.onStep);
  const Days = props.roomy ? DailyRows : DayStrip;

  return (
    <Sheet label={t('forecastFor', { place: place.label })} hold={loading && savedIndex >= 0}>
      <div className={savedIndex >= 0 ? 'pin-swipe' : undefined} {...handlers}>
        <div ref={moving}>
          <div className="pin-header">
            <div>
              <div className="pin-title">
                {place.label}
                {place.subtitle ? ` · ${place.subtitle}` : ''}
                {props.zoneName && <span className="pin-zone"> · {t('localTimes', { zone: props.zoneName })}</span>}
              </div>
              {now && (
                <div className="pin-now">
                  <WeatherIcon name={wxIcon(now.wx, now.cloud, now.precip, night)} size={30} />
                  <span className="pin-big">{fmt('temp2m', now.temp)}</span>
                  <span>
                    <b>{props.when}</b> {conditionText(now)}
                  </span>
                </div>
              )}
            </div>
            <div className="pin-actions">
              <button
                type="button"
                className="pin-star-btn"
                onClick={props.onShare}
                aria-label={t('shareLink')}
                title={t('shareLink')}
              >
                <Icon name="share" size={15} />
              </button>
              <button
                type="button"
                className={`pin-star-btn ${isFav ? 'fm-star-on' : ''}`}
                onClick={props.onToggleFav}
                aria-label={isFav ? t('removeFavorite') : t('saveFavorite')}
              >
                <Icon name="star" size={16} filled={isFav} />
              </button>
              <button type="button" className="expand-btn" onClick={props.onExpand}>
                {t('fullForecast')} <Icon name="expand" size={12} />
              </button>
              <button type="button" className="close-btn" onClick={props.onClose} aria-label={t('closeForecast')}>
                <Icon name="close" size={16} />
              </button>
            </div>
          </div>

          {now && (
            <div className="pin-metrics">
              {Number.isFinite(now.feels) && <span>{t('feelsValue', { value: fmt('feels', now.feels) })}</span>}
              {Number.isFinite(now.windSpeed) && (
                <span>
                  {t('windValue', { value: `${fmt('wind10m', now.windSpeed)} ${compass(now.windDir)}` })}{' '}
                  {props.mapValue && layer === 'wind10m' && '(10 m)'}
                </span>
              )}
              {props.chance >= (props.mapLayer === 'pop' ? 0 : 5) && <span>{t('chanceValue', { n: props.chance })}</span>}
              {props.uv >= (props.mapLayer === 'uv' ? 0 : 0.5) && <span>{t('uvValue', { n: Math.round(props.uv) })}</span>}
              {props.air?.level && (
                <span className="pin-air">
                  <i className="air-dot" style={{ background: AIR_LEVEL_COLOURS[props.air.level] }} aria-hidden />
                  {t('airValue', { level: t(`air.${props.air.level}`) })}
                </span>
              )}
              {!SHOWN_LAYERS.has(layer) && Number.isFinite(layerValue) && (
                <span>
                  {layerName(layer)} {fmt(layer, layerValue)}
                </span>
              )}
              {props.mapValue && !OWN_VALUES.has(props.mapLayer) && <span>{props.mapValue}</span>}
            </div>
          )}
          {props.observation && Math.abs(props.timeMs - props.nowMs) <= 1.5 * 3600e3 && (
            <div className="pin-obs">
              <strong>{t('observed')}</strong>{' '}
              <span>
                {props.observation.stationId} ({Math.round(props.observation.distanceKm)} km)
                {' · '}
                {(() => {
                  const mins = Math.max(0, Math.round((props.nowMs - props.observation.timeMs) / 60e3));
                  return mins < 2 ? t('justNow') : t('minutesAgo', { n: mins });
                })()}
                {Number.isFinite(props.observation.temp) && ` · ${fmt('temp2m', props.observation.temp)}`}
                {Number.isFinite(props.observation.windSpeed) &&
                  ` · ${fmt('wind10m', props.observation.windSpeed)}${Number.isFinite(props.observation.windDir) ? ` ${compass(props.observation.windDir)}` : ''}`}
              </span>
            </div>
          )}
          {props.modelNote && (
            <button type="button" className="pin-models" onClick={props.onOpenModels} title={t('forecastModel')}>
              {props.modelNote} <span aria-hidden="true">▾</span>
            </button>
          )}
          {headlines.length > 0 && <div className="pin-headline">{headlines.join(' · ')}</div>}
          {props.soon.length > 0 && <RainSoon quarters={props.soon} label={headlines[0] ?? ''} settings={settings} zone={props.zone} />}
          {alerts.length > 0 && (
            <button type="button" className="pin-alert" style={{ borderLeftColor: alerts[0].color }} onClick={props.onExpand}>
              <Icon name="alert" size={16} />
              {alerts.length > 1 ? t('andMore', { event: alerts[0].event, n: alerts.length - 1 }) : alerts[0].event}
            </button>
          )}
          {props.alertsFailed && <div className="pin-note">{t('alertsUnchecked')}</div>}
        </div>
      </div>
      {savedIndex >= 0 && <PlaceDots names={props.savedNames} index={savedIndex} onStep={props.onStep} />}

      {points.length > 0 ? (
        <Meteogram
          points={points}
          lon={place.lon}
          lat={place.lat}
          layer={layer}
          settings={settings}
          zone={props.zone}
          extension={props.extension}
          activeTimeMs={props.timeMs}
          onSelectTime={props.onSelectTime}
        />
      ) : (
        <div className="mg-empty">{loading ? t('loadingForecast') : t('noForecast')}</div>
      )}
      {props.days.length > 0 && (
        <div className="pin-days">
          <Days
            rows={props.days}
            agreement={props.agreement}
            outlook={props.outlook}
            activeDay={props.activeDay}
            zone={props.zone}
            settings={settings}
            onSelect={props.onSelectDay}
          />
        </div>
      )}
      {props.sourceNote && <div className="pin-note">{props.sourceNote}</div>}
    </Sheet>
  );
}

interface WelcomeCardProps {
  locating: boolean;
  onLocate: () => void;
  onClose: () => void;
}

/** Shown until the app knows a place to open on. */
export function WelcomeCard({ locating, onLocate, onClose }: WelcomeCardProps) {
  return (
    <Sheet label={t('chooseLocation')}>
      <div className="pin-header">
        <Brand />
        <button type="button" className="close-btn" onClick={onClose} aria-label={t('close')}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <strong className="welcome-title">{t('welcomeTitle')}</strong>
      <div className="welcome-row">
        <button type="button" className="expand-btn" onClick={onLocate} disabled={locating}>
          <Icon name="locate" size={16} /> {locating ? t('findingYou') : t('useMyLocation')}
        </button>
        <span className="pin-note">{t('welcomeHint')}</span>
      </div>
    </Sheet>
  );
}
