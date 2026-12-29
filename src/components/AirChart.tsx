import { useState } from 'react';
import { t } from '../i18n';
import { PM10_LIMITS, PM25_LIMITS, type AirHour } from '../weather/extras';
import { layerColour } from '../weather/ramps';
import { formatBySettings, formatClock, formatWeekday, type UserSettings } from '../weather/units';
import { localTime } from '../weather/zone';

type AirMetric = 'pm25' | 'pm10' | 'dust';

const METRICS: AirMetric[] = ['pm25', 'pm10', 'dust'];
const CHART_H = 74;
const PAD_TOP = 10;
/** Minimum horizontal distance (% of chart width) between day labels so they never collide. */
const MIN_TICK_GAP_PCT = 15;
/** Don't place a left-aligned day label too close to the right edge. */
const MAX_TICK_PCT = 88;
/** Minimum vertical distance (px) between horizontal EPA threshold labels. */
const MIN_REF_GAP_PX = 12;
const MIN_TOP: Record<AirMetric, number> = { pm25: 25, pm10: 80, dust: 50 };

interface AirChartProps {
  hours: AirHour[];
  timeMs: number;
  nowMs: number;
  zone?: string;
  settings: UserSettings;
  onSelectTime?: (ms: number) => void;
}

/** 3-hourly particle concentration chart (PM2.5, PM10, Dust) with EPA threshold reference lines. */
export function AirChart({ hours, timeMs, nowMs, zone, settings, onSelectTime }: AirChartProps) {
  const [metric, setMetric] = useState<AirMetric>('pm25');

  const startMs = Math.min(nowMs, timeMs) - 3 * 3600e3;
  const shown = hours.filter((h) => h.t >= startMs && Number.isFinite(h[metric]));
  if (shown.length < 2) return null;

  const values = shown.map((h) => Math.max(0, h[metric]));
  const peak = Math.max(...values);
  const top = Math.max(MIN_TOP[metric], peak * 1.15);
  const yOf = (v: number) => PAD_TOP + (1 - Math.min(v, top) / top) * (CHART_H - PAD_TOP);

  // Closest bar to the selected time
  let activeIdx = -1;
  let bestDiff = 3 * 3600e3;
  shown.forEach((h, i) => {
    const d = Math.abs(h.t - timeMs);
    if (d < bestDiff) {
      bestDiff = d;
      activeIdx = i;
    }
  });

  // Reference thresholds that fall inside the visible y-range without colliding vertically
  const limits = metric === 'pm25' ? PM25_LIMITS.slice(0, 3) : metric === 'pm10' ? PM10_LIMITS.slice(0, 3) : [];
  const refs: number[] = [];
  for (const v of limits) {
    if (v >= top * 0.94) continue;
    const y = yOf(v);
    if (refs.length && Math.abs(yOf(refs[refs.length - 1]) - y) < MIN_REF_GAP_PX) continue;
    refs.push(v);
  }

  // Day boundary ticks along the x-axis, spaced so labels never overlap or clip at the right edge
  const n = shown.length;
  const dayTicks: Array<{ idx: number; pct: number; label: string }> = [];
  shown.forEach((h, i) => {
    const prev = i > 0 ? localTime(shown[i - 1].t, zone).day : '';
    const cur = localTime(h.t, zone).day;
    if (i > 0 && cur === prev) return;
    const pct = (i / n) * 100;
    if (pct > MAX_TICK_PCT) return;
    const label = formatWeekday(h.t, zone);
    if (!dayTicks.length) {
      dayTicks.push({ idx: i, pct, label });
      return;
    }
    const last = dayTicks[dayTicks.length - 1];
    if (pct - last.pct < MIN_TICK_GAP_PCT) {
      // If today only has a tiny sliver before midnight, prefer labelling the full day starting next
      if (dayTicks.length === 1 && last.idx === 0) dayTicks[0] = { idx: i, pct, label };
      return;
    }
    dayTicks.push({ idx: i, pct, label });
  });

  const barStep = 100 / n;
  const barW = Math.max(1.2, barStep * 0.72);

  return (
    <div className="air-chart">
      <div className="seg-group">
        {METRICS.map((id) => (
          <button
            key={id}
            type="button"
            className={`seg-btn ${metric === id ? 'seg-active' : ''}`}
            aria-pressed={metric === id}
            onClick={() => setMetric(id)}
          >
            {t(`short.${id}`)}
          </button>
        ))}
      </div>

      <div className="air-chart-plot">
        <svg viewBox={`0 0 100 ${CHART_H}`} height={CHART_H} preserveAspectRatio="none" aria-hidden>
          {refs.map((v) => {
            const y = yOf(v);
            return (
              <line
                key={v}
                x1={0}
                x2={100}
                y1={y}
                y2={y}
                stroke="rgb(var(--tint) / 0.22)"
                strokeWidth="0.6"
                strokeDasharray="1.5 1.5"
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
          {shown.map((h, i) => {
            const v = values[i];
            const barH = Math.max(1.5, (v / top) * (CHART_H - PAD_TOP));
            const x = i * barStep + (barStep - barW) / 2;
            const isSel = i === activeIdx;
            const label = `${formatWeekday(h.t, zone)} ${formatClock(h.t, settings.hour24, zone)}: ${formatBySettings(metric, settings, v)}`;
            return (
              <rect
                key={h.t}
                x={x}
                y={CHART_H - barH}
                width={barW}
                height={barH}
                rx={0.6}
                fill={layerColour(metric, v)}
                stroke={isSel ? 'var(--strong)' : 'none'}
                strokeWidth={isSel ? 1.5 : 0}
                vectorEffect="non-scaling-stroke"
                opacity={isSel ? 1 : 0.85}
                className={onSelectTime ? 'air-bar-clickable' : undefined}
                onClick={onSelectTime ? () => onSelectTime(h.t) : undefined}
              >
                <title>{label}</title>
              </rect>
            );
          })}
          <line x1={0} x2={100} y1={CHART_H - 0.5} y2={CHART_H - 0.5} stroke="rgb(var(--tint) / 0.25)" vectorEffect="non-scaling-stroke" />
        </svg>

        <div className="air-chart-refs" aria-hidden>
          {refs.map((v) => (
            <span key={v} style={{ top: `${(yOf(v) / CHART_H) * 100}%` }}>
              {Math.round(v)}
            </span>
          ))}
        </div>
      </div>

      <div className="air-chart-days" aria-hidden>
        {dayTicks.map(({ idx, pct, label }) => (
          <span key={idx} style={{ left: `${pct}%` }}>
            {label}
          </span>
        ))}
      </div>

      <div className="mg-caption">
        <span>{t('airPeak', { value: formatBySettings(metric, settings, peak) })}</span>
      </div>
    </div>
  );
}
