import { t } from '../i18n';
import type { LiveKind } from '../weather/choices';
import type { UserSettings } from '../weather/units';
import { Icon } from './Icon';
import { variantTitle, type LayerVariant, type WeatherLayerMeta } from './LayerDrawer';

interface ActionRailProps {
  layer: string;
  layerMeta: WeatherLayerMeta;
  /** Heights or periods of the layer that the current model has. */
  variants: LayerVariant[];
  radarOn: boolean;
  liveKind: LiveKind;
  settings: UserSettings;
  modelLabel: string;
  /** The app chose the model. */
  autoModel: boolean;
  onOpenLayers: () => void;
  onSelectLayer: (id: string) => void;
  onToggleRadar: () => void;
  onChangeSettings: (patch: Partial<UserSettings>) => void;
  onOpenModels: () => void;
  onOpenSettings: () => void;
  onZoom: (delta: 1 | -1) => void;
}

export function ActionRail(props: ActionRailProps) {
  const { layer, layerMeta, variants, radarOn, settings } = props;
  return (
    <aside className="action-rail" aria-label={t('mapControls')}>
      <button type="button" className="rail-btn rail-primary" onClick={props.onOpenLayers} title={t('layers')}>
        <Icon name={radarOn ? (props.liveKind === 'satellite' ? 'satellite' : 'live-radar') : layerMeta.icon} size={20} />
        <span className="rail-sub">
          {radarOn ? t(props.liveKind === 'satellite' ? 'satellite' : 'railRadar') : t(`short.${layerMeta.id}`)}
        </span>
      </button>

      {!radarOn && variants.length > 1 && (
        <div className="alt-stack" aria-label={variantTitle(layerMeta)}>
          {variants.map((lvl) => (
            <button
              key={lvl.id}
              type="button"
              className={`alt-pill ${layer === lvl.id ? 'alt-active' : ''}`}
              onClick={() => props.onSelectLayer(lvl.id)}
            >
              {lvl.label}
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        className={`rail-btn ${radarOn ? 'rail-live' : ''}`}
        onClick={props.onToggleRadar}
        title={`${t('liveRadar')}, ${t('satellite')}. ${t('radarNote')}`}
      >
        <Icon name="live-radar" size={20} />
        <span className="rail-sub">{t('railLive')}</span>
      </button>

      <button
        type="button"
        className={`rail-btn ${settings.showParticles && !radarOn ? 'rail-on' : ''}`}
        onClick={() => props.onChangeSettings({ showParticles: !settings.showParticles })}
        title={t('streamlines')}
      >
        <Icon name="streamlines" size={20} />
        <span className="rail-sub">{t('railWind')}</span>
      </button>

      <button type="button" className="rail-btn" onClick={props.onOpenModels} title={t('forecastModel')}>
        <span className="rail-code">{props.modelLabel}</span>
        <span className="rail-sub">{t(props.autoModel ? 'auto' : 'railModel')}</span>
      </button>

      <button type="button" className="rail-btn" onClick={props.onOpenSettings} title={t('settings')}>
        <Icon name="settings" size={20} />
        <span className="rail-sub">{t('railSettings')}</span>
      </button>
      <div className="zoom-stack">
        <button type="button" onClick={() => props.onZoom(1)} title={t('zoomIn')} aria-label={t('zoomIn')}>
          <Icon name="plus" size={18} />
        </button>
        <button type="button" onClick={() => props.onZoom(-1)} title={t('zoomOut')} aria-label={t('zoomOut')}>
          <Icon name="minus" size={18} />
        </button>
      </div>
    </aside>
  );
}
