import { useMemo, type ReactNode } from 'react';
import { fixed, t } from '../i18n';
import { useAir, useKp, useSea, useTides } from '../state/useOutdoors';
import { MAX_SURF_KM, airLevel, dayFrom, hourNear, type AirHour } from '../weather/extras';
import { compass } from '../weather/ramps';
import { auroraChance, peakKp, skyTonight, type SkyTonight } from '../weather/sky';
import { tideAt, type TideTurn } from '../weather/tides';
import type { WeatherManifest } from '../weather/types';
import { localTime } from '../weather/zone';
import { M_PER_FOOT, formatBySettings, formatClock, type UserSettings } from '../weather/units';
import { formatPillTime } from './BottomDock';
import { AirChart } from './AirChart';
import { Icon, type IconName } from './Icon';
import { SkyChart } from './SkyChart';

interface OutdoorsProps {
  lon: number;
  lat: number;
  hourly: Array<{ t: number; cloud: number }>;
  runs: Record<string, WeatherManifest>;
  /** Already-loaded particle forecast, when available. */
  air?: AirHour[] | null;
  /** The selected time, which the sea and air sections follow. */
  timeMs: number;
  nowMs: number;
  zone?: string;
  settings: UserSettings;
  onSelectTime?: (ms: number) => void;
}

/** What people going outside want to know beyond the weather: the night sky, the sea and particles in the air. */
export function Outdoors(props: OutdoorsProps) {
  return (
    <div className="fm-extra">
      <SkySection {...props} />
      <SeaSection {...props} />
      <TideSection {...props} />
      <AirSection {...props} />
    </div>
  );
}

function Section({ icon, title, verdict, note, chart, children }: {
  icon: IconName;
  title: string;
  verdict?: string;
  note?: string;
  chart?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="fm-hero fm-topic">
      <h3 className="with-icon">
        <Icon name={icon} size={16} /> {title}
      </h3>
      {verdict && <strong className="fm-verdict">{verdict}</strong>}
      {chart}
      {children && <div className="fm-detail-grid">{children}</div>}
      {note && <p className="fm-topic-note">{note}</p>}
    </section>
  );
}

function Tile({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="fm-tile">
      <span>{label}</span>
      <strong>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  );
}

/** The moon as it looks: `lit` of the disc, on the right while it grows, and the other way round in the south. */
function MoonIcon({ lit, waxing, south }: { lit: number; waxing: boolean; south: boolean }) {
  const edge = 9 * Math.abs(1 - 2 * lit);
  return (
    <svg className="icon" width="14" height="14" viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="9" fill="rgb(var(--tint) / 0.2)" />
      <path
        d={`M12 3A9 9 0 0 1 12 21A${edge} 9 0 0 ${lit > 0.5 ? 1 : 0} 12 3`}
        fill="var(--icon-moon)"
        transform={waxing === south ? 'matrix(-1 0 0 1 24 0)' : undefined}
      />
    </svg>
  );
}

function SkySection({ lon, lat, hourly, nowMs, zone, settings }: OutdoorsProps) {
  // Every ten minutes is enough
  const nowStep = Math.floor(nowMs / 600e3) * 600e3;
  const sky = useMemo(() => skyTonight(lat, lon, nowStep, hourly), [lat, lon, nowStep, hourly]);
  const periods = useKp(nowMs);
  const kp = periods && sky.dark ? peakKp(periods, sky.dark) : NaN;
  const clock = (ms: number) => formatClock(ms, settings.hour24, zone);
  const span = (s: { from: number; to: number }) => `${clock(s.from)} – ${clock(s.to)}`;
  const { dark, best, moon } = sky;

  return (
    <Section
      icon="night"
      title={t('sky')}
      verdict={t(`sky.${sky.verdict}`)}
      note={sky.moonlight ? t('moonlight') : undefined}
      chart={
        <SkyChart
          lat={lat}
          lon={lon}
          span={sky.day}
          best={best}
          lit={moon.lit}
          nowMs={nowStep}
          zone={zone}
          settings={settings}
        />
      }
    >
      {best && <Tile label={t('skyBest')} value={span(best)} />}
      {Number.isFinite(sky.cloud) && <Tile label={t('layer.cloud')} value={`${Math.round(sky.cloud)}%`} />}
      {dark && (
        <Tile
          label={t(dark.level === 'full' ? 'skyDark' : 'skyDarkest')}
          value={span(dark)}
          note={sky.neverFull && t('skyNotFull')}
        />
      )}
      <Tile
        label={t('moon')}
        value={
          <span className="fm-moon">
            <MoonIcon lit={moon.lit} waxing={moon.waxing} south={lat < 0} /> {t(`moon.${moon.phase}`)}
          </span>
        }
        note={[t('moonLit', { n: Math.round(moon.lit * 100) }), moonAllNight(sky)].filter(Boolean).join(' · ')}
      />
      {Number.isFinite(kp) && (
        <Tile label={t('aurora')} value={t(`aurora.${auroraChance(lat, lon, kp)}`)} note={`Kp ${Math.round(kp)} · NOAA SWPC`} />
      )}
    </Section>
  );
}

/** Where the moon is when it neither rises nor sets; the chart shows the times otherwise. */
function moonAllNight(sky: SkyTonight): string {
  return sky.moonEvents.length ? '' : t(sky.moonUp ? 'moonUp' : 'moonDown');
}

