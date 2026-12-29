import { useRef, useState, type ReactNode } from 'react';
import { formatCoords, locale, t } from '../i18n';
import { useDesktop } from '../state/useDesktop';
import { useSwipe } from '../state/useSwipe';
import type { Agreement, DailyRow } from '../weather/daily';
import { AIR_LEVEL_COLOURS, type AirHour, type AirSummary } from '../weather/extras';
import { localTime } from '../weather/zone';
import { DailyRows } from './DailyRows';
import { Icon, WeatherIcon } from './Icon';
import { layerName } from './LayerDrawer';
import { Outdoors } from './Outdoors';
import { PlaceDots } from './PlaceCard';
import { RainSoon, WET_RATE } from './RainSoon';
import { Meteogram, selectedPointIndex, type ChartMetric, type MeteogramPoint } from './Meteogram';
import { alertLevel, type NwsAlertProperties } from '../weather/overlays';
import { compass } from '../weather/ramps';
import { chanceAt, roundChance, uvLevel, type DayOutlook, type Outlook } from '../weather/outlook';
import type { Quarter } from '../weather/soon';
import type { StationObservation } from '../weather/stationObs';
import { conditionText, unusualWord } from '../weather/summary';
import type { WeatherManifest } from '../weather/types';
import {
  calcHumidity,
  calcSunTimes,
  formatBySettings,
  formatClock,
  formatHourTick,
  formatWeekday,
  isNightAt,
  wxIcon,
  windUnitLabel,
  wxIconText,
  type UserSettings,
} from '../weather/units';

export interface CurrentSnapshot {
  temp: number;
  feels: number;
  dew: number;
  windSpeed: number;
  windDir: number;
  gust: number;
  pressure: number;
  cloud: number;
  precip: number;
  solar: number;
  wx: number;
}

export interface ModelCompareRow {
  model: string;
  temp: number;
  wind: number;
  precip: number;
  cloud: number;
  activeVal: number;
}

interface ForecastModalProps {
  open: boolean;
  onClose: () => void;
  label: string;
  lon: number;
  lat: number;
  layer: string;
  activeTimeMs: number;
  manifest: WeatherManifest | null;
  /** Every hour of the place's forecast. */
  placeHourly: Array<{ t: number; cloud: number }>;
  /** Newest runs, including those for the sea and particles. */
  runs: Record<string, WeatherManifest>;
  nowMs: number;
  /** The next hours in steps of 15 minutes, where a run has them, and what they say. */
  soon: Quarter[];
  soonText: string;
  settings: UserSettings;
  /** Names of the saved places to step through, and which of them this is; -1 when it isn't one. */
  savedNames: string[];
  savedIndex: number;
  onStep: (step: -1 | 1) => void;
  isFav: boolean;
  onToggleFav: () => void;
  onShare: () => void;
  onSelectTime: (ms: number) => void;
  onSelectDay: (row: DailyRow) => void;
  currentSnapshot: CurrentSnapshot | null;
  observation: StationObservation | null;
  air: AirHour[] | null;
  airInfo: AirSummary | null;
  hourlyPoints: MeteogramPoint[];
  extension: { fromMs: number; source: string } | null;
  dailyRows: DailyRow[];
  agreement: Map<string, Agreement>;
  outlook: Outlook | null;
  dayOutlook: Map<string, DayOutlook>;
  zone?: string;
  /** Name of the place's time zone, when it differs from the device's. */
  zoneName: string;
  modelRows: ModelCompareRow[];
  alerts: NwsAlertProperties[];
  alertsFailed: boolean;
  /** Which models the hours and days come from. */
  modelNote: string;
  /** The runs behind the hourly and the daily numbers. */
  source: string;
  dailySource: string;
  loading: boolean;
}

const CHARTS = [
  { id: 'temp', label: 'colTemp' },
  { id: 'rain', label: 'colPrecip' },
  { id: 'wind', label: 'colWind' },
] as const;

function unitOf(chart: ChartMetric, settings: UserSettings): string {
  if (chart === 'temp') return `°${settings.temp}`;
  return chart === 'rain' ? `${settings.precip}/h` : windUnitLabel(settings.wind);
}

