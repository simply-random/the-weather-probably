import { locale, t } from '../i18n';
import { agreementText, type Agreement, type DailyRow } from '../weather/daily';
import { convertTemp, formatBySettings, formatPrecipTotal, wxIcon, wxIconText, type UserSettings } from '../weather/units';
import { roundChance, type DayOutlook } from '../weather/outlook';
import { gradientStops } from '../weather/ramps';
import { WeatherIcon } from './Icon';

interface DaysProps {
  rows: DailyRow[];
  agreement: Map<string, Agreement>;
  outlook: Map<string, DayOutlook>;
  /** The day of the selected time. */
  activeDay: string;
  zone?: string;
  settings: UserSettings;
  onSelect: (row: DailyRow) => void;
}

// The code already says whether the day is wet, so the amount must not turn a dry day's symbol into rain
export const dayIcon = (row: DailyRow) => wxIcon(row.wx, row.cloud, 0);

function AgreementNote({ value, settings }: { value: Agreement | undefined; settings: UserSettings }) {
  if (!value) return null;
  const { text, differ } = agreementText(value, settings);
  return <small className={`fm-day-note ${differ ? 'fm-day-differ' : ''}`}>{text}</small>;
}

/** Low and high as a bar on a scale shared with other rows. All in °C. */
export function TempBar({ low, high, from, span, settings }: {
  low: number;
  high: number;
  /** Where the scale starts, and how much it covers. */
  from: number;
  span: number;
  settings: UserSettings;
}) {
  const leftPct = Math.min(((low - from) / span) * 100, 94);
  const widthPct = Math.max(6, ((high - low) / span) * 100);
  const colours = gradientStops('temp2m', low, high).map(([share, colour]) => `${colour} ${(share * 100).toFixed(1)}%`);
  return (
    <span className="fm-day-bar-wrap">
      <span className="fm-day-min">{Math.round(convertTemp(low, settings.temp))}°</span>
      <span className="fm-day-track">
        <span
          className="fm-day-range"
          style={{
            left: `${leftPct.toFixed(1)}%`,
            width: `${Math.min(widthPct, 100 - leftPct).toFixed(1)}%`,
            backgroundImage: `linear-gradient(90deg, ${colours.join(', ')})`,
          }}
        />
      </span>
      <span className="fm-day-max">{Math.round(convertTemp(high, settings.temp))}°</span>
    </span>
  );
}

/** How likely rain or snow is on a day, in steps of 5%; empty when that isn't known. */
const chanceText = (day: DayOutlook | undefined) => (day?.chance === undefined ? '' : `${roundChance(day.chance)}%`);

/** One line per day, with temperature bars on a shared scale. */
export function DailyRows({ rows, agreement, outlook, activeDay, zone, settings, onSelect }: DaysProps) {
  const overallMin = Math.min(...rows.map((r) => r.minTemp));
  const overallSpan = Math.max(Math.max(...rows.map((r) => r.maxTemp)) - overallMin, 1);
  return (
    <>
      <div className="fm-day-row fm-day-head">
        <span />
        <span />
        <span className="fm-day-precip">{t('colPrecip')}</span>
        <span className="fm-day-temps">{t('lowHigh')}</span>
        <span className="fm-day-wind">{t('maxWind')}</span>
      </div>
      {rows.map((row) => {
        const icon = dayIcon(row);
        return (
          <button
            key={row.dayKey}
            type="button"
            className={`fm-day-row ${row.dayKey === activeDay ? 'fm-day-active' : ''}`}
            onClick={() => onSelect(row)}
          >
            <span className="fm-day-name">
              {new Date(row.startMs).toLocaleDateString(locale(), {
                weekday: 'short', month: 'short', day: 'numeric', timeZone: zone,
              })}
            </span>
            <WeatherIcon name={icon} size={22} label={wxIconText(icon)} />
            <span className="fm-day-precip">
              {chanceText(outlook.get(row.dayKey))}
              <small>{formatPrecipTotal(row.totalPrecip, settings.precip)}</small>
            </span>
            <TempBar low={row.minTemp} high={row.maxTemp} from={overallMin} span={overallSpan} settings={settings} />
            <span className="fm-day-wind">
              {Number.isFinite(row.maxWind) ? formatBySettings('wind10m', settings, row.maxWind) : '—'}
            </span>
            <AgreementNote value={agreement.get(row.dayKey)} settings={settings} />
          </button>
        );
      })}
    </>
  );
}

/** The same days side by side, for narrow screens; what the models say is shown for the selected day only. */
export function DayStrip({ rows, agreement, outlook, activeDay, zone, settings, onSelect }: DaysProps) {
  return (
    <div className="day-strip-wrap">
      <div className="day-strip">
        {rows.map((row) => {
          const icon = dayIcon(row);
          return (
            <button
              key={row.dayKey}
              type="button"
              className={`mg-col day-cell ${row.dayKey === activeDay ? 'mg-col-active' : ''}`}
              onClick={() => onSelect(row)}
            >
              <span className="day-cell-name">
                {new Date(row.startMs).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', timeZone: zone })}
              </span>
              <WeatherIcon name={icon} size={18} label={wxIconText(icon)} />
              <span className="day-cell-temps">
                <b>{Math.round(convertTemp(row.maxTemp, settings.temp))}°</b>{' '}
                {Math.round(convertTemp(row.minTemp, settings.temp))}°
              </span>
              {outlook.size > 0 && <span className="day-cell-chance">{chanceText(outlook.get(row.dayKey))}</span>}
            </button>
          );
        })}
      </div>
      <AgreementNote value={agreement.get(activeDay)} settings={settings} />
    </div>
  );
}
