import { Icon } from '../../src/components/Icon';
import { t } from '../../src/i18n';
import type { SignalOverlay } from '../data/signals';
import { st } from '../i18n';
import type { SeasonVar } from '../types';

interface SeasonActionRailProps {
  variable: SeasonVar;
  overlay: SignalOverlay;
  historyActive: boolean;
  signalsOpen: boolean;
  settingsOpen: boolean;
  onSelectLayer: (v: SeasonVar) => void;
  onToggleHistory: () => void;
  onOpenSignals: () => void;
  onOpenSettings: () => void;
  onZoom: (delta: 1 | -1) => void;
}

export function SeasonActionRail({
  variable,
  overlay,
  historyActive,
  signalsOpen,
  settingsOpen,
  onSelectLayer,
  onToggleHistory,
  onOpenSignals,
  onOpenSettings,
  onZoom,
}: SeasonActionRailProps) {
  const tempActive = overlay === 'none' && variable === 'temp';
  const precipActive = overlay === 'none' && variable === 'precip';

  return (
    <aside className="action-rail" aria-label={t('mapControls')}>
      <button
        type="button"
        className={`rail-btn ${tempActive ? 'rail-primary' : ''}`}
        onClick={() => onSelectLayer('temp')}
        title={st('varTemp')}
        aria-pressed={tempActive}
      >
        <Icon name="temperature" size={20} />
        <span className="rail-sub">{t('short.temp2m')}</span>
      </button>

      <button
        type="button"
        className={`rail-btn ${precipActive ? 'rail-primary' : ''}`}
        onClick={() => onSelectLayer('precip')}
        title={st('varPrecip')}
        aria-pressed={precipActive}
      >
        <Icon name="precipitation" size={20} />
        <span className="rail-sub">{t('short.precip')}</span>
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
        className={`rail-btn ${overlay !== 'none' || signalsOpen ? 'rail-on' : ''}`}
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
