import { Icon, type IconName } from '../../src/components/Icon';
import { t } from '../../src/i18n';
import { ct } from '../i18n';
import type { ClimateMapLayer } from '../types';

export interface ClimateLayerMeta {
  id: ClimateMapLayer;
  icon: IconName;
  label: () => string;
  shortLabel: () => string;
  source: string;
}

export const CLIMATE_LAYER_LIST: readonly ClimateLayerMeta[] = [
  { id: 'temp_anom', icon: 'unusual', label: () => ct('layerTemp'), shortLabel: () => ct('layerTempShort'), source: 'NEX-GDDP-CMIP6' },
  { id: 'summer_anom', icon: 'sun', label: () => ct('layerSummer'), shortLabel: () => ct('layerSummerShort'), source: 'NEX-GDDP-CMIP6' },
  { id: 'winter_anom', icon: 'snowflake', label: () => ct('layerWinter'), shortLabel: () => ct('layerWinterShort'), source: 'NEX-GDDP-CMIP6' },
  { id: 'precip_pct', icon: 'rain-total', label: () => ct('layerPrecip'), shortLabel: () => ct('layerPrecipShort'), source: 'NEX-GDDP-CMIP6' },
  { id: 'hot_days', icon: 'unusual', label: () => ct('layerHotDays'), shortLabel: () => ct('layerHotDaysShort'), source: 'CMIP6 Tmax ≥35°C' },
  { id: 'frost_days', icon: 'snowflake', label: () => ct('layerFrostDays'), shortLabel: () => ct('layerFrostDaysShort'), source: 'CMIP6 Tmin ≤0°C' },
  { id: 'dry_days', icon: 'particles', label: () => ct('layerDryDays'), shortLabel: () => ct('layerDryDaysShort'), source: 'CMIP6 Dry Days' },
];

export const CLIMATE_LAYER_META = Object.fromEntries(
  CLIMATE_LAYER_LIST.map((m) => [m.id, m]),
) as Record<ClimateMapLayer, ClimateLayerMeta>;

interface ClimateLayersDrawerProps {
  open: boolean;
  layer: ClimateMapLayer;
  showAnalogLink: boolean;
  onSelect: (layer: ClimateMapLayer) => void;
  onToggleAnalogLink: () => void;
  onClose: () => void;
}

export function ClimateLayersDrawer({
  open,
  layer,
  showAnalogLink,
  onSelect,
  onToggleAnalogLink,
  onClose,
}: ClimateLayersDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop">
      <aside className="drawer-sheet season-drawer" aria-label={t('layers')}>
        <div className="drawer-handle" />
        <div className="season-drawer-head">
          <h3>{t('layers')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={ct('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="season-field">
          <div className="season-layer-grid">
            {CLIMATE_LAYER_LIST.map((item) => {
              const active = layer === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`season-layer-tile ${active ? 'active' : ''}`}
                  aria-pressed={active}
                  onClick={() => onSelect(item.id)}
                >
                  <Icon name={item.icon} size={18} />
                  <span className="season-layer-text">
                    <span>{item.label()}</span>
                    <small className="season-layer-src">{item.source}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="season-field">
          <label>{ct('analogHeader')}</label>
          <div className="season-overlay-grid">
            <button
              type="button"
              className={`season-chip season-overlay-chip ${showAnalogLink ? 'active' : ''}`}
              aria-pressed={showAnalogLink}
              onClick={onToggleAnalogLink}
            >
              <span>{showAnalogLink ? ct('analogHideOnMap') : ct('analogShowOnMap')}</span>
              <small className="season-layer-src">GeoNames / CMIP6</small>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
