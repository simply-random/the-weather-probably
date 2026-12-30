import { Icon } from '../../src/components/Icon';
import { t } from '../../src/i18n';
import { ct } from '../i18n';
import type { ClimateMapLayer } from '../types';
import { CLIMATE_LAYER_META } from './ClimateLayersDrawer';

interface ClimateActionRailProps {
  layer: ClimateMapLayer;
  layersOpen: boolean;
  overviewOpen: boolean;
  settingsOpen: boolean;
  onOpenLayers: () => void;
  onOpenOverview: () => void;
  onOpenSettings: () => void;
  onZoom: (delta: 1 | -1) => void;
}

export function ClimateActionRail({
  layer,
  layersOpen,
  overviewOpen,
  settingsOpen,
  onOpenLayers,
  onOpenOverview,
  onOpenSettings,
  onZoom,
}: ClimateActionRailProps) {
  const meta = CLIMATE_LAYER_META[layer];

  return (
    <aside className="action-rail" aria-label={t('mapControls')}>
      <button
        type="button"
        className={`rail-btn rail-primary ${layersOpen ? 'rail-on' : ''}`}
        onClick={onOpenLayers}
        title={t('layers')}
        aria-expanded={layersOpen}
      >
        <Icon name={meta.icon} size={20} />
        <span className="rail-sub">{meta.shortLabel()}</span>
      </button>

      <button
        type="button"
        className={`rail-btn ${overviewOpen ? 'rail-on' : ''}`}
        onClick={onOpenOverview}
        title={ct('overview')}
        aria-expanded={overviewOpen}
      >
        <Icon name="wave" size={20} />
        <span className="rail-sub">{ct('overview')}</span>
      </button>

      <button
        type="button"
        className={`rail-btn ${settingsOpen ? 'rail-on' : ''}`}
        onClick={onOpenSettings}
        title={ct('settings')}
        aria-expanded={settingsOpen}
      >
        <Icon name="settings" size={20} />
        <span className="rail-sub">{t('railSettings')}</span>
      </button>

      <div className="zoom-stack">
        <button type="button" onClick={() => onZoom(1)} title={t('zoomIn')} aria-label={t('zoomIn')}>
          <Icon name="plus" size={18} />
        </button>
        <button type="button" onClick={() => onZoom(-1)} title={t('zoomOut')} aria-label={t('zoomOut')}>
          <Icon name="minus" size={18} />
        </button>
      </div>
    </aside>
  );
}
