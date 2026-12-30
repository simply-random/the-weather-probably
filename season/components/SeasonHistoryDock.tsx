import {
  availableYearsForWindow,
  formatHistoryWindowLabel,
  type HistoryManifest,
  type HistoryMapMode,
  type HistorySpan,
  type HistoryViewState,
  type HistoryWindow,
} from '../data/history';
import { st } from '../i18n';

interface SeasonHistoryDockProps {
  manifest: HistoryManifest | null;
  state: HistoryViewState;
  analogYears: number[];
  loading: boolean;
  onChange: (patch: Partial<HistoryViewState>) => void;
  onExit: () => void;
}

const WINDOWS: readonly HistoryWindow[] = [1, 3, 5, 10, 20, 30];
const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export function SeasonHistoryDock({ manifest, state, analogYears, loading, onChange, onExit }: SeasonHistoryDockProps) {
  const availYears = manifest ? availableYearsForWindow(manifest, state.month, state.span) : [];
  const minYear = availYears[0] ?? 1997;
  const maxYear = availYears[availYears.length - 1] ?? new Date().getUTCFullYear() - 1;
  const clampedYear = Math.max(minYear, Math.min(maxYear, state.year));
  const clampedCompare = Math.max(minYear, Math.min(maxYear, state.compareYear));

  const setMode = (mode: HistoryMapMode) => onChange({ mode });
  const setSpan = (span: HistorySpan) => onChange({ span });

  return (
    <section className="season-dock season-history-dock" aria-label={st('pastYears')}>
      <div className="season-hdock-top">
        <div className="season-hdock-modes" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={state.mode === 'single'}
            className={`season-hdock-pill ${state.mode === 'single' ? 'active' : ''}`}
            onClick={() => setMode('single')}
          >
            {st('historyModeSingle')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={state.mode === 'avg'}
            className={`season-hdock-pill ${state.mode === 'avg' ? 'active' : ''}`}
            onClick={() => setMode('avg')}
          >
            {st('historyModeAvg')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={state.mode === 'diff'}
            className={`season-hdock-pill ${state.mode === 'diff' ? 'active' : ''}`}
            onClick={() => setMode('diff')}
          >
            {st('historyModeDiff')}
          </button>
          {analogYears.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={state.mode === 'analog'}
              className={`season-hdock-pill ${state.mode === 'analog' ? 'active' : ''}`}
              onClick={() => setMode('analog')}
            >
              Analogs
            </button>
          )}
        </div>

        <div className="season-hdock-window">
          <button
            type="button"
            className={`season-hdock-pill ${state.span === 'month' ? 'active' : ''}`}
            onClick={() => setSpan('month')}
          >
            1m
          </button>
          <button
            type="button"
            className={`season-hdock-pill ${state.span === 'season' ? 'active' : ''}`}
            onClick={() => setSpan('season')}
          >
            3m
          </button>
          <select
            className="season-hdock-select"
            value={state.month}
            aria-label={st('historyWindow')}
            onChange={(e) => onChange({ month: Number(e.target.value) })}
          >
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {formatHistoryWindowLabel(m, state.span)}
              </option>
            ))}
          </select>
        </div>

        <button type="button" className="season-hdock-exit" onClick={onExit}>
          {st('overlayForecast')}
        </button>
      </div>

      <div className="season-hdock-controls">
        {!manifest ? (
          <span className="season-hdock-status">{st('historyUnavailable')}</span>
        ) : state.mode === 'single' ? (
          <>
            <div className="season-period-label">
              <span>{clampedYear}</span>
              <small>
                {formatHistoryWindowLabel(state.month, state.span)} · Copernicus {manifest.source}
                {loading ? ' …' : ''}
              </small>
            </div>
            <input
              type="range"
              className="season-slider"
              min={minYear}
              max={maxYear}
              step={1}
              value={clampedYear}
              onChange={(e) => onChange({ year: Number(e.target.value) })}
              aria-label={st('historyModeSingle')}
            />
          </>
        ) : state.mode === 'avg' ? (
          <div className="season-hdock-avg-row">
            <span className="season-hdock-label">
              {st('historyLastYears', { n: state.windowYears })} ({formatHistoryWindowLabel(state.month, state.span)}) · Copernicus {manifest.source}
              {loading ? ' …' : ''}
            </span>
            <div className="season-hdock-modes">
              {WINDOWS.map((w) => (
                <button
                  key={w}
                  type="button"
                  className={`season-hdock-pill ${state.windowYears === w ? 'active' : ''}`}
                  onClick={() => onChange({ windowYears: w })}
                >
                  {w}y
                </button>
              ))}
            </div>
          </div>
        ) : state.mode === 'analog' ? (
          <div className="season-hdock-avg-row">
            <span className="season-hdock-label">
              Years like this ({analogYears.slice(0, 5).join(', ')}) · {formatHistoryWindowLabel(state.month, state.span)} · Copernicus {manifest.source}
              {loading ? ' …' : ''}
            </span>
          </div>
        ) : (
          <div className="season-hdock-diff-row">
            <select
              className="season-hdock-select"
              value={clampedYear}
              aria-label="Year A"
              onChange={(e) => onChange({ year: Number(e.target.value) })}
            >
              {availYears.slice().reverse().map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <span className="season-hdock-minus">−</span>
            <select
              className="season-hdock-select"
              value={clampedCompare}
              aria-label="Year B"
              onChange={(e) => onChange({ compareYear: Number(e.target.value) })}
            >
              {availYears.slice().reverse().map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <span className="season-hdock-status">
              {formatHistoryWindowLabel(state.month, state.span)} · Copernicus {manifest.source}
              {loading ? ' …' : ''}
            </span>
          </div>
        )}
      </div>
    </section>
  );
}
