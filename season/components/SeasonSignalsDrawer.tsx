import { Icon } from '../../src/components/Icon';
import type { EnsoPlumeData } from '../data/client';
import type {
  AoNaoData,
  EnsoStatusData,
  MjoData,
  PolarVortexData,
  SeaIceData,
  SignalOverlay,
  SnowData,
} from '../data/signals';
import { st } from '../i18n';
import { EnsoPlumeChart } from './EnsoPlumeChart';
import { MjoPhaseChart } from './MjoPhaseChart';
import { PolarVortexChart } from './PolarVortexChart';

interface SeasonSignalsDrawerProps {
  open: boolean;
  ensoStatus: EnsoStatusData | null;
  ensoPlume: EnsoPlumeData | null;
  polarVortex: PolarVortexData | null;
  aoNao: AoNaoData | null;
  mjo: MjoData | null;
  seaIce: SeaIceData | null;
  snow: SnowData | null;
  overlay: SignalOverlay;
  onOverlay: (next: SignalOverlay) => void;
  onClose: () => void;
}

const OVERLAY_OPTIONS: Array<{ id: SignalOverlay; label: () => string }> = [
  { id: 'none', label: () => st('overlayForecast') },
  { id: 'past30', label: () => st('overlayPast30') },
  { id: 'sst', label: () => st('overlaySst') },
  { id: 'soil', label: () => st('overlaySoil') },
  { id: 'usdm', label: () => st('overlayUsdm') },
  { id: 'cpc', label: () => st('overlayCpc') },
];

export function SeasonSignalsDrawer({
  open,
  ensoStatus,
  ensoPlume,
  polarVortex,
  aoNao,
  mjo,
  seaIce,
  snow,
  overlay,
  onOverlay,
  onClose,
}: SeasonSignalsDrawerProps) {
  if (!open) return null;

  const fmtAnom = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} M km²`;

  return (
    <div className="season-drawer-backdrop" onClick={onClose}>
      <aside className="season-drawer" onClick={(e) => e.stopPropagation()} aria-label={st('signals')}>
        <div className="season-drawer-head">
          <h3>{st('signals')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={st('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        {/* Map overlay switcher */}
        <div className="season-field">
          <label>{st('mapOverlay')}</label>
          <div className="season-overlay-grid">
            {OVERLAY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`season-chip ${overlay === opt.id ? 'active' : ''}`}
                onClick={() => onOverlay(opt.id)}
              >
                {opt.label()}
              </button>
            ))}
          </div>
        </div>

        {/* ENSO Status */}
        {ensoStatus && (
          <div className="season-signal-card">
            <div className="season-signal-head">
              <strong>ENSO Status</strong>
              <span className="season-signal-badge">{ensoStatus.alertStatus}</span>
            </div>
            {ensoStatus.synopsis && <p className="season-note">{ensoStatus.synopsis}</p>}
            <div className="season-source-line">
              {ensoStatus.nino34Ssta !== null &&
                `Niño 3.4: ${ensoStatus.nino34Ssta >= 0 ? '+' : ''}${ensoStatus.nino34Ssta.toFixed(1)} °C`}
              {ensoStatus.oniAnom !== null &&
                ` · ONI (${ensoStatus.oniSeason}): ${ensoStatus.oniAnom >= 0 ? '+' : ''}${ensoStatus.oniAnom.toFixed(1)} °C`}
            </div>
          </div>
        )}

        {/* ENSO Plume */}
        {ensoPlume && <EnsoPlumeChart data={ensoPlume} />}

        {/* Polar Vortex & SSW */}
        {polarVortex && <PolarVortexChart data={polarVortex} aoNao={aoNao} />}

        {/* MJO 8-phase wheel */}
        {mjo && <MjoPhaseChart data={mjo} />}

        {/* Sea ice & snow extent */}
        {(seaIce || snow) && (
          <div className="season-signal-card">
            <div className="season-signal-head">
              <strong>Ice &amp; Snow</strong>
            </div>
            {seaIce && (
              <>
                <div className="season-outlook-text">
                  <span>Arctic sea ice</span>
                  <strong>
                    {seaIce.arctic.extentMkm2.toFixed(2)} M km² ({fmtAnom(seaIce.arctic.anomMkm2)})
                  </strong>
                </div>
                <div className="season-outlook-text">
                  <span>Antarctic sea ice</span>
                  <strong>
                    {seaIce.antarctic.extentMkm2.toFixed(2)} M km² ({fmtAnom(seaIce.antarctic.anomMkm2)})
                  </strong>
                </div>
              </>
            )}
            {snow && (
              <div className="season-outlook-text">
                <span>NH snow cover</span>
                <strong>{snow.nhSnowMkm2.toFixed(1)} M km²</strong>
              </div>
            )}
            <div className="season-source-line">
              {seaIce?.source}
              {seaIce && snow ? ' · ' : ''}
              {snow?.source}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
