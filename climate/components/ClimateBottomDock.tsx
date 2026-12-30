import { ct } from '../i18n';
import { DECADES, type ClimateDecade, type ClimateScenario } from '../types';

interface ClimateBottomDockProps {
  scenario: ClimateScenario;
  decade: ClimateDecade;
  globalWarmingC?: number;
  unit: 'C' | 'F';
  onScenario: (sc: ClimateScenario) => void;
  onDecade: (dec: ClimateDecade) => void;
}

function fmtDelta(c: number, unit: 'C' | 'F'): string {
  const val = unit === 'F' ? c * 1.8 : c;
  const sign = val >= 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}°${unit}`;
}

export function ClimateBottomDock({
  scenario,
  decade,
  globalWarmingC,
  unit,
  onScenario,
  onDecade,
}: ClimateBottomDockProps) {
  const start = decade - 9;
  const end = decade + 10;
  const idx = Math.max(0, DECADES.indexOf(decade));
  const subParts = [
    ct('decadeWindow', { start, end }),
    globalWarmingC !== undefined && Number.isFinite(globalWarmingC)
      ? `Global ${fmtDelta(globalWarmingC, unit)}`
      : null,
  ].filter(Boolean);

  return (
    <section className="season-dock" aria-label={ct('decadeLabel', { decade })}>
      <div className="season-slider-row">
        <div className="season-period-label">
          <span>{ct('decadeLabel', { decade })}</span>
          {subParts.length > 0 && <small>{subParts.join(' · ')}</small>}
        </div>
        <input
          type="range"
          className="season-slider"
          min={0}
          max={DECADES.length - 1}
          step={1}
          value={idx}
          onChange={(e) => onDecade(DECADES[Number(e.target.value)] ?? 2070)}
          aria-label={ct('decadeLabel', { decade })}
        />
        <div className="season-seg" role="group" aria-label={ct('scenario')}>
          <button
            type="button"
            className={scenario === 'ssp245' ? 'active' : ''}
            onClick={() => onScenario('ssp245')}
          >
            {ct('ssp245Short')}
          </button>
          <button
            type="button"
            className={scenario === 'ssp585' ? 'active' : ''}
            onClick={() => onScenario('ssp585')}
          >
            {ct('ssp585Short')}
          </button>
        </div>
      </div>
    </section>
  );
}
