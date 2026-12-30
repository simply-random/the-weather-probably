import { useState, type CSSProperties } from 'react';
import {
  ht,
  isLanguageSetting,
  LANGUAGES,
  setHubLanguage,
  useHubLanguage,
  type HubMessageKey,
  type LanguageSetting,
} from '../shared/i18n';
import { Icon } from '../src/components/Icon';
import { SegGroup } from '../src/components/SettingsDrawer';
import { useTheme } from '../src/state/useTheme';
import { loadHome } from '../src/weather/home';
import { loadSettings, saveSettings, type ThemeSetting, type UserSettings } from '../src/weather/units';
import { HUB_APPS, type AppEntry } from './apps';

const GROUPS: readonly AppEntry['group'][] = ['time', 'earth', 'plan'];
const HIGHLIGHT_KEYS = ['h1', 'h2', 'h3'] as const;

export function HubApp() {
  useHubLanguage();
  const [settings, setSettings] = useState<UserSettings>(() => loadSettings());
  useTheme(settings.theme);
  const home = loadHome();
  const coordHash = home ? `#${home.lat.toFixed(2)},${home.lon.toFixed(2)}` : '';

  const updateTheme = (theme: ThemeSetting) => {
    setSettings((prev) => {
      const next = { ...prev, theme };
      saveSettings(next);
      return next;
    });
  };

  const updateLanguage = (language: LanguageSetting) => {
    setSettings((prev) => {
      const next = { ...prev, language };
      saveSettings(next);
      return next;
    });
    void setHubLanguage(language);
  };

  return (
    <main className="hub-page">
      <div className="hub-inner">
        <header className="hub-header">
          <div className="hub-brand">
            <img src="/icon.svg" alt="" width={44} height={44} />
            <div>
              <h1>{ht('hub.title')}</h1>
              <p>{ht('hub.subtitle')}</p>
            </div>
          </div>

          <div className="hub-controls">
            <select
              className="hub-language-select"
              aria-label={ht('hub.language')}
              value={settings.language}
              onChange={(e) => isLanguageSetting(e.target.value) && updateLanguage(e.target.value)}
            >
              <option value="auto">{ht('hub.languageAuto')}</option>
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id} lang={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <SegGroup<ThemeSetting>
              value={settings.theme}
              options={[
                { value: 'auto', label: ht('hub.themeAuto') },
                { value: 'light', label: ht('hub.themeLight') },
                { value: 'dark', label: ht('hub.themeDark') },
              ]}
              onSelect={updateTheme}
            />
          </div>
        </header>

        {GROUPS.map((groupId) => {
          const apps = HUB_APPS.filter((a) => a.group === groupId);
          const groupTitle = ht(`hub.group.${groupId}` as HubMessageKey);
          return (
            <section key={groupId} aria-label={groupTitle}>
              <h2 className="hub-section-title">{groupTitle}</h2>
              <div className="hub-grid">
                {apps.map((app) => (
                  <a
                    key={app.id}
                    href={`/${app.id}/${coordHash}`}
                    className="hub-card"
                    style={{ '--card-accent': app.accent } as CSSProperties}
                  >
                    <div className="hub-card-top">
                      <div className="hub-card-id">
                        <img className="hub-card-icon" src={app.icon} alt="" width={40} height={40} />
                        <span className="hub-card-badge">
                          <span className="hub-card-dot" />
                          {ht(`app.${app.id}.horizon` as HubMessageKey)}
                        </span>
                      </div>
                      <Icon name="chevron" size={16} />
                    </div>
                    <h2>{ht(`app.${app.id}.name` as HubMessageKey)}</h2>
                    <p>{ht(`app.${app.id}.tagline` as HubMessageKey)}</p>
                    <ul className="hub-highlights">
                      {HIGHLIGHT_KEYS.map((h) => (
                        <li key={h}>{ht(`app.${app.id}.${h}` as HubMessageKey)}</li>
                      ))}
                    </ul>
                  </a>
                ))}
              </div>
            </section>
          );
        })}

        <footer className="hub-footer">
          © 2026 simply-random. {ht('hub.allRights')}
        </footer>
      </div>
    </main>
  );
}
