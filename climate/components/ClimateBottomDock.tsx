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

  return (
    <section className="climate-dock" aria-label={ct('decadeLabel', { decade })}>
      <div className="climate-dock-top">
        <div className="climate-decade-label">
          <span>{ct('decadeLabel', { decade })}</span>
          <small>
            {ct('decadeWindow', { start, end })}
            {globalWarmingC !== undefined && Number.isFinite(globalWarmingC)
              ? ` · Global ${fmtDelta(globalWarmingC, unit)}`
              : ''}
          </small>
        </div>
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

      <div className="climate-decade-pills" role="group" aria-label={ct('decadeLabel', { decade })}>
        {DECADES.map((d) => (
          <button
            key={d}
            type="button"
            className={`climate-decade-btn ${decade === d ? 'active' : ''}`}
            onClick={() => onDecade(d)}
          >
            {ct('decadeLabel', { decade: d })}
          </button>
        ))}
      </div>
    </section>
  );
}
