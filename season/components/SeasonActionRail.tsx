import { Icon } from '../../src/components/Icon';
import { t } from '../../src/i18n';
import { st } from '../i18n';
import { SEASON_LAYER_META, type SeasonMapLayer } from './SeasonLayersDrawer';

interface SeasonActionRailProps {
  layer: SeasonMapLayer;
  layersOpen: boolean;
  historyActive: boolean;
  signalsOpen: boolean;
  settingsOpen: boolean;
  onOpenLayers: () => void;
  onToggleHistory: () => void;
  onOpenSignals: () => void;
  onOpenSettings: () => void;
  onZoom: (delta: 1 | -1) => void;
}

export function SeasonActionRail({
  layer,
  layersOpen,
  historyActive,
  signalsOpen,
  settingsOpen,
  onOpenLayers,
  onToggleHistory,
  onOpenSignals,
  onOpenSettings,
  onZoom,
}: SeasonActionRailProps) {
  const meta = SEASON_LAYER_META[layer];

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
        className={`rail-btn ${historyActive ? 'rail-on' : ''}`}
        onClick={onToggleHistory}
        title={st('pastYears')}
        aria-pressed={historyActive}
      >
        <Icon name="period" size={20} />
        <span className="rail-sub">{st('pastYears')}</span>
      </button>

      <button
        type="button"
        className={`rail-btn ${signalsOpen ? 'rail-on' : ''}`}
        onClick={onOpenSignals}
        title={st('signals')}
      >
        <Icon name="wave" size={20} />
        <span className="rail-sub">{st('signals')}</span>
      </button>

      <button
        type="button"
        className={`rail-btn ${settingsOpen ? 'rail-on' : ''}`}
        onClick={onOpenSettings}
        title={st('settings')}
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
