import { Icon } from '../../src/components/Icon';
import { t } from '../../src/i18n';
import type { UserSettings } from '../../src/weather/units';
import { ct, LANGUAGES, type LanguageSetting } from '../i18n';
import { SEASON_APP_URL, WEATHER_APP_URL } from '../types';

interface ClimateSettingsDrawerProps {
  open: boolean;
  settings: UserSettings;
  onChange: (next: UserSettings) => void;
  onClose: () => void;
}

export function ClimateSettingsDrawer({ open, settings, onChange, onClose }: ClimateSettingsDrawerProps) {
  if (!open) return null;

  return (
    <section className="season-drawer" role="dialog" aria-label={ct('settings')}>
      <div className="season-drawer-head">
        <strong>{ct('settings')}</strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={ct('close')}>
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className="season-drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <div className="climate-chart-title">{ct('units')}</div>
          <div className="season-seg">
            <button
              type="button"
              className={settings.temp === 'C' ? 'active' : ''}
              onClick={() => onChange({ ...settings, temp: 'C' })}
            >
              °C
            </button>
            <button
              type="button"
              className={settings.temp === 'F' ? 'active' : ''}
              onClick={() => onChange({ ...settings, temp: 'F' })}
            >
              °F
            </button>
          </div>
        </div>

        <div>
          <div className="climate-chart-title">{ct('theme')}</div>
          <div className="season-seg">
            {(['auto', 'light', 'dark'] as const).map((th) => (
              <button
                key={th}
                type="button"
                className={settings.theme === th ? 'active' : ''}
                onClick={() => onChange({ ...settings, theme: th })}
              >
                {th === 'auto' ? t('auto') : th === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="climate-chart-title">{ct('language')}</div>
          <select
            className="season-select"
            value={settings.language}
            onChange={(e) => onChange({ ...settings, language: e.target.value as LanguageSetting })}
          >
            <option value="auto">{t('auto')}</option>
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="climate-chart-title">{ct('sisterApps')}</div>
          <div className="climate-sister-links" style={{ marginTop: 4 }}>
            <a className="climate-sister-link" href={WEATHER_APP_URL} target="_blank" rel="noreferrer">
              <span>{ct('openWeather')}</span>
              <Icon name="chevron" size={16} />
            </a>
            <a className="climate-sister-link" href={SEASON_APP_URL} target="_blank" rel="noreferrer">
              <span>{ct('openSeason')}</span>
              <Icon name="chevron" size={16} />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
