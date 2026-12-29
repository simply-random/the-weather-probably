import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { t } from '../i18n';
import { moonAltitude, moonCrossings, sunAltitude, sunCrossings, type Crossing, type Span } from '../weather/sky';
import { formatClock, formatHourTick, type UserSettings } from '../weather/units';
import { localTime } from '../weather/zone';
import { Icon } from './Icon';

interface SkyChartProps {
  lat: number;
  lon: number;
  /** The 24 hours shown. */
  span: Span;
  /** When to look at the stars, if there is such a time. */
  best: Span | null;
  /** Part of the moon's disc that shines, 0 to 1. */
  lit: number;
  nowMs: number;
  zone?: string;
  settings: UserSettings;
}

const PLOT_H = 88;
const PAD = 7;
const STEP_MS = 10 * 60e3;
const TICK_MS = 15 * 60e3;
/** Degrees shown on each side of the horizon at least, so that a sun creeping along it looks low. */
const MIN_HEIGHT = 20;
/** Room a time under the chart takes. */
const LABEL_W = 70;
const TICK_W = 50;

/** Middles of labels that want to be at `wanted` (in rising order), moved apart and kept inside the width. */
export function spread(wanted: number[], size: number, width: number): number[] {
  const out: number[] = [];
  wanted.forEach((x, i) => out.push(Math.max(x, i ? out[i - 1] + size : size / 2)));
  for (let i = out.length - 1; i >= 0; i--) {
    out[i] = Math.min(out[i], i === out.length - 1 ? width - size / 2 : out[i + 1] - size);
  }
  return out;
}

