import { useState } from 'react';
import { locale, t } from '../i18n';
import type { Notify } from '../state/useNotify';
import { MAX_PLACES, MAX_RULES, RULE_BOUNDS, RULE_KINDS, type CustomRule, type RuleKind, SUMMARY_HOURS } from '../weather/push';
import { convertTemp, convertWind, windUnitLabel, type UserSettings } from '../weather/units';
import { Icon } from './Icon';
import { Section, SegGroup, ToggleRow } from './SettingsDrawer';

type Units = Pick<UserSettings, 'hour24' | 'temp' | 'wind' | 'precip'>;

function displayUnit(kind: RuleKind, units: Units): string {
  if (kind === 'tempBelow' || kind === 'tempAbove') return `°${units.temp}`;
  if (kind === 'windAbove') return windUnitLabel(units.wind === 'bft' ? 'kmh' : units.wind);
  if (kind === 'snowAbove') return units.precip === 'in' ? 'in' : 'cm';
  return units.precip === 'in' ? 'in/h' : 'mm/h';
}

function defaultDisplayValue(kind: RuleKind, units: Units): string {
  if (kind === 'tempBelow') return units.temp === 'F' ? '32' : '0';
  if (kind === 'tempAbove') return units.temp === 'F' ? '90' : '32';
  if (kind === 'windAbove') {
    const w = units.wind === 'bft' ? 'kmh' : units.wind;
    return String(Math.round(convertWind(12, w)));
  }
  if (kind === 'snowAbove') return units.precip === 'in' ? '6' : '15';
  return units.precip === 'in' ? '0.2' : '5';
}

function toCanonical(kind: RuleKind, shown: number, units: Units): number {
  if (kind === 'tempBelow' || kind === 'tempAbove') {
    return units.temp === 'F' ? ((shown - 32) * 5) / 9 : shown;
  }
  if (kind === 'windAbove') {
    const w = units.wind === 'bft' ? 'kmh' : units.wind;
    if (w === 'kmh') return shown / 3.6;
    if (w === 'mph') return shown / 2.236936;
    if (w === 'kt') return shown / 1.943844;
    return shown;
  }
  if (kind === 'snowAbove') return units.precip === 'in' ? shown * 2.54 : shown;
  return units.precip === 'in' ? shown * 25.4 : shown;
}

function formatRule(rule: CustomRule, units: Units): string {
  if (rule.kind === 'tempBelow' || rule.kind === 'tempAbove') {
    return `${Math.round(convertTemp(rule.value, units.temp))}°${units.temp}`;
  }
  if (rule.kind === 'windAbove') {
    const w = units.wind === 'bft' ? 'kmh' : units.wind;
    const v = convertWind(rule.value, w);
    return `${w === 'ms' ? v.toFixed(1) : Math.round(v)} ${windUnitLabel(w)}`;
  }
  if (rule.kind === 'snowAbove') {
    return units.precip === 'in' ? `${(rule.value / 2.54).toFixed(1)} in` : `${Math.round(rule.value)} cm`;
  }
  return units.precip === 'in' ? `${(rule.value / 25.4).toFixed(2)} in/h` : `${rule.value.toFixed(1)} mm/h`;
}

/** Which notifications this device gets, and about which places. */
export function NotifyBlock({ notify, units, open, onToggle }: { notify: Notify; units: Units; open: boolean; onToggle: () => void }) {
  const { support, settings, busy, problem, places } = notify;
  const [kind, setKind] = useState<RuleKind>('tempBelow');
  const [draft, setDraft] = useState(() => defaultDisplayValue('tempBelow', units));

  const onPickKind = (next: RuleKind) => {
    setKind(next);
    setDraft(defaultDisplayValue(next, units));
  };

  const onAdd = () => {
    const num = Number(draft);
    if (!Number.isFinite(num)) return;
    const [min, max] = RULE_BOUNDS[kind];
    const value = Math.max(min, Math.min(max, Number(toCanonical(kind, num, units).toFixed(2))));
    notify.addRule({ kind, value });
  };

  return (
    <Section title={t('notify')} open={open} onToggle={onToggle}>
      {support !== 'yes' ? (
        <p className="setting-note">{t(support === 'install' ? 'notifyInstall' : 'notifyUnsupported')}</p>
      ) : (
        <div className="toggle-list">
          <ToggleRow
            label={t('notifyAllow')}
            sub={busy ? t('loading') : t('notifyNote')}
            checked={settings.on}
            onToggle={notify.toggle}
          />
          {problem && (
            <p className="setting-note setting-problem" role="alert">
              {problem}
            </p>
          )}
          {settings.on && (
            <>
              <ToggleRow
                label={t('notifyAlerts')}
                sub={t('notifyAlertsNote')}
                checked={settings.alerts}
                onToggle={() => notify.change({ alerts: !settings.alerts })}
              />
              <ToggleRow
                label={t('notifyRain')}
                sub={t('notifyRainNote')}
                checked={settings.rain}
                onToggle={() => notify.change({ rain: !settings.rain })}
              />
              <ToggleRow
                label={t('notifySummary')}
                sub={places[0] ? t('notifySummaryNote', { place: places.find((p) => p.on)?.name ?? places[0].name }) : undefined}
                checked={settings.summary}
                onToggle={() => notify.change({ summary: !settings.summary })}
              />
              {settings.summary && (
                <SegGroup
                  value={String(settings.summaryHour)}
                  options={SUMMARY_HOURS.map((h) => ({
                    value: String(h),
                    label: new Date(2026, 0, 1, h).toLocaleTimeString(locale(), {
                      hour: 'numeric', ...(units.hour24 && { minute: '2-digit' }), hour12: !units.hour24,
                    }),
                  }))}
                  onSelect={(h) => notify.change({ summaryHour: Number(h) })}
                />
              )}
              <div className="notify-rules">
                <p className="setting-note">{t('notifyRules')}</p>
                {settings.rules.map((r) => (
                  <div key={r.id} className="notify-rule-row">
                    <span>
                      {t(`rule.${r.kind}`)} <strong>{formatRule(r, units)}</strong>
                    </span>
                    <button
                      type="button"
                      className="close-btn"
                      onClick={() => notify.removeRule(r.id)}
                      aria-label={t('removeRule')}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  </div>
                ))}
                {settings.rules.length < MAX_RULES && (
                  <div className="notify-rule-add">
                    <select
                      aria-label={t('notifyRules')}
                      value={kind}
                      onChange={(e) => onPickKind(e.target.value as RuleKind)}
                    >
                      {RULE_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {t(`rule.${k}`)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step={kind === 'precipAbove' ? '0.1' : '1'}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      aria-label={displayUnit(kind, units)}
                    />
                    <span className="notify-rule-unit">{displayUnit(kind, units)}</span>
                    <button type="button" className="expand-btn" onClick={onAdd}>
                      {t('addRule')}
                    </button>
                  </div>
                )}
              </div>
              <p className="setting-note">
                {places.length > MAX_PLACES ? t('notifyMax', { n: MAX_PLACES }) : t('notifyPlaces')}
              </p>
              {places.map((p) => (
                <ToggleRow
                  key={p.id}
                  label={p.name}
                  sub={p.located ? t('notifyHere') : undefined}
                  checked={p.on}
                  onToggle={() => notify.togglePlace(p.id)}
                />
              ))}
              <p className="setting-note">{t('notifyPrivacy')}</p>
            </>
          )}
        </div>
      )}
    </Section>
  );
}
