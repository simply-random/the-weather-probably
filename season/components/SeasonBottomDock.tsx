import { Icon } from '../../src/components/Icon';
import type { SignalOverlay } from '../data/signals';
import { st } from '../i18n';
import { PERIODS, type SeasonVar } from '../types';
import { SeasonLegend } from './SeasonLegend';

interface SeasonBottomDockProps {
  variable: SeasonVar;
  overlay: SignalOverlay;
  periodIndex: number;
  dateRange?: string;
  onVariable: (v: SeasonVar) => void;
  onPeriodIndex: (i: number) => void;
  onOpenSignals: () => void;
  onOpenSettings: () => void;
}

export function SeasonBottomDock({
  variable,
  overlay,
  periodIndex,
  dateRange,
  onVariable,
  onPeriodIndex,
  onOpenSignals,
  onOpenSettings,
}: SeasonBottomDockProps) {
  const period = PERIODS[periodIndex] ?? PERIODS[0];

  return (
    <section className="season-dock" aria-label={period.label()}>
      <SeasonLegend variable={variable} overlay={overlay} />

      <div className="season-dock-row">
        <div className="season-seg" role="group">
          <button
            type="button"
            className={variable === 'temp' ? 'active' : ''}
            onClick={() => onVariable('temp')}
          >
            {st('varTemp')}
          </button>
          <button
            type="button"
            className={variable === 'precip' ? 'active' : ''}
            onClick={() => onVariable('precip')}
          >
            {st('varPrecip')}
          </button>
        </div>
        <div className="season-dock-actions">
          <button type="button" className="season-pill-btn" onClick={onOpenSignals}>
            <Icon name="wave" size={16} />
            <span>{st('signals')}</span>
          </button>
          <button
            type="button"
            className="season-pill-btn"
            onClick={onOpenSettings}
            aria-label={st('settings')}
            title={st('settings')}
          >
            <Icon name="settings" size={16} />
          </button>
        </div>
      </div>

      <div className="season-slider-row">
        <div className="season-period-label">
          <span>{period.label()}</span>
          {dateRange && <small>{dateRange}</small>}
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
