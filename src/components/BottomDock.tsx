import type { Map as MaplibreMap } from 'maplibre-gl';
import type { ReactNode } from 'react';
import { locale, t } from '../i18n';
import { useDockHeight } from '../state/bottomEdge';
import type { LiveFrames } from '../state/useObservations';
import type { LiveKind } from '../weather/choices';
import { validTime } from '../weather/fieldData';
import { minutesAgo, runAge } from '../weather/summary';
import type { DecodedField, WeatherManifest } from '../weather/types';
import { formatClock, formatWeekday, type UserSettings } from '../weather/units';
import { localTime, zoneNote } from '../weather/zone';
import { Icon } from './Icon';
import { WeatherKey } from './Legend';

export function formatPillTime(ms: number, hour24: boolean, zone?: string): string {
  return `${formatWeekday(ms, zone)} ${formatClock(ms, hour24, zone)}`;
}

interface ScrubberProps {
  title: string;
  note: ReactNode;
  label: string;
  count: number;
  index: number;
  playing: boolean;
  onTogglePlay: () => void;
  onSelect: (idx: number) => void;
}

function Scrubber({ title, note, label, count, index, playing, onTogglePlay, onSelect }: ScrubberProps) {
  return (
    <div className="scrubber-row">
      <button type="button" className="play-btn" onClick={onTogglePlay} aria-label={playing ? t('pause') : t('play')}>
        <Icon name={playing ? 'pause' : 'play'} size={17} filled />
      </button>
      <div className="scrubber-col">
        <div className="scrubber-meta">
          <strong>{title}</strong>
          <span>{note}</span>
        </div>
        <input
          className="time-slider"
          type="range"
          min={0}
          max={Math.max(0, count - 1)}
          value={index}
          onChange={(e) => onSelect(Number(e.target.value))}
          aria-label={label}
        />
      </div>
    </div>
  );
}

interface RadarDockProps {
  /** The colour scale, unless it stands beside the map. */
  scale: ReactNode;
  /** Keys for what is drawn over the map: fronts and alerts. */
  overlayKeys: ReactNode;
  kind: LiveKind;
  onKind: (kind: LiveKind) => void;
  live: LiveFrames<{ id: string; timeMs: number; source?: string }>;
  settings: UserSettings;
  /** Time zone of the selected place. */
  zone?: string;
  nowMs: number;
  playing: boolean;
  onTogglePlay: () => void;
  onSelectFrame: (idx: number) => void;
  onExit: () => void;
}

export function RadarDock({ scale, overlayKeys, kind, onKind, live, settings, zone, nowMs, playing, onTogglePlay, onSelectFrame, onExit }: RadarDockProps) {
  const { frame, frames, frameIdx, failed } = live;
  const satellite = kind === 'satellite';
  const source = satellite ? 'NASA, EUMETSAT' : frame?.source === 'iem' ? `IEM (${t('areaUs')})` : 'RainViewer';
  const dock = useDockHeight();
  return (
    <footer ref={dock} className="bottom-dock">
      <div className="radar-dock-top">
        <div className="seg-group live-kinds">
          {(['radar', 'satellite'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`seg-btn ${k === kind ? 'seg-active' : ''}`}
              aria-pressed={k === kind}
              onClick={() => onKind(k)}
            >
              {k === kind && <span className="live-dot" />} {t(k === 'radar' ? 'railRadar' : 'satellite')}
            </button>
          ))}
        </div>
        <button type="button" className="back-fcst-btn" onClick={onExit}>
          {t('backToForecast')}
        </button>
      </div>
      {satellite ? <p className="dock-note">{t('satelliteNote')}</p> : scale}
      {overlayKeys}
      <Scrubber
        title={frame ? `${formatClock(frame.timeMs, settings.hour24, zone)} ${zoneNote(frame.timeMs, zone)}` : t('loadingRadar')}
        note={
          failed ? (
            <span className="run-late">{t(satellite ? 'satellitePartial' : 'radarPartial')}</span>
          ) : (
            frame && `${minutesAgo(frame.timeMs, nowMs)} · ${source}`
          )
        }
        label={t(satellite ? 'satelliteFrame' : 'radarFrame')}
        count={frames.length}
        index={frameIdx}
        playing={playing}
        onTogglePlay={onTogglePlay}
        onSelect={onSelectFrame}
      />
    </footer>
  );
}

interface DayTab {
  key: string;
  label: string;
  /** Hour index shown when the tab is tapped: the first for the run's first day, else the one nearest 1 PM. */
  idx: number;
}

export function dayTabs(manifest: WeatherManifest, hours: number[], zone?: string): DayTab[] {
  const tabs = new Map<string, DayTab & { diff: number }>();
  hours.forEach((h, idx) => {
    const ms = validTime(manifest.dir, h);
    const { day: key, hour } = localTime(ms, zone);
    const diff = Math.abs(hour - 13);
    const cur = tabs.get(key);
    if (!cur) {
      const label = new Date(ms).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', timeZone: zone });
      tabs.set(key, { key, label, idx, diff });
    } else if (diff < cur.diff && tabs.size > 1) {
      cur.idx = idx;
      cur.diff = diff;
    }
  });
  return Array.from(tabs.values());
}

interface ForecastDockProps {
  scale: ReactNode;
  overlayKeys: ReactNode;
  map: MaplibreMap | null;
  field: DecodedField | null;
  manifest: WeatherManifest | null;
  layer: string;
  layerLabel: string;
  settings: UserSettings;
  hours: number[];
  hourIdx: number;
  timeMs: number;
  /** Time zone of the selected place. */
  zone?: string;
  nowMs: number;
  playing: boolean;
  onTogglePlay: () => void;
  onSelectHour: (idx: number) => void;
}

export function ForecastDock(props: ForecastDockProps) {
  const { manifest, layer, layerLabel, settings, hours, hourIdx, timeMs, zone, nowMs, playing } = props;
  const age = manifest && runAge(manifest, nowMs);
  const dock = useDockHeight();
  return (
    <footer ref={dock} className="bottom-dock">
      {layer === 'wx' ? <WeatherKey map={props.map} field={props.field} /> : props.scale}
      {props.overlayKeys}
      <div className="day-tabs">
        {manifest &&
          dayTabs(manifest, hours, zone).map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`day-tab ${tab.key === localTime(timeMs, zone).day ? 'day-tab-active' : ''}`}
              onClick={() => props.onSelectHour(tab.idx)}
            >
              {tab.label}
            </button>
          ))}
      </div>
      <Scrubber
        title={`${formatPillTime(timeMs, settings.hour24, zone)} ${zoneNote(timeMs, zone)}`}
        note={
          <>
            {layerLabel}
            {manifest && age && (
              <span className={age.stale ? 'run-late' : ''} title={t('runAgeHint')}>
                {' '}
                · {manifest.title}, {age.text}
                {age.stale ? ` ${t('updateLate')}` : ''}
              </span>
            )}
          </>
        }
        label={t('forecastHour')}
        count={hours.length}
        index={hourIdx}
        playing={playing}
        onTogglePlay={props.onTogglePlay}
        onSelect={props.onSelectHour}
      />
    </footer>
  );
}
