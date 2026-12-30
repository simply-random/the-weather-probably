import type { ClimateMapLayer } from '../types';
import { CLIMATE_LAYER_META } from './ClimateLayersDrawer';

interface ClimateLegendProps {
  layer: ClimateMapLayer;
  unit: 'C' | 'F';
}

export function ClimateLegend({ layer, unit }: ClimateLegendProps) {
  const meta = CLIMATE_LAYER_META[layer];
  let gradient = 'linear-gradient(to top, #2563eb, #fde047, #fb923c, #ef4444, #7f1d1d, #4c0519)';
  let topLabel = unit === 'F' ? '+15°F' : '+8°C';
  let midLabel = unit === 'F' ? '+5°F' : '+3°C';
  let botLabel = '0°';

  if (layer === 'precip_pct') {
    gradient = 'linear-gradient(to top, #78350f, #f59e0b, #e2e8f0, #2dd4bf, #115e59)';
    topLabel = '+45%';
    midLabel = '0%';
    botLabel = '-40%';
  } else if (layer === 'hot_days') {
    gradient = 'linear-gradient(to top, #fef3c7, #fde047, #fb923c, #ef4444, #991b1b, #4c0519)';
    topLabel = '+110d';
    midLabel = '+40d';
    botLabel = '0d';
  } else if (layer === 'frost_days') {
    gradient = 'linear-gradient(to top, #991b1b, #dc2626, #f97316, #fed7aa, #93c5fd)';
    topLabel = '+15d';
    midLabel = '-30d';
    botLabel = '-90d';
  } else if (layer === 'dry_days') {
    gradient = 'linear-gradient(to top, #0f766e, #5eead4, #e2e8f0, #f59e0b, #78350f)';
    topLabel = '+35d';
    midLabel = '0d';
    botLabel = '-20d';
  }

  return (
    <div className="season-scale-column" aria-label={meta.label()}>
      <div className="legend-pill">
        <span className="legend-title">{meta.shortLabel()}</span>
        <div className="legend-body">
          <div className="legend-bar" style={{ background: gradient }} />
          <div className="legend-ticks">
            <span>{topLabel}</span>
            <span>{midLabel}</span>
            <span>{botLabel}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
