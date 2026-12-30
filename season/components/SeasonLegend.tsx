import type { SignalOverlay } from '../data/signals';
import { st } from '../i18n';
import type { SeasonVar } from '../types';

export function SeasonLegend({ variable, overlay }: { variable: SeasonVar; overlay: SignalOverlay }) {
  if (overlay === 'past30') {
    return (
      <div className="season-legend" aria-hidden="true">
        <div
          className="season-legend-bar"
          style={{
            background:
              'linear-gradient(90deg, #1e3a8a 0%, #2563eb 25%, #93c5fd 42%, rgba(255,255,255,0.2) 50%, #fdba74 58%, #dc2626 75%, #7f1d1d 100%)',
          }}
        />
        <div className="season-legend-labels">
          <span>-5 °C</span>
          <span>{st('overlayPast30')}</span>
          <span>+5 °C</span>
        </div>
      </div>
    );
  }

  if (overlay === 'sst') {
    return (
      <div className="season-legend" aria-hidden="true">
        <div
          className="season-legend-bar"
          style={{
            background:
              'linear-gradient(90deg, #1e3a8a 0%, #2563eb 25%, #93c5fd 42%, rgba(255,255,255,0.2) 50%, #fdba74 58%, #dc2626 75%, #7f1d1d 100%)',
          }}
        />
        <div className="season-legend-labels">
          <span>-3 °C</span>
          <span>{st('overlaySst')}</span>
          <span>+3 °C</span>
        </div>
      </div>
    );
  }

  if (overlay === 'soil') {
    return (
      <div className="season-legend" aria-hidden="true">
        <div
          className="season-legend-bar"
          style={{
            background:
              'linear-gradient(90deg, #78350f 0%, #d97706 25%, #fcd34d 42%, rgba(255,255,255,0.2) 50%, #86efac 58%, #16a34a 75%, #14532d 100%)',
          }}
        />
        <div className="season-legend-labels">
          <span>-80 mm</span>
          <span>{st('overlaySoil')}</span>
          <span>+80 mm</span>
        </div>
      </div>
    );
  }

  const below = variable === 'temp' ? st('colder') : st('drier');
  const above = variable === 'temp' ? st('warmer') : st('wetter');
  const gradient =
    variable === 'temp'
      ? 'linear-gradient(90deg, #1d4ed8 0%, #3b82f6 25%, #93c5fd 38%, rgba(255,255,255,0.25) 50%, #fdba74 62%, #f97316 75%, #991b1b 100%)'
      : 'linear-gradient(90deg, #78350f 0%, #d97706 25%, #fcd34d 38%, rgba(255,255,255,0.25) 50%, #86efac 62%, #22c55e 75%, #14532d 100%)';

  return (
    <div className="season-legend" aria-hidden="true">
      <div className="season-legend-bar" style={{ background: gradient }} />
      <div className="season-legend-labels">
        <span>90% {below}</span>
        <span>{st('equalChances')}</span>
        <span>{above} 90%</span>
      </div>
    </div>
  );
}
