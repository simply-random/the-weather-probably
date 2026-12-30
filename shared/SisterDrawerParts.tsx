import { Fragment, useRef } from 'react';
import { HUB_APPS, HUB_APP_URL } from '../hub/apps';
import { Icon } from '../src/components/Icon';
import { SegGroup } from '../src/components/SettingsDrawer';
import { isLanguageSetting, LANGUAGES, t } from '../src/i18n';
import {
  exportFavorites,
  FAVORITES_FILE,
  MAX_FAVORITES_FILE,
  parseFavorites,
  type SavedLocation,
} from '../src/weather/favorites';
import type { TempUnit, ThemeSetting, UserSettings } from '../src/weather/units';

export interface SourceCredit {
  id: string;
  name: string;
  agency: string;
  scope: string;
  url: string;
}

export function SisterSettingsDrawer({
  open,
  appId,
  appName,
  subtitle,
  settings,
  showShortcuts,
  shortcuts,
  sources,
  onUpdate,
  onClose,
}: {
  open: boolean;
  appId: string;
  appName: string;
  subtitle: string;
  settings: UserSettings;
  showShortcuts: boolean;
  shortcuts: Array<{ keys: string[]; label: string }>;
  sources: readonly SourceCredit[];
  onUpdate: (patch: Partial<UserSettings>) => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop">
      <aside className="drawer-sheet drawer-tall" aria-label={t('settings')}>
        <div className="drawer-handle" />
        <div className="drawer-header">
          <strong>{t('settings')}</strong>
          <button type="button" className="close-btn" onClick={onClose} aria-label={t('close')}>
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
            <label>{t('group.temp')}</label>
            <SegGroup<TempUnit>
              value={settings.temp}
              options={[
                { value: 'F', label: '°F' },
                { value: 'C', label: '°C' },
              ]}
              onSelect={(temp) => onUpdate({ temp })}
            />
          </div>

          {showShortcuts && shortcuts.length > 0 && (
            <div className="setting-block">
              <label>{t('shortcuts')}</label>
              <dl className="shortcut-list">
                {shortcuts.map((sc, i) => (
                  <Fragment key={i}>
                    <dt>
                      {sc.keys.map((k) => (
                        <kbd key={k}>{k}</kbd>
                      ))}
                    </dt>
                    <dd>{sc.label}</dd>
                  </Fragment>
                ))}
              </dl>
            </div>
          )}

          <div className="setting-block">
            <label htmlFor={`${appId}-lang`}>{t('language')}</label>
            <select
              id={`${appId}-lang`}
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
            <label>Probably Suite</label>
            <div className="sister-links">
              <a className="sister-link" href={HUB_APP_URL} target="_blank" rel="noreferrer">
                <span>All Apps (Probably Hub)</span>
                <Icon name="chevron" size={16} />
              </a>
              {HUB_APPS.filter((a) => a.id !== appId).map((a) => (
                <a key={a.id} className="sister-link" href={a.url} target="_blank" rel="noreferrer">
                  <span>{a.name}</span>
                  <Icon name="chevron" size={16} />
                </a>
              ))}
            </div>
          </div>

          <div className="brand">
            <img src="/icon.svg" alt="" width={32} height={32} />
            <div>
              <strong>{appName}</strong>
              <small>{subtitle} · © 2026 simply-random</small>
            </div>
          </div>

          <div className="setting-block" style={{ marginTop: 12, fontSize: 11, opacity: 0.88, lineHeight: 1.45 }}>
            <label>{t('sources')}</label>
            <p style={{ margin: '4px 0 0' }}>
              {sources.map((src, i) => (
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

export function SisterSavedDrawer({
  open,
  favorites,
  badgeById,
  onSelect,
  onRemove,
  onImport,
  onClose,
}: {
  open: boolean;
  favorites: SavedLocation[];
  badgeById?: Record<string, string>;
  onSelect: (loc: SavedLocation) => void;
  onRemove: (loc: SavedLocation) => void;
  onImport: (incoming: SavedLocation[]) => void;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  if (!open) return null;

  const handleExport = () => {
    const blob = new Blob([exportFavorites(favorites)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = FAVORITES_FILE;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file || file.size > MAX_FAVORITES_FILE) return;
    const parsed = parseFavorites(await file.text());
    if (parsed?.length) onImport(parsed);
  };

  return (
    <div className="drawer-backdrop drawer-left">
      <aside className="drawer-sheet season-drawer" aria-label={t('savedLocations')}>
        <div className="drawer-handle" />
        <div className="season-drawer-head">
          <h3>{t('savedLocations')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="season-dock-actions">
          <button type="button" className="season-pill-btn" onClick={() => fileRef.current?.click()}>
            Import
          </button>
          {favorites.length > 0 && (
            <button type="button" className="season-pill-btn" onClick={handleExport}>
              Export
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.currentTarget.value = '';
            }}
          />
        </div>

        {favorites.length === 0 ? (
          <p className="season-note">Tap the star on any place to save it across all Probably apps.</p>
        ) : (
          <div className="season-saved-list">
            {favorites.map((loc) => (
              <div key={loc.id} className="season-saved-row">
                <button
                  type="button"
                  className="season-saved-pick"
                  onClick={() => {
                    onSelect(loc);
                    onClose();
                  }}
                >
                  <span className="season-saved-name">{loc.name}</span>
                  {badgeById?.[loc.id] && <span className="season-saved-chip">{badgeById[loc.id]}</span>}
                </button>
                <button type="button" className="icon-btn" onClick={() => onRemove(loc)} aria-label={t('close')}>
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}

export function SisterScale({
  title,
  description,
  cells,
}: {
  title: string;
  description: string;
  cells: ReadonlyArray<{ label: string; colour: string; ink: string }>;
}) {
  return (
    <div className="scale-column season-scale-column" title={description} aria-label={description}>
      <div className="scale">
        <span className="scale-title">{title}</span>
        <div className="scale-cells">
          {cells.map((c, i) => (
            <span key={i} style={{ background: c.colour, color: c.ink }}>
              {c.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
