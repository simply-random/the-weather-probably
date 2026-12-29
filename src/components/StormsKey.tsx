import { t } from '../i18n';
import { inkOn } from '../weather/legend';
import { COAST_COLOURS, STORM_COLOURS, stormKinds, type StormPoint, type Storms } from '../weather/storms';
import { formatBySettings, type UserSettings } from '../weather/units';
import { formatPillTime } from './BottomDock';
import { Icon } from './Icon';

/** What the dots and coloured coasts of hurricane tracks mean, for the kinds now on the map. */
export function StormsKey({ storms }: { storms: Storms }) {
  const { kinds, coasts } = stormKinds(storms);
  const blocks = [
    ...kinds.map((k) => ({ id: k, colour: STORM_COLOURS[k], text: t(`storm.${k}`) })),
    ...coasts.map((k) => ({ id: k, colour: COAST_COLOURS[k], text: t(`coast.${k}`) })),
  ];
  return (
    <div className="weather-key">
      <span className="key-status">{t('stormsTap')}</span>
      {blocks.map((b) => (
        <span key={b.id} className="key-block" style={{ background: b.colour, color: inkOn(b.colour) }}>
          {b.text}
        </span>
      ))}
    </div>
  );
}

/** One point of a storm's track. */
export function StormToast({ point, settings, zone, onClose }: {
  point: StormPoint;
  settings: UserSettings;
  zone?: string;
  onClose: () => void;
}) {
  const time = Number.isFinite(point.timeMs) ? formatPillTime(point.timeMs, settings.hour24, zone) : '—';
  const wind = (v: number) => formatBySettings('wind10m', settings, v);
  const facts = [
    Number.isFinite(point.wind) && t('windValue', { value: wind(point.wind) }),
    Number.isFinite(point.gust) && t('gustsValue', { value: wind(point.gust) }),
    Number.isFinite(point.pressure) && formatBySettings('pressure', settings, point.pressure),
  ].filter(Boolean);
  return (
    <div className="alert-toast" style={{ borderLeftColor: point.colour }}>
      <div className="alert-toast-head">
        <strong className="with-icon">
          <Icon name="storm" size={16} /> {point.name}
        </strong>
        <button type="button" className="close-btn" onClick={onClose} aria-label={t('dismiss')}>
          <Icon name="close" size={16} />
        </button>
      </div>
      <div className="alert-toast-msg">
        <b>{point.category ? t('stormCategory', { n: point.category }) : t(`storm.${point.kind}`)}</b>
        {facts.length > 0 && ` · ${facts.join(' · ')}`}
      </div>
      <small className="alert-toast-area">
        {t(point.ahead ? 'stormForecast' : 'stormPosition', { time })} · {t('stormSource')}
      </small>
    </div>
  );
}
