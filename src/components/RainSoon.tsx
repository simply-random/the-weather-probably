import type { Quarter } from '../weather/soon';
import { layerColour } from '../weather/ramps';
import { formatBySettings, formatClock, formatHourTick, type UserSettings } from '../weather/units';
import { localTime } from '../weather/zone';

/** Lighter rates (mm/h) are not drawn, as in the headline. */
export const WET_RATE = 0.1;
/** The full height stands for at least this rate (mm/h), so that a drizzle looks like one. */
const MIN_TOP = 2.5;

interface RainSoonProps {
  quarters: Quarter[];
  /** What the chart shows, in words. */
  label: string;
  settings: UserSettings;
  zone?: string;
}

/** A bar for every 15 minutes of the next hours. */
export function RainSoon({ quarters, label, settings, zone }: RainSoonProps) {
  const top = Math.max(MIN_TOP, ...quarters.map((q) => q.rate));
  const hours = quarters.flatMap((q, i) => (i > 0 && i < quarters.length - 1 && !localTime(q.from, zone).minute ? [i] : []));
  return (
    <div className="soon" role="img" aria-label={label}>
      <div className="soon-bars">
        {quarters.map((q) => (
          <span
            key={q.from}
            title={`${formatClock(q.from, settings.hour24, zone)}: ${formatBySettings('precip', settings, q.rate)}`}
          >
            {q.rate >= WET_RATE && (
              <i style={{ height: `${Math.max(12, (q.rate / top) * 100)}%`, background: layerColour('precip', q.rate) }} />
            )}
          </span>
        ))}
      </div>
      <div className="soon-hours" aria-hidden>
        {hours.map((i) => (
          <span key={i} style={{ left: `${(i / quarters.length) * 100}%` }}>
            {formatHourTick(quarters[i].from, settings.hour24, zone)}
          </span>
        ))}
      </div>
    </div>
  );
}
