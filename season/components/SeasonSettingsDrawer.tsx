import { Icon } from '../../src/components/Icon';
import { SegGroup } from '../../src/components/SettingsDrawer';
import { isLanguageSetting, t } from '../../src/i18n';
import type { TempUnit, ThemeSetting, UserSettings } from '../../src/weather/units';
import { DATA_SOURCES } from '../data/sources';
import { LANGUAGES, st } from '../i18n';
import { SeasonBrand } from './SeasonBrand';

interface SeasonSettingsDrawerProps {
  open: boolean;
  settings: UserSettings;
  showShortcuts: boolean;
  onUpdate: (patch: Partial<UserSettings>) => void;
  onClose: () => void;
}

export function SeasonSettingsDrawer({
  open,
  settings,
  showShortcuts,
  onUpdate,
  onClose,
}: SeasonSettingsDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop">
      <aside className="drawer-sheet drawer-tall" aria-label={st('settings')}>
        <div className="drawer-handle" />
        <div className="drawer-header">
          <strong>{st('settings')}</strong>
          <button type="button" className="close-btn" onClick={onClose} aria-label={st('close')}>
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="settings-scroll">
          <div className="setting-block">
            <label>{t('theme')}</label>
            <SegGroup<ThemeSetting>
              value={settings.theme}
              options={[
                { value: 'auto', label: t('languageAuto') },
                { value: 'light', label: t('theme.light') },
                { value: 'dark', label: t('theme.dark') },
              ]}
              onSelect={(theme) => onUpdate({ theme })}
            />
          </div>

          <div className="setting-block">
            <label>{st('temperatureUnit')}</label>
            <SegGroup<TempUnit>
              value={settings.temp}
              options={[
                { value: 'F', label: '°F' },
                { value: 'C', label: '°C' },
              ]}
              onSelect={(temp) => onUpdate({ temp })}
            />
          </div>

          {showShortcuts && (
            <div className="setting-block">
              <label>{t('shortcuts')}</label>
              <dl className="shortcut-list">
                <dt>
                  <kbd>←</kbd> <kbd>→</kbd>
                </dt>
                <dd>{t('period')}</dd>
                <dt>
                  <kbd>T</kbd>
                </dt>
                <dd>{st('varTemp')}</dd>
                <dt>
                  <kbd>P</kbd>
                </dt>
                <dd>{st('varPrecip')}</dd>
                <dt>
                  <kbd>Esc</kbd>
                </dt>
                <dd>{st('close')}</dd>
              </dl>
            </div>
          )}

          <div className="setting-block">
            <label htmlFor="season-lang">{st('language')}</label>
            <select
              id="season-lang"
              className="language-select"
              value={settings.language}
              onChange={(e) => isLanguageSetting(e.target.value) && onUpdate({ language: e.target.value })}
            >
              <option value="auto">{t('languageAuto')}</option>
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id} lang={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <SeasonBrand note={`© 2026 simply-random. ${t('allRights')}`} />

          <div className="setting-block">
            <label>{st('about')}</label>
            <p className="setting-note">{st('aboutText')}</p>
          </div>

          <details className="setting-section">
            <summary>
              {t('sources')} ({DATA_SOURCES.length})
              <Icon name="chevron" size={16} />
            </summary>
            <div className="setting-section-body">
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
            </div>
          </details>
        </div>
      </aside>
    </div>
  );
}
