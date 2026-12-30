import { Icon } from '../../src/components/Icon';
import type { UserSettings } from '../../src/weather/units';
import { DATA_SOURCES } from '../data/sources';
import { LANGUAGES, st, type LanguageSetting } from '../i18n';
import { WEATHER_APP_URL } from '../types';
import { SeasonBrand } from './SeasonBrand';

interface SeasonSettingsDrawerProps {
  open: boolean;
  settings: UserSettings;
  onUpdate: (patch: Partial<UserSettings>) => void;
  onClose: () => void;
}

export function SeasonSettingsDrawer({ open, settings, onUpdate, onClose }: SeasonSettingsDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop">
      <aside className="drawer-sheet season-drawer" aria-label={st('settings')}>
        <div className="drawer-handle" />
        <div className="season-drawer-head">
          <SeasonBrand />
          <button type="button" className="icon-btn" onClick={onClose} aria-label={st('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="season-field">
          <label>{st('temperatureUnit')}</label>
          <div className="season-seg">
            <button
              type="button"
              className={settings.temp === 'F' ? 'active' : ''}
              onClick={() => onUpdate({ temp: 'F' })}
            >
              °F
            </button>
            <button
              type="button"
              className={settings.temp === 'C' ? 'active' : ''}
              onClick={() => onUpdate({ temp: 'C' })}
            >
              °C
            </button>
          </div>
        </div>

        <div className="season-field">
          <label>{st('theme')}</label>
          <div className="season-seg">
            {(['auto', 'light', 'dark'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={settings.theme === mode ? 'active' : ''}
                onClick={() => onUpdate({ theme: mode })}
              >
                {st(mode === 'auto' ? 'themeAuto' : mode === 'light' ? 'themeLight' : 'themeDark')}
              </button>
            ))}
          </div>
        </div>

        <div className="season-field">
          <label htmlFor="season-lang">{st('language')}</label>
          <select
            id="season-lang"
            className="season-select"
            value={settings.language}
            onChange={(e) => onUpdate({ language: e.target.value as LanguageSetting })}
          >
            <option value="auto">{st('languageAuto')}</option>
            {LANGUAGES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>

        <div className="season-field">
          <label>{st('about')}</label>
          <p className="season-note">{st('aboutText')}</p>
          <details className="season-sources-details">
            <summary>Data sources &amp; attribution ({DATA_SOURCES.length})</summary>
            <ul className="season-sources-list">
              {DATA_SOURCES.map((src) => (
                <li key={src.id}>
                  <a className="season-source-link" href={src.url} target="_blank" rel="noreferrer">
                    <strong>{src.name}</strong>
                  </a>{' '}
                  <span>— {src.agency}</span>
                  <small>{src.scope}</small>
                </li>
              ))}
            </ul>
          </details>
          <a className="season-link" href={WEATHER_APP_URL} target="_blank" rel="noreferrer">
            {st('days1to10')} →
          </a>
        </div>
      </aside>
    </div>
  );
}
