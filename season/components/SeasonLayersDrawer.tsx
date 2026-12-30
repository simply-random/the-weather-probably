import { Icon, type IconName } from '../../src/components/Icon';
import { t } from '../../src/i18n';
import { st } from '../i18n';

export type SeasonMapLayer = 'temp' | 'precip' | 'past30' | 'sst' | 'soil';

export const SEASON_LAYER_META: Record<
  SeasonMapLayer,
  { icon: IconName; label: () => string; shortLabel: () => string; source: string }
> = {
  temp: { icon: 'temperature', label: () => st('varTemp'), shortLabel: () => t('short.temp2m'), source: 'GEFS · C3S · CFSv2' },
  precip: { icon: 'precipitation', label: () => st('varPrecip'), shortLabel: () => t('short.precip'), source: 'GEFS · C3S · CFSv2' },
  past30: { icon: 'unusual', label: () => st('overlayPast30'), shortLabel: () => '30d', source: 'NOAA CPC' },
  sst: { icon: 'wave', label: () => st('overlaySst'), shortLabel: () => 'SST', source: 'NOAA OISST v2.1' },
  soil: { icon: 'humidity', label: () => st('overlaySoil'), shortLabel: () => 'Soil', source: 'NOAA CPC Soil' },
};

const LAYER_ORDER: readonly SeasonMapLayer[] = ['temp', 'precip', 'past30', 'sst', 'soil'];

interface SeasonLayersDrawerProps {
  open: boolean;
  layer: SeasonMapLayer;
  showUsdm: boolean;
  showCpc: boolean;
  onSelectLayer: (next: SeasonMapLayer) => void;
  onToggleUsdm: () => void;
  onToggleCpc: () => void;
  onClose: () => void;
}

export function SeasonLayersDrawer({
  open,
  layer,
  showUsdm,
  showCpc,
  onSelectLayer,
  onToggleUsdm,
  onToggleCpc,
  onClose,
}: SeasonLayersDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop">
      <aside className="drawer-sheet season-drawer" aria-label={t('layers')}>
        <div className="drawer-handle" />
        <div className="season-drawer-head">
          <h3>{t('layers')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={st('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="season-field">
          <div className="season-layer-grid">
            {LAYER_ORDER.map((id) => {
              const meta = SEASON_LAYER_META[id];
              const active = layer === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`season-layer-tile ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onSelectLayer(id)}
                >
                  <Icon name={meta.icon} size={18} />
                  <span className="season-layer-text">
                    <span>{meta.label()}</span>
                    <small className="season-layer-src">{meta.source}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="season-field">
          <label>{st('mapOverlay')}</label>
          <div className="season-overlay-grid">
            <button
              type="button"
              className={`season-chip season-overlay-chip ${showUsdm ? 'active' : ''}`}
              aria-pressed={showUsdm}
              onClick={onToggleUsdm}
            >
              <span>{st('overlayUsdm')}</span>
              <small className="season-layer-src">USDM / NDMC</small>
            </button>
            <button
              type="button"
              className={`season-chip season-overlay-chip ${showCpc ? 'active' : ''}`}
              aria-pressed={showCpc}
              onClick={onToggleCpc}
            >
              <span>{st('overlayCpc')}</span>
              <small className="season-layer-src">NOAA CPC</small>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
