import type { SignalOverlay } from '../data/signals';
import { st } from '../i18n';
import type { SeasonVar } from '../types';

interface LegendCell {
  label: string;
  colour: string;
  ink: string;
}

const DARK = '#0f172a';
const LIGHT = '#ffffff';
const NEUTRAL = 'rgba(148, 163, 184, 0.32)';

const TEMP_CELLS: LegendCell[] = [
  { label: '90', colour: '#1d4ed8', ink: LIGHT },
  { label: '70', colour: '#3b82f6', ink: LIGHT },
  { label: '50', colour: '#93c5fd', ink: DARK },
  { label: '=', colour: NEUTRAL, ink: 'var(--text)' },
  { label: '50', colour: '#fdba74', ink: DARK },
  { label: '70', colour: '#f97316', ink: LIGHT },
  { label: '90', colour: '#991b1b', ink: LIGHT },
];

const PRECIP_CELLS: LegendCell[] = [
  { label: '90', colour: '#78350f', ink: LIGHT },
  { label: '70', colour: '#d97706', ink: LIGHT },
  { label: '50', colour: '#fcd34d', ink: DARK },
  { label: '=', colour: NEUTRAL, ink: 'var(--text)' },
  { label: '50', colour: '#86efac', ink: DARK },
  { label: '70', colour: '#22c55e', ink: DARK },
  { label: '90', colour: '#14532d', ink: LIGHT },
];

const PAST30_CELLS: LegendCell[] = [
  { label: '-5', colour: '#1e3a8a', ink: LIGHT },
  { label: '-3', colour: '#2563eb', ink: LIGHT },
  { label: '-1', colour: '#93c5fd', ink: DARK },
  { label: '0', colour: NEUTRAL, ink: 'var(--text)' },
  { label: '+1', colour: '#fdba74', ink: DARK },
  { label: '+3', colour: '#dc2626', ink: LIGHT },
  { label: '+5', colour: '#7f1d1d', ink: LIGHT },
];

const SST_CELLS: LegendCell[] = [
  { label: '-3', colour: '#1e3a8a', ink: LIGHT },
  { label: '-2', colour: '#2563eb', ink: LIGHT },
  { label: '-1', colour: '#93c5fd', ink: DARK },
  { label: '0', colour: NEUTRAL, ink: 'var(--text)' },
  { label: '+1', colour: '#fdba74', ink: DARK },
  { label: '+2', colour: '#dc2626', ink: LIGHT },
  { label: '+3', colour: '#7f1d1d', ink: LIGHT },
];

const SOIL_CELLS: LegendCell[] = [
  { label: '-80', colour: '#78350f', ink: LIGHT },
  { label: '-40', colour: '#d97706', ink: LIGHT },
  { label: '-15', colour: '#fcd34d', ink: DARK },
  { label: '0', colour: NEUTRAL, ink: 'var(--text)' },
  { label: '+15', colour: '#86efac', ink: DARK },
  { label: '+40', colour: '#16a34a', ink: LIGHT },
  { label: '+80', colour: '#14532d', ink: LIGHT },
];

const HIST_PRECIP_CELLS: LegendCell[] = [
  { label: '-80', colour: '#78350f', ink: LIGHT },
  { label: '-45', colour: '#b45309', ink: LIGHT },
  { label: '-20', colour: '#fcd34d', ink: DARK },
  { label: '0', colour: NEUTRAL, ink: 'var(--text)' },
  { label: '+20', colour: '#86efac', ink: DARK },
  { label: '+45', colour: '#16a34a', ink: LIGHT },
  { label: '+80', colour: '#14532d', ink: LIGHT },
];

export function SeasonLegend({
  variable,
  overlay,
  historyActive,
}: {
  variable: SeasonVar;
  overlay: SignalOverlay;
  historyActive?: boolean;
}) {
  let unit = '%';
  let cells = variable === 'temp' ? TEMP_CELLS : PRECIP_CELLS;
  let description =
    variable === 'temp'
      ? `${st('colder')} – ${st('equalChances')} – ${st('warmer')}`
      : `${st('drier')} – ${st('equalChances')} – ${st('wetter')}`;

  if (historyActive && overlay === 'none') {
    if (variable === 'temp') {
      unit = '°C';
      cells = PAST30_CELLS;
      description = `${st('pastYears')} (${st('varTemp')}, °C)`;
    } else {
      unit = '%';
      cells = HIST_PRECIP_CELLS;
      description = `${st('pastYears')} (${st('varPrecip')}, %)`;
    }
  } else if (overlay === 'past30') {
    unit = '°C';
    cells = PAST30_CELLS;
    description = st('overlayPast30');
  } else if (overlay === 'sst') {
    unit = '°C';
    cells = SST_CELLS;
    description = st('overlaySst');
  } else if (overlay === 'soil') {
    unit = 'mm';
    cells = SOIL_CELLS;
    description = st('overlaySoil');
  }

  return (
    <div className="scale-column season-scale-column" title={description} aria-label={description}>
      <div className="scale">
        <span className="scale-title">{unit}</span>
        <div className="scale-cells">
          {cells.map((c, i) => (
            <span key={i} style={{ background: c.colour, color: c.ink }}>
              {c.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
