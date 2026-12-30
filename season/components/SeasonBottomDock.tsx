import { PERIODS } from '../types';

interface SeasonBottomDockProps {
  periodIndex: number;
  dateRange?: string;
  sourceLabel?: string;
  onPeriodIndex: (i: number) => void;
}

export function SeasonBottomDock({ periodIndex, dateRange, sourceLabel, onPeriodIndex }: SeasonBottomDockProps) {
  const period = PERIODS[periodIndex] ?? PERIODS[0];
  const subParts = [dateRange, sourceLabel].filter(Boolean);

  return (
    <section className="season-dock" aria-label={period.label()}>
      <div className="season-slider-row">
        <div className="season-period-label">
          <span>{period.label()}</span>
          {subParts.length > 0 && <small>{subParts.join(' · ')}</small>}
        </div>
        <input
          type="range"
          className="season-slider"
          min={0}
          max={PERIODS.length - 1}
          step={1}
          value={periodIndex}
          onChange={(e) => onPeriodIndex(Number(e.target.value))}
          aria-label={period.label()}
        />
      </div>
    </section>
  );
}