function SeaSection({ lon, lat, runs, timeMs, zone, settings }: OutdoorsProps) {
  const sea = useSea(runs.wave, lon, lat);
  const at = sea && hourNear(sea.hours, timeMs);
  if (!sea || !at || !Number.isFinite(at.wave)) return null;
  const highest = dayFrom(sea.hours, timeMs).reduce((a, b) => (b.wave > a.wave ? b : a), at);
  const detail = (period: number, dir: number) =>
    [
      Number.isFinite(period) && t('seaEvery', { n: Math.round(period) }),
      Number.isFinite(dir) && t('seaFrom', { dir: compass(dir) }),
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <Section
      icon="wave"
      title={t('sea')}
      note={sea.km > MAX_SURF_KM ? `${t('seaSheltered')} ${t('seaNote')}` : t('seaNote')}
    >
      <Tile label={t('layer.wave')} value={formatBySettings('wave', settings, at.wave)} note={detail(at.period, at.dir)} />
      <Tile
        label={t('layer.swell')}
        value={formatBySettings('swell', settings, at.swell)}
        note={detail(at.swellPeriod, at.swellDir)}
      />
      <Tile
        label={t('seaHighest')}
        value={formatBySettings('wave', settings, highest.wave)}
        note={formatPillTime(highest.t, settings.hour24, zone)}
      />
      <Tile label={t('layer.seatemp')} value={formatBySettings('seatemp', settings, at.temp)} />
      <Tile label={t('seaNearest')} value={`${formatBySettings('visibility', settings, sea.km)} ${compass(sea.bearing)}`} />
    </Section>
  );
}

const DAY_MS = 24 * 3600e3;
const TIDE_H = 70;
const TIDE_PAD = 8;
const TIDE_STEPS = 96;

/** Water level through one day, with the time and height of every high and low. */
function TideChart({ turns, from, timeMs, clock, level }: {
  turns: TideTurn[];
  from: number;
  timeMs: number;
  clock: (ms: number) => string;
  level: (m: number) => string;
}) {
  const heights = turns.map((turn) => turn.height);
  const [top, bottom] = [Math.max(...heights), Math.min(...heights)];
  const x = (ms: number) => ((ms - from) / DAY_MS) * 100;
  const y = (m: number) => TIDE_PAD + ((top - m) / (top - bottom || 1)) * (TIDE_H - 2 * TIDE_PAD);
  const line = Array.from({ length: TIDE_STEPS + 1 }, (_, i) => from + (i * DAY_MS) / TIDE_STEPS)
    .map((ms) => [x(ms), y(tideAt(turns, ms))])
    .filter(([, at]) => Number.isFinite(at))
    .map(([a, b]) => `${a.toFixed(2)},${b.toFixed(1)}`);
  const shown = turns.filter((turn) => turn.t >= from && turn.t < from + DAY_MS);
  if (!line.length) return null;
  return (
    <div className="tide-chart">
      <svg viewBox={`0 0 100 ${TIDE_H}`} height={TIDE_H} preserveAspectRatio="none" aria-hidden>
        <polygon points={`0,${TIDE_H} ${line.join(' ')} 100,${TIDE_H}`} className="tide-water" />
        <polyline points={line.join(' ')} className="tide-line" />
        <line x1={x(timeMs)} x2={x(timeMs)} y1="0" y2={TIDE_H} className="tide-now" />
      </svg>
      <ul className="tide-turns">
        {shown.map((turn) => (
          <li key={turn.t}>
            <span>{t(turn.high ? 'tideHigh' : 'tideLow')}</span>
            <strong>{clock(turn.t)}</strong>
            <small>{level(turn.height)}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TideSection({ lon, lat, timeMs, zone, settings }: OutdoorsProps) {
  const tides = useTides(lon, lat, timeMs);
  if (!tides) return null;
  const { turns, station, km } = tides;
  const next = turns.find((turn) => turn.t > timeMs);
  if (!next) return null;
  const { hour, minute } = localTime(timeMs, zone);
  const from = Math.floor(timeMs / 60e3) * 60e3 - (hour * 60 + minute) * 60e3;
  const clock = (ms: number) => formatClock(ms, settings.hour24, zone);
  // A foot and a half matters here, so more exact than wave heights
  const level = (m: number) =>
    settings.precip === 'in' ? `${fixed(m / M_PER_FOOT, 1)} ft` : `${fixed(m, 1)} m`;
  return (
    <Section
      icon="tide"
      title={t('tides')}
      verdict={t(next.high ? 'tideRising' : 'tideFalling', { time: clock(next.t) })}
      note={t('tideNote', { station: station.name, distance: formatBySettings('visibility', settings, km) })}
      chart={<TideChart turns={turns} from={from} timeMs={timeMs} clock={clock} level={level} />}
    />
  );
}

function AirSection({ lon, lat, runs, air: providedAir, timeMs, nowMs, zone, settings, onSelectTime }: OutdoorsProps) {
  const loadedAir = useAir(providedAir === undefined ? runs.aero : undefined, lon, lat);
  const air = providedAir !== undefined ? providedAir : loadedAir;
  const at = air && hourNear(air, timeMs);
  if (!air || !at || !Number.isFinite(at.pm25)) return null;
  const level = airLevel(dayFrom(air, timeMs));
  return (
    <Section
      icon="particles"
      title={t('air')}
      verdict={level ? t(`air.${level}`) : undefined}
      note={t('airNote')}
      chart={
        <AirChart
          hours={air}
          timeMs={timeMs}
          nowMs={nowMs}
          zone={zone}
          settings={settings}
          onSelectTime={onSelectTime}
        />
      }
    >
      {(['pm25', 'pm10', 'dust'] as const).map((id) => (
        <Tile key={id} label={t(`layer.${id}`)} value={formatBySettings(id, settings, at[id])} />
      ))}
    </Section>
  );
}
