import { useState, type CSSProperties } from 'react';
import { Icon } from '../src/components/Icon';
import { SegGroup } from '../src/components/SettingsDrawer';
import { useTheme } from '../src/state/useTheme';
import { loadHome } from '../src/weather/home';
import { loadSettings, saveSettings, type ThemeSetting, type UserSettings } from '../src/weather/units';
import { HUB_APPS, type AppEntry } from './apps';

const GROUPS: Array<{ id: AppEntry['group']; title: string }> = [
  { id: 'time', title: 'Time Trilogy — Hours to Centuries' },
  { id: 'earth', title: 'Earth Systems — Sky, Ocean, Air & Ground' },
  { id: 'plan', title: 'Planning & Travel' },
];

export function HubApp() {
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

  return (
    <main className="hub-page">
      <div className="hub-inner">
        <header className="hub-header">
          <div className="hub-brand">
            <img src="/icon.svg" alt="" width={44} height={44} />
            <div>
              <h1>Probably — Earth &amp; Weather Suite</h1>
              <p>$0/month public scientific PWAs · WebGL2 maps · Shared Saved Places · 9 languages</p>
            </div>
          </div>

          <div className="hub-controls">
            <SegGroup<ThemeSetting>
              value={settings.theme}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              onSelect={updateTheme}
            />
          </div>
        </header>

        {GROUPS.map((group) => {
          const apps = HUB_APPS.filter((a) => a.group === group.id);
          return (
            <section key={group.id} aria-label={group.title}>
              <h2 className="hub-section-title">{group.title}</h2>
              <div className="hub-grid">
                {apps.map((app) => (
                  <a
                    key={app.id}
                    href={`${app.url}/${coordHash}`}
                    className="hub-card"
                    style={{ '--card-accent': app.accent } as CSSProperties}
                  >
                    <div className="hub-card-top">
                      <div className="hub-card-id">
                        <img className="hub-card-icon" src={app.icon} alt="" width={40} height={40} />
                        <span className="hub-card-badge">
                          <span className="hub-card-dot" />
                          {app.horizon}
                        </span>
                      </div>
                      <Icon name="chevron" size={16} />
                    </div>
                    <h2>{app.name}</h2>
                    <p>{app.tagline}</p>
                    <ul className="hub-highlights">
                      {app.highlights.map((h) => (
                        <li key={h}>{h}</li>
                      ))}
                    </ul>
                  </a>
                ))}
              </div>
            </section>
          );
        })}

        <footer className="hub-footer">
          © 2026 simply-random · Hosted free on Cloudflare Pages · Open public scientific data (NOAA, NASA, ECMWF, USGS, OSM)
        </footer>
      </div>
    </main>
  );
}