/** Numbers few people need, folded away. */
function More({ title, className = '', children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <details className={`setting-section fm-more ${className}`}>
      <summary>
        {title}
        <Icon name="chevron" size={16} />
      </summary>
      {children}
    </details>
  );
}

export function ForecastModal({
  open,
  onClose,
  label,
  lon,
  lat,
  layer,
  activeTimeMs,
  manifest,
  placeHourly,
  runs,
  nowMs,
  soon,
  soonText,
  settings,
  savedNames,
  savedIndex: listIndex,
  onStep,
  isFav,
  onToggleFav,
  onShare,
  onSelectTime,
  onSelectDay,
  currentSnapshot,
  observation,
  air,
  airInfo,
  hourlyPoints,
  extension,
  dailyRows,
  agreement,
  outlook,
  dayOutlook,
  zone,
  zoneName,
  modelRows,
  alerts,
  alertsFailed,
  modelNote,
  source,
  dailySource,
  loading,
}: ForecastModalProps) {
  const desktop = useDesktop();
  const hoursRef = useRef<HTMLElement>(null);
  const [chart, setChart] = useState<ChartMetric>('temp');
  const [openAlertId, setOpenAlertId] = useState<string | null>(null);

  const savedIndex = savedNames.length > 1 ? listIndex : -1;
  const { moving, handlers } = useSwipe(savedIndex, savedNames.length, onStep);

  if (!open) return null;

  const snap = currentSnapshot;
  const humidity = snap ? calcHumidity(snap.temp, snap.dew) : NaN;
  const activeDay = localTime(activeTimeMs, zone).day;
  // Sunrise on the date at the place, which can differ from the date in UTC
  const sun = calcSunTimes(lat, lon, Date.parse(activeDay));
  const heroIcon = snap ? wxIcon(snap.wx, snap.cloud, snap.precip, isNightAt(lat, lon, activeTimeMs)) : 'partly';
  const condition = snap ? conditionText(snap) : '';

  const selectedIdx = selectedPointIndex(hourlyPoints, activeTimeMs);
  const dayLen = (() => {
    if (!sun) return '—';
    const diffMin = Math.max(0, Math.round((sun.sunset - sun.sunrise) / 60e3));
    return t('dayLength', { h: Math.floor(diffMin / 60), m: diffMin % 60 });
  })();

  const block = chanceAt(outlook, activeTimeMs);
  const day = dayOutlook.get(activeDay);
  const hourOf = (ms: number) => formatHourTick(ms, settings.hour24, zone);

  const tiles = (
    <div className="fm-detail-grid">
      {block && (
        <div className="fm-tile">
          <span>{t('rainOrSnow')}</span>
          <strong>{roundChance(block.pct)}%</strong>
          <small>{`${hourOf(block.from)} – ${hourOf(block.to)}`}</small>
        </div>
      )}
      {day?.uv && (
        <div className="fm-tile">
          <span>{t('layer.uv')}</span>
          <strong>
            {Math.round(day.uv.value)} · {t(`uv.${uvLevel(day.uv.value)}`)}
          </strong>
          <small>{t('uvPeak', { time: formatClock(day.uv.ms, settings.hour24, zone) })}</small>
        </div>
      )}
      {day?.unusual !== undefined && (
        <div className="fm-tile">
          <span>{t('layer.anomaly')}</span>
          <strong>{formatBySettings('anomaly', settings, day.unusual)}</strong>
          <small>{unusualWord(day.unusual)}</small>
        </div>
      )}
      {airInfo && (
        <div className="fm-tile">
          <span>{t('air')}</span>
          <strong className="fm-air-val">
            {airInfo.level && (
              <i className="air-dot" style={{ background: AIR_LEVEL_COLOURS[airInfo.level] }} aria-hidden />
            )}
            {airInfo.level ? t(`air.${airInfo.level}`) : formatBySettings('pm25', settings, airInfo.at.pm25)}
          </strong>
          <small>
            {t('short.pm25')} {formatBySettings('pm25', settings, airInfo.at.pm25)}
          </small>
        </div>
      )}
      <div className="fm-tile">
        <span>{t('windAndGusts')}</span>
        <strong>
          {snap && Number.isFinite(snap.windSpeed)
            ? `${formatBySettings('wind10m', settings, snap.windSpeed)} ${compass(snap.windDir)}`
            : '—'}
        </strong>
        <small>
          {t('gustsValue', {
            value: snap && Number.isFinite(snap.gust) ? formatBySettings('gust', settings, snap.gust) : '—',
          })}
        </small>
      </div>
      <div className="fm-tile">
        <span>{t('layer.rh')}</span>
        <strong>{Number.isFinite(humidity) ? `${Math.round(humidity)}%` : '—'}</strong>
        <small>{t('humidityNote')}</small>
      </div>
      <div className="fm-tile">
        <span>{t('layer.dew2m')}</span>
        <strong>{snap ? formatBySettings('dew2m', settings, snap.dew) : '—'}</strong>
        <small>{t('dewPointNote')}</small>
      </div>
      <div className="fm-tile">
        <span>{t('pressure')}</span>
        <strong>{snap ? formatBySettings('pressure', settings, snap.pressure) : '—'}</strong>
        <small>{t('pressureNote')}</small>
      </div>
      <div className="fm-tile">
        <span>{t('cloudsAndSolar')}</span>
        <strong>{snap ? formatBySettings('cloud', settings, snap.cloud) : '—'}</strong>
        <small>
          {snap && Number.isFinite(snap.solar) ? formatBySettings('solar', settings, snap.solar) : '—'}
        </small>
      </div>
      <div className="fm-tile">
        <span>{t('sunAndDay')}</span>
        <strong>{sun ? formatClock(sun.sunrise, settings.hour24, zone) : '—'}</strong>
        <small>{sun ? `${formatClock(sun.sunset, settings.hour24, zone)} · ${dayLen}` : t('polar')}</small>
      </div>
    </div>
  );

  return (
    <div className="fm-backdrop" onClick={onClose}>
      <div className="fm-sheet" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <div className={`fm-frame ${savedIndex >= 0 ? 'fm-swipe' : ''}`} {...handlers}>
          <div className="drawer-handle" />

          <div className="fm-header">
            <div className="fm-title-wrap">
              <h2>{label}</h2>
              <span>
                {formatCoords(lat, lon)}
                {zoneName ? ` · ${t('localTimes', { zone: zoneName })}` : ''}
              </span>
              {modelNote && <span>{modelNote}</span>}
            </div>
            <div className="fm-header-actions">
              <button
                type="button"
                className="fm-star-btn"
                onClick={onShare}
                aria-label={t('shareLink')}
                title={t('shareLink')}
              >
                <Icon name="share" size={15} />
              </button>
              <button
                type="button"
                className={`fm-star-btn ${isFav ? 'fm-star-on' : ''}`}
                onClick={onToggleFav}
                aria-label={isFav ? t('removeFavorite') : t('saveFavorite')}
              >
                <Icon name="star" size={16} filled={isFav} />
              </button>
              <button type="button" className="close-btn" onClick={onClose} aria-label={t('close')}>
                <Icon name="close" size={16} />
              </button>
            </div>
          </div>

          {savedIndex >= 0 && <PlaceDots names={savedNames} index={savedIndex} onStep={onStep} />}

          <div className="fm-body" ref={moving}>
            <div className="fm-summary">
              {/* Active NWS Weather Alerts */}
              {alertsFailed && <div className="fm-loading">{t('alertsFailed')}</div>}
              {alerts.length > 0 && (
                <div className="fm-alerts">
                  {alerts.map((a) => {
                    const expanded = openAlertId === a.id;
                    const level = alertLevel(a.event);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        className="fm-alert-card"
                        style={{ borderLeftColor: a.color }}
                        onClick={() => setOpenAlertId(expanded ? null : a.id)}
                      >
                        <div className="fm-alert-head">
                          <strong className="with-icon">
                            <Icon name="alert" size={16} /> {a.event}
                          </strong>
                          <span>{expanded ? t('hide') : t('details')}</span>
                        </div>
                        <div className="fm-alert-headline">{a.headline}</div>
                        {level && <div className="alert-level">{t(`alertLevel.${level}`)}</div>}
                        {expanded && a.description && (
                          <p className="fm-alert-desc">{a.description}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Hero Summary Card */}
              <div className="fm-hero">
                <div className="fm-hero-main">
                  <WeatherIcon name={heroIcon} size={52} />
                  <div>
                    <div className="fm-hero-temp">
                      {snap ? formatBySettings('temp2m', settings, snap.temp) : '—'}
                    </div>
                    <div className="fm-hero-sub">
                      {condition ? `${condition} · ` : ''}
                      {t('feelsValue', { value: snap ? formatBySettings('feels', settings, snap.feels) : '—' })}
                    </div>
                  </div>
                </div>
                {observation && Math.abs(activeTimeMs - nowMs) <= 1.5 * 3600e3 && (
                  <div className="pin-obs fm-obs">
                    <strong>{t('observed')}</strong>{' '}
                    <span>
                      {observation.stationName} ({observation.stationId}, {Math.round(observation.distanceKm)} km)
                      {' · '}
                      {(() => {
                        const mins = Math.max(0, Math.round((nowMs - observation.timeMs) / 60e3));
                        return mins < 2 ? t('justNow') : t('minutesAgo', { n: mins });
                      })()}
                      {Number.isFinite(observation.temp) && ` · ${formatBySettings('temp2m', settings, observation.temp)}`}
                      {Number.isFinite(observation.windSpeed) &&
                        ` · ${formatBySettings('wind10m', settings, observation.windSpeed)}${Number.isFinite(observation.windDir) ? ` ${compass(observation.windDir)}` : ''}`}
                    </span>
                  </div>
                )}
                {desktop && tiles}
              </div>
              {!desktop && <div className="fm-hero fm-tiles">{tiles}</div>}

              <Outdoors
                lon={lon}
                lat={lat}
                hourly={placeHourly}
                runs={runs}
                air={air}
                timeMs={activeTimeMs}
                nowMs={nowMs}
                zone={zone}
                settings={settings}
                onSelectTime={onSelectTime}
              />
            </div>

            <div className="fm-detail">
              {loading && <div className="fm-loading">{t('loadingExtended')}</div>}

              {soon.length > 0 && soonText && (
                <section className="fm-soon">
                  <div className="fm-section-head">
                    <h3>{t('group.rain')}</h3>
                  </div>
                  <strong>{soonText}</strong>
                  {soon.some((q) => q.rate >= WET_RATE) && (
                    <RainSoon quarters={soon} label={soonText} settings={settings} zone={zone} />
                  )}
                  <p className="fm-topic-note">{t('soonNote')}</p>
                </section>
              )}

              <section className="fm-hours" ref={hoursRef}>
                <div className="fm-section-head">
                  <h3>{t('hourly')}</h3>
                  <span>
                    {new Date(activeTimeMs).toLocaleDateString(locale(), {
                      weekday: 'short', month: 'short', day: 'numeric', timeZone: zone,
                    })}
                  </span>
                </div>
                <div className="seg-group">
                  {CHARTS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`seg-btn ${chart === c.id ? 'seg-active' : ''}`}
                      aria-pressed={chart === c.id}
                      onClick={() => setChart(c.id)}
                    >
                      {t(c.label)}
                    </button>
                  ))}
                </div>
                <Meteogram
                  metric={chart}
                  chances={outlook?.chances}
                  zone={zone}
                  extension={extension}
                  points={hourlyPoints}
                  lon={lon}
                  lat={lat}
                  layer={layer}
                  settings={settings}
                  activeTimeMs={activeTimeMs}
                  onSelectTime={onSelectTime}
                />
                <div className="mg-caption">
                  <span>{unitOf(chart, settings)}</span>
                  {chart === 'rain' && outlook && outlook.chances.length > 0 && (
                    <span>
                      {t('chanceNote', { source: [...new Set(outlook.chances.map((b) => b.source))].join(', ') })}
                    </span>
                  )}
                  {chart !== 'rain' && <span className="mg-dashed">{layerName(chart === 'wind' ? 'gust' : 'feels')}</span>}
                  {(() => {
                    const maxModels = Math.max(0, ...hourlyPoints.map((p) => p.spread?.models ?? 0));
                    return maxModels >= 2 ? <span className="mg-spread">{t('spreadRange', { n: maxModels })}</span> : null;
                  })()}
                  {extension && hourlyPoints.some((p) => p.t >= extension.fromMs) && (
                    <span>
                      {t('continuesWith', {
                        time: `${formatWeekday(extension.fromMs, zone)} ${formatHourTick(extension.fromMs, settings.hour24, zone)}`,
                        source: extension.source,
                      })}
                    </span>
                  )}
                </div>
              </section>

              <section className="fm-daily-list">
                <div className="fm-section-head">
                  <h3>{t('daily')}</h3>
                </div>
                {dailySource !== source && <div className="fm-loading">{t('dailyFrom', { source: dailySource })}</div>}
                {dailyRows.length === 0 && !loading && (
                  <div className="fm-loading">{t('noDaily')}</div>
                )}
                {dailyRows.length > 0 && (
                  <DailyRows
                    rows={dailyRows}
                    agreement={agreement}
                    outlook={dayOutlook}
                    activeDay={activeDay}
                    zone={zone}
                    settings={settings}
                    onSelect={(row) => {
                      onSelectDay(row);
                      // The chart now starts at that day, and may be scrolled out of sight
                      hoursRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }}
                  />
                )}
              </section>

              <More title={t('allHourly')}>
                <div className="fm-table-wrap">
                  <table className="fm-table">
                    <thead>
                      <tr>
                        <th>{t('colTime')}</th>
                        <th>{t('colSky')}</th>
                        <th>{t('colTemp')}</th>
                        <th>{t('colFeels')}</th>
                        <th>{t('colPrecip')}</th>
                        <th>{t('colWind')}</th>
                        <th>{t('colCloud')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hourlyPoints.map((p, i) => {
                        const isSel = i === selectedIdx;
                        const icon = wxIcon(p.wx ?? 0, p.cloud ?? NaN, p.precip, isNightAt(lat, lon, p.t));
                        return (
                          <tr
                            key={p.t}
                            className={isSel ? 'fm-row-active' : ''}
                            onClick={() => onSelectTime(p.t)}
                          >
                            <td>
                              <div className="fm-time-cell">
                                <strong>{formatHourTick(p.t, settings.hour24, zone)}</strong>
                                <small>{formatWeekday(p.t, zone)}</small>
                              </div>
                            </td>
                            <td>
                              <WeatherIcon name={icon} size={20} label={wxIconText(icon)} />
                            </td>
                            <td>
                              <strong>{formatBySettings('temp2m', settings, p.temp)}</strong>
                            </td>
                            <td>{p.feels !== undefined ? formatBySettings('feels', settings, p.feels) : '—'}</td>
                            <td>{p.precip >= 0.05 ? formatBySettings('precip', settings, p.precip) : '—'}</td>
                            <td>
                              {Number.isFinite(p.windSpeed) ? (
                                <span className="fm-wind-cell">
                                  <Icon
                                    name="wind-arrow"
                                    size={10}
                                    filled
                                    className="mg-arrow"
                                    style={{ transform: `rotate(${Math.round(p.windDir + 180)}deg)` }}
                                  />
                                  {formatBySettings('wind10m', settings, p.windSpeed)}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td>{p.cloud !== undefined && Number.isFinite(p.cloud) ? `${Math.round(p.cloud)}%` : '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </More>

              <More title={t('models')} className="fm-models">
                <div className="fm-table-wrap">
                  <table className="fm-table">
                    <thead>
                      <tr>
                        <th>{t('colModel')}</th>
                        <th>{t('colTemp')}</th>
                        <th>{t('colWind')}</th>
                        <th>{t('colPrecip')}</th>
                        <th>{t('colCloud')}</th>
                        <th>{t('colActive')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {modelRows.length === 0 && !loading && (
                        <tr>
                          <td colSpan={6} className="fm-empty-td">
                            {t('noModels')}
                          </td>
                        </tr>
                      )}
                      {modelRows.map((r) => {
                        const isCur = manifest && r.model === manifest.model.toUpperCase();
                        return (
                          <tr key={r.model} className={isCur ? 'fm-row-active' : ''}>
                            <td>
                              <strong>{r.model}</strong>
                            </td>
                            <td>{formatBySettings('temp2m', settings, r.temp)}</td>
                            <td>{formatBySettings('wind10m', settings, r.wind)}</td>
                            <td>{formatBySettings('precip', settings, r.precip)}</td>
                            <td>{formatBySettings('cloud', settings, r.cloud)}</td>
                            <td>
                              <strong>{formatBySettings(layer, settings, r.activeVal)}</strong>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </More>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
