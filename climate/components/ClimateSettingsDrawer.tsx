import { Fragment } from 'react';
import { Icon } from '../../src/components/Icon';
import { SegGroup } from '../../src/components/SettingsDrawer';
import { isLanguageSetting, t } from '../../src/i18n';
import type { TempUnit, ThemeSetting, UserSettings } from '../../src/weather/units';
import { CLIMATE_SOURCES } from '../data/sources';
import { ct, LANGUAGES } from '../i18n';
import { HUB_APP_URL } from '../../hub/apps';
import { SEASON_APP_URL, WEATHER_APP_URL } from '../types';
import { ClimateBrand } from './ClimateBrand';

interface ClimateSettingsDrawerProps {
  open: boolean;
  settings: UserSettings;
  showShortcuts: boolean;
  onUpdate: (patch: Partial<UserSettings>) => void;
  onClose: () => void;
}

export function ClimateSettingsDrawer({
  open,
  settings,
  showShortcuts,
  onUpdate,
  onClose,
}: ClimateSettingsDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop">
      <aside className="drawer-sheet drawer-tall" aria-label={ct('settings')}>
        <div className="drawer-handle" />
        <div className="drawer-header">
          <strong>{ct('settings')}</strong>
          <button type="button" className="close-btn" onClick={onClose} aria-label={ct('close')}>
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
            <label>{ct('units')}</label>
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
                <dd>{ct('decadeLabel', { decade: 2050 })}</dd>
                <dt>
                  <kbd>S</kbd>
                </dt>
                <dd>{ct('scenario')}</dd>
                <dt>
                  <kbd>Esc</kbd>
                </dt>
                <dd>{ct('close')}</dd>
              </dl>
            </div>
          )}

          <div className="setting-block">
            <label htmlFor="climate-lang">{ct('language')}</label>
            <select
              id="climate-lang"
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

          <div className="setting-block">
            <label>{ct('sisterApps')}</label>
            <div className="climate-sister-links">
              <a className="climate-sister-link" href={HUB_APP_URL} target="_blank" rel="noreferrer">
                <span>All Apps (Probably Hub)</span>
                <Icon name="chevron" size={16} />
              </a>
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

          <ClimateBrand note={`© 2026 simply-random. ${t('allRights')}`} />

          <div className="setting-block" style={{ marginTop: 12, fontSize: 11, opacity: 0.88, lineHeight: 1.45 }}>
            <label>{t('sources')}</label>
            <p style={{ margin: '4px 0 0' }}>
              {CLIMATE_SOURCES.map((src, i) => (
                <Fragment key={src.id}>
                  {i > 0 && ' '}
                  <a className="season-source-link" href={src.url} target="_blank" rel="noreferrer">
                    {src.name}
                  </a>
                  {` (${src.agency}): ${src.scope}.`}
                </Fragment>
              ))}
            </p>
          </div>
        </div>
      </aside>
    </div>
  );
}
