import type { ClimateMapLayer } from '../types';
import { CLIMATE_LAYER_META } from './ClimateLayersDrawer';

interface LegendCell {
  label: string;
  colour: string;
  ink: string;
}

const DARK = '#0f172a';
const LIGHT = '#ffffff';
const NEUTRAL = 'rgba(148, 163, 184, 0.32)';

function warmingCells(unit: 'C' | 'F'): LegendCell[] {
  const vals = [0, 1, 2, 3, 4, 6, 8];
  const colours = [
    [NEUTRAL, 'var(--text)'],
    ['#fde047', DARK],
    ['#fb923c', DARK],
    ['#ef4444', LIGHT],
    ['#b91c1c', LIGHT],
    ['#7f1d1d', LIGHT],
    ['#4c0519', LIGHT],
  ] as const;
  return vals.map((c, i) => ({
    label: c === 0 ? '0' : `+${unit === 'F' ? Math.round(c * 1.8) : c}`,
    colour: colours[i][0],
    ink: colours[i][1],
  }));
}

const PRECIP_CELLS: LegendCell[] = [
  { label: '-40', colour: '#78350f', ink: LIGHT },
  { label: '-25', colour: '#b45309', ink: LIGHT },
  { label: '-12', colour: '#f59e0b', ink: DARK },
  { label: '0', colour: NEUTRAL, ink: 'var(--text)' },
  { label: '+12', colour: '#2dd4bf', ink: DARK },
  { label: '+25', colour: '#0d9488', ink: LIGHT },
  { label: '+45', colour: '#115e59', ink: LIGHT },
];

const HOT_CELLS: LegendCell[] = [
  { label: '0', colour: NEUTRAL, ink: 'var(--text)' },
  { label: '+5', colour: '#fde047', ink: DARK },
  { label: '+15', colour: '#fb923c', ink: DARK },
  { label: '+35', colour: '#ef4444', ink: LIGHT },
  { label: '+65', colour: '#991b1b', ink: LIGHT },
  { label: '+110', colour: '#4c0519', ink: LIGHT },
];

const FROST_CELLS: LegendCell[] = [
  { label: '-90', colour: '#991b1b', ink: LIGHT },
  { label: '-55', colour: '#dc2626', ink: LIGHT },
  { label: '-25', colour: '#f97316', ink: LIGHT },
  { label: '-8', colour: '#fdba74', ink: DARK },
  { label: '0', colour: NEUTRAL, ink: 'var(--text)' },
  { label: '+15', colour: '#2563eb', ink: LIGHT },
];

const DRY_CELLS: LegendCell[] = [
  { label: '-20', colour: '#0f766e', ink: LIGHT },
  { label: '-8', colour: '#5eead4', ink: DARK },
  { label: '0', colour: NEUTRAL, ink: 'var(--text)' },
  { label: '+8', colour: '#f59e0b', ink: DARK },
  { label: '+20', colour: '#b45309', ink: LIGHT },
  { label: '+35', colour: '#78350f', ink: LIGHT },
];

export function ClimateLegend({ layer, unit }: { layer: ClimateMapLayer; unit: 'C' | 'F' }) {
  const meta = CLIMATE_LAYER_META[layer];
  let title = `°${unit}`;
  let cells: LegendCell[] = warmingCells(unit);

  if (layer === 'precip_pct') {
    title = '%';
    cells = PRECIP_CELLS;
  } else if (layer === 'hot_days') {
    title = 'd/yr';
    cells = HOT_CELLS;
  } else if (layer === 'frost_days') {
    title = 'd/yr';
    cells = FROST_CELLS;
  } else if (layer === 'dry_days') {
    title = 'd/yr';
    cells = DRY_CELLS;
  }

  return (
    <div className="scale-column season-scale-column" title={meta.label()} aria-label={meta.label()}>
      <div className="scale">
        <span className="scale-title">{title}</span>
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
