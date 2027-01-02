import type { ReactNode } from 'react';
import { LANGUAGES, isLanguageSetting, t } from '../i18n';
import type { Notify } from '../state/useNotify';
import {
  type PrecipUnit,
  type PressureUnit,
  type TempUnit,
  type ThemeSetting,
  type UserSettings,
  type WindUnit,
} from '../weather/units';
import { Brand } from './Brand';
import { Icon } from './Icon';
import { NotifyBlock } from './NotifySettings';

interface SettingsDrawerProps {
  open: boolean;
  settings: UserSettings;
  /** When alerts were last checked, or that they couldn't be. */
  alertsNote: string;
  /** Whether there are any storms now; empty while tracks are off. */
  stormsNote: string;
  notify: Notify;
  onChange: (patch: Partial<UserSettings>) => void;
  onClose: () => void;
  showShortcuts: boolean;
}

export function SegGroup<T extends string>({
  options,
  value,
  onSelect,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onSelect: (v: T) => void;
}) {
  return (
    <div className="seg-group">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={`seg-btn ${value === opt.value ? 'seg-active' : ''}`}
          onClick={() => onSelect(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function ToggleRow({
  label,
  sub,
  checked,
  onToggle,
}: {
  label: string;
  sub?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button type="button" className="toggle-row" role="switch" aria-checked={checked} onClick={onToggle}>
      <div>
        <strong>{label}</strong>
        {sub && <small>{sub}</small>}
      </div>
      <span className={`switch-pill ${checked ? 'switch-on' : ''}`}>
        <span className="switch-knob" />
      </span>
    </button>
  );
}

/** Settings under a heading that folds them away. */
export function Section({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <details className="setting-section" open={open}>
      <summary
        onClick={(e) => {
          e.preventDefault(); // `open` follows the saved setting
          onToggle();
        }}
      >
        {title}
        <Icon name="chevron" size={16} />
      </summary>
      <div className="setting-section-body">{children}</div>
    </details>
  );
}

export function SettingsDrawer({ open, settings, alertsNote, stormsNote, notify, onChange, onClose, showShortcuts }: SettingsDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop">
      <div className="drawer-sheet drawer-tall">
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
              onSelect={(theme) => onChange({ theme })}
            />
          </div>

          <NotifyBlock
            notify={notify}
            units={settings}
            open={settings.openNotify}
            onToggle={() => onChange({ openNotify: !settings.openNotify })}
          />

          <Section
            title={t('units')}
            open={settings.openUnits}
            onToggle={() => onChange({ openUnits: !settings.openUnits })}
          >
            <div className="setting-block">
              <label>{t('layer.temp2m')}</label>
              <SegGroup<TempUnit>
                value={settings.temp}
                options={[
                  { value: 'F', label: '°F' },
                  { value: 'C', label: '°C' },
                ]}
                onSelect={(temp) => onChange({ temp })}
              />
            </div>

            <div className="setting-block">
              <label>{t('layer.wind10m')}</label>
              <SegGroup<WindUnit>
                value={settings.wind}
                options={[
                  { value: 'mph', label: 'mph' },
                  { value: 'kmh', label: 'km/h' },
                  { value: 'ms', label: 'm/s' },
                  { value: 'kt', label: 'kt' },
                  { value: 'bft', label: 'Bft' },
                ]}
                onSelect={(wind) => onChange({ wind })}
              />
            </div>

            <div className="setting-block">
              <label>{t('layer.precip')}</label>
              <SegGroup<PrecipUnit>
                value={settings.precip}
                options={[
                  { value: 'in', label: 'in' },
                  { value: 'mm', label: 'mm' },
                ]}
                onSelect={(precip) => onChange({ precip })}
              />
            </div>

            <div className="setting-block">
              <label>{t('pressure')}</label>
              <SegGroup<PressureUnit>
                value={settings.pressure}
                options={[
                  { value: 'hPa', label: 'hPa' },
                  { value: 'inHg', label: 'inHg' },
                ]}
                onSelect={(pressure) => onChange({ pressure })}
              />
            </div>

            <div className="setting-block">
              <label>{t('clock')}</label>
              <SegGroup<'12' | '24'>
                value={settings.hour24 ? '24' : '12'}
                options={[
                  { value: '12', label: t('clock12') },
                  { value: '24', label: t('clock24') },
                ]}
                onSelect={(v) => onChange({ hour24: v === '24' })}
              />
            </div>
          </Section>

          <Section
            title={t('mapLayers')}
            open={settings.openLayers}
            onToggle={() => onChange({ openLayers: !settings.openLayers })}
          >
            <div className="setting-block">
              <div className="slider-head">
                <label>{t('opacity')}</label>
                <span>{Math.round(settings.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                className="time-slider"
                min={0.35}
                max={0.95}
                step={0.01}
                value={settings.opacity}
                onChange={(e) => onChange({ opacity: Number(e.target.value) })}
              />
            </div>

            <div className="toggle-list">
              <ToggleRow
                label={t('isobars')}
                sub={t('isobarsNote')}
                checked={settings.showIsobars}
                onToggle={() => onChange({ showIsobars: !settings.showIsobars })}
              />
              <ToggleRow
                label={t('fronts')}
                sub={t('frontsNote')}
                checked={settings.showFronts}
                onToggle={() => onChange({ showFronts: !settings.showFronts })}
              />
              <ToggleRow
                label={t('values')}
                sub={t('valuesNote')}
                checked={settings.showValues}
                onToggle={() => onChange({ showValues: !settings.showValues })}
              />
              <ToggleRow
                label={t('streamlines')}
                sub={t('streamlinesNote')}
                checked={settings.showParticles}
                onToggle={() => onChange({ showParticles: !settings.showParticles })}
              />
              <ToggleRow
                label={t('alerts')}
                sub={alertsNote || t('alertsNote')}
                checked={settings.showAlerts}
                onToggle={() => onChange({ showAlerts: !settings.showAlerts })}
              />
              <ToggleRow
                label={t('storms')}
                sub={[t('stormsNote'), stormsNote].filter(Boolean).join(' ')}
                checked={settings.showStorms}
                onToggle={() => onChange({ showStorms: !settings.showStorms })}
              />
              <ToggleRow
                label={t('cityLabels')}
                sub={t('cityLabelsNote')}
                checked={settings.showCityBadges}
                onToggle={() => onChange({ showCityBadges: !settings.showCityBadges })}
              />
              <ToggleRow
                label={t('crosshair')}
                sub={t('crosshairNote')}
                checked={settings.showCrosshair}
                onToggle={() => onChange({ showCrosshair: !settings.showCrosshair })}
              />
              <ToggleRow
                label={t('tilt')}
                sub={t('tiltNote')}
                checked={settings.pitch3d}
                onToggle={() => onChange({ pitch3d: !settings.pitch3d })}
              />
            </div>
          </Section>

          {showShortcuts && (
            <div className="setting-block">
              <label>{t('shortcuts')}</label>
              <dl className="shortcut-list">
                <dt><kbd>{t('spaceKey')}</kbd></dt>
                <dd>{t('play')} / {t('pause')}</dd>
                <dt><kbd>←</kbd> <kbd>→</kbd></dt>
                <dd>{t('forecastHour')}</dd>
                <dt><kbd>/</kbd></dt>
                <dd>{t('searchLabel')}</dd>
                <dt><kbd>Esc</kbd></dt>
                <dd>{t('close')}</dd>
              </dl>
            </div>
          )}

          <div className="setting-block">
            <label htmlFor="language-select">{t('language')}</label>
            <select
              id="language-select"
              className="language-select"
              value={settings.language}
              onChange={(e) => isLanguageSetting(e.target.value) && onChange({ language: e.target.value })}
            >
              <option value="auto">{t('languageAuto')}</option>
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id} lang={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <Brand note={`© 2027 The Weather, Probably. ${t('allRights')}`} />

          <div className="setting-block" style={{ marginTop: 12, fontSize: 11, opacity: 0.88, lineHeight: 1.45 }}>
            <label>{t('sources')}</label>
            <p style={{ margin: '4px 0 0' }}>{t('sourcesText')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