/** The ways of the sun and the moon above and below the horizon through one night. */
export function SkyChart({ lat, lon, span, best, lit, nowMs, zone, settings }: SkyChartProps) {
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const { from, to } = span;

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const day = useMemo(() => {
    const times: number[] = [];
    for (let ms = from; ms < to; ms += STEP_MS) times.push(ms);
    times.push(to);
    const sun = times.map((ms) => sunAltitude(lat, lon, ms));
    const moon = times.map((ms) => moonAltitude(lat, lon, ms));
    const ticks: number[] = [];
    for (let ms = Math.ceil(from / TICK_MS) * TICK_MS; ms <= to; ms += TICK_MS) {
      const { hour, minute } = localTime(ms, zone);
      if (hour % 6 === 0 && !minute) ticks.push(ms);
    }
    return {
      times, sun, moon, ticks,
      top: Math.max(MIN_HEIGHT, ...sun, ...moon),
      bottom: Math.min(-MIN_HEIGHT, ...sun, ...moon),
      sunEvents: sunCrossings(lat, lon, from, to),
      moonEvents: moonCrossings(lat, lon, from, to),
    };
  }, [lat, lon, from, to, zone]);

  const x = (ms: number) => ((ms - from) / (to - from)) * width;
  const y = (height: number) => PAD + ((day.top - height) / (day.top - day.bottom)) * (PLOT_H - 2 * PAD);
  const horizon = y(0);
  const path = (heights: number[]) =>
    heights.map((h, i) => `${i ? 'L' : 'M'}${x(day.times[i]).toFixed(1)},${y(h).toFixed(1)}`).join('');
  const clock = (ms: number) => formatClock(ms, settings.hour24, zone);
  const degrees = (height: number) => `${Math.round(height)}°`.replace('-', '−').replace('−0°', '0°');

  const bodies = [
    { key: 'moon', path: path(day.moon), events: day.moonEvents, at: moonAltitude, strength: 0.45 + 0.55 * lit },
    { key: 'sun', path: path(day.sun), events: day.sunEvents, at: sunAltitude, strength: 1 },
  ] as const;
  const spoken = (events: Crossing[]) =>
    events.map((e) => t(e.up ? 'moonRises' : 'moonSets', { time: clock(e.ms) })).join(', ');
  const label = [...bodies]
    .reverse()
    .filter((b) => b.events.length)
    .map((b) => `${t(b.key)}: ${spoken(b.events)}`)
    .join('. ');

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    setPicked(from + share * (to - from));
  };
  const letGo = () => setPicked(null);

  const nowIn = nowMs >= from && nowMs <= to;
  // The time under the finger, if it is still on the chart after the night has changed
  const mark = picked !== null && picked >= from && picked <= to ? picked : null;
  const tickAt = spread(day.ticks.map(x), TICK_W, width);

  return (
    <div className="sky-chart">
      <div className="sky-key">
        {mark !== null && <b>{clock(mark)}</b>}
        {[...bodies].reverse().map((b) => (
          <span key={b.key} className={`sky-${b.key}`}>
            <i /> {t(b.key)}
            {mark !== null && ` ${degrees(b.at(lat, lon, mark))}`}
          </span>
        ))}
        {best && mark === null && (
          <span className="sky-best">
            <i /> {t('skyBest')}
          </span>
        )}
      </div>
      <div
        ref={boxRef}
        className="sky-plot"
        role="img"
        aria-label={label || t('sky')}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={pick}
        onPointerUp={(e) => e.pointerType !== 'mouse' && letGo()}
        onPointerCancel={letGo}
        onPointerLeave={letGo}
      >
        {width > 0 && (
          <svg width={width} height={PLOT_H} viewBox={`0 0 ${width} ${PLOT_H}`}>
            <defs>
              {/* From day to full darkness, which starts with the sun 18° down */}
              <linearGradient id={`${id}dark`}>
                {day.sun.map((h, i) => (
                  <stop
                    key={i}
                    offset={i / (day.sun.length - 1)}
                    stopColor="var(--sky-night)"
                    stopOpacity={Math.min(1, Math.max(0, -h / 18))}
                  />
                ))}
              </linearGradient>
              <clipPath id={`${id}up`}>
                <rect width={width} height={horizon} />
              </clipPath>
              <clipPath id={`${id}down`}>
                <rect y={horizon} width={width} height={PLOT_H - horizon} />
              </clipPath>
            </defs>
            <rect width={width} height={PLOT_H} fill="var(--sky-day)" />
            <rect width={width} height={PLOT_H} fill={`url(#${id}dark)`} />
            {best && (
              <g fill="var(--accent)">
                <rect x={x(best.from)} width={x(best.to) - x(best.from)} height={PLOT_H} opacity="0.2" />
                <rect x={x(best.from)} width={x(best.to) - x(best.from)} height="3" />
              </g>
            )}
            <line x2={width} y1={horizon} y2={horizon} stroke="rgb(var(--tint) / 0.45)" />
            {bodies.map((b) => (
              <g key={b.key} fill="none" stroke={`var(--icon-${b.key})`} strokeLinejoin="round" opacity={b.strength}>
                <path d={b.path} strokeWidth="2.5" clipPath={`url(#${id}up)`} />
                <path d={b.path} strokeWidth="1.5" strokeDasharray="2 4" opacity="0.7" clipPath={`url(#${id}down)`} />
              </g>
            ))}
            {bodies.flatMap((b) =>
              b.events.map((e) => (
                <circle
                  key={`${b.key}${e.ms}`}
                  cx={x(e.ms)}
                  cy={horizon}
                  r="4"
                  fill={`var(--icon-${b.key})`}
                  stroke="var(--sheet)"
                  strokeWidth="1.5"
                />
              )),
            )}
            {nowIn && mark === null && (
              <g>
                <line x1={x(nowMs)} x2={x(nowMs)} y2={PLOT_H} stroke="var(--strong)" strokeDasharray="3 3" />
                <text
                  className="sky-now"
                  x={x(nowMs) + (x(nowMs) > width / 2 ? -4 : 4)}
                  y={PLOT_H - 5}
                  textAnchor={x(nowMs) > width / 2 ? 'end' : 'start'}
                >
                  {t('now')}
                </text>
              </g>
            )}
            {mark !== null && (
              <g>
                <line x1={x(mark)} x2={x(mark)} y2={PLOT_H} stroke="var(--strong)" />
                {bodies.map((b) => (
                  <circle
                    key={b.key}
                    cx={x(mark)}
                    cy={y(b.at(lat, lon, mark))}
                    r="5"
                    fill={`var(--icon-${b.key})`}
                    stroke="var(--sheet)"
                    strokeWidth="2"
                  />
                ))}
              </g>
            )}
          </svg>
        )}
      </div>
      {width > 0 && (
        <div aria-hidden>
          <div className="sky-times sky-ticks">
            {day.ticks.map((ms, i) => (
              <span key={ms} style={{ left: tickAt[i] }}>
                {formatHourTick(ms, settings.hour24, zone)}
              </span>
            ))}
          </div>
          {[...bodies].reverse().map((b) => {
            const at = spread(b.events.map((e) => x(e.ms)), LABEL_W, width);
            return (
              b.events.length > 0 && (
                <div key={b.key} className="sky-times" style={{ '--body-colour': `var(--icon-${b.key})` } as CSSProperties}>
                  {b.events.map((e, i) => (
                    <span key={e.ms} style={{ left: at[i] }}>
                      <Icon name={b.key === 'sun' ? 'sun' : 'night'} size={12} />
                      <Icon name="chevron" size={10} className={e.up ? 'sky-rise' : 'sky-set'} />
                      {clock(e.ms)}
                    </span>
                  ))}
                </div>
              )
            );
          })}
        </div>
      )}
    </div>
  );
}
