import { Icon, type IconName } from '../../src/components/Icon';
import { t } from '../../src/i18n';
import { ct } from '../i18n';
import type { ClimateMapLayer } from '../types';

export interface ClimateLayerMeta {
  id: ClimateMapLayer;
  icon: IconName;
  label: () => string;
  shortLabel: () => string;
}

export const CLIMATE_LAYER_LIST: readonly ClimateLayerMeta[] = [
  { id: 'temp_anom', icon: 'unusual', label: () => ct('layerTemp'), shortLabel: () => ct('layerTempShort') },
  { id: 'summer_anom', icon: 'sun', label: () => ct('layerSummer'), shortLabel: () => ct('layerSummerShort') },
  { id: 'winter_anom', icon: 'snowflake', label: () => ct('layerWinter'), shortLabel: () => ct('layerWinterShort') },
  { id: 'precip_pct', icon: 'rain-total', label: () => ct('layerPrecip'), shortLabel: () => ct('layerPrecipShort') },
  { id: 'hot_days', icon: 'unusual', label: () => ct('layerHotDays'), shortLabel: () => ct('layerHotDaysShort') },
  { id: 'frost_days', icon: 'snowflake', label: () => ct('layerFrostDays'), shortLabel: () => ct('layerFrostDaysShort') },
  { id: 'dry_days', icon: 'particles', label: () => ct('layerDryDays'), shortLabel: () => ct('layerDryDaysShort') },
];

export const CLIMATE_LAYER_META = Object.fromEntries(
  CLIMATE_LAYER_LIST.map((m) => [m.id, m]),
) as Record<ClimateMapLayer, ClimateLayerMeta>;

interface ClimateLayersDrawerProps {
  open: boolean;
  layer: ClimateMapLayer;
  onSelect: (layer: ClimateMapLayer) => void;
  onClose: () => void;
}

export function ClimateLayersDrawer({ open, layer, onSelect, onClose }: ClimateLayersDrawerProps) {
  if (!open) return null;
  return (
    <section className="season-drawer" role="dialog" aria-label={t('layers')}>
      <div className="season-drawer-head">
        <strong>{t('layers')}</strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={ct('close')}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="season-layer-grid">
        {CLIMATE_LAYER_LIST.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`season-layer-btn ${layer === item.id ? 'active' : ''}`}
            onClick={() => {
              onSelect(item.id);
              onClose();
            }}
          >
            <Icon name={item.icon} size={18} />
            <span>{item.label()}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
