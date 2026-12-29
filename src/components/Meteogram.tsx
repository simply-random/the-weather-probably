import { useEffect, useId, useRef } from 'react';
import { fixed, t } from '../i18n';
import { inkOn } from '../weather/legend';
import { roundChance, type ChanceBlock } from '../weather/outlook';
import { compass, gradientStops, layerColour, rampColour, rampOf } from '../weather/ramps';
import {
  convertTemp,
  convertWind,
  formatBySettings,
  formatHourTick,
  formatWeekday,
  isNightAt,
  wxIcon,
  wxIconText,
  type UserSettings,
} from '../weather/units';
import { localTime } from '../weather/zone';
import { Icon, WeatherIcon } from './Icon';

export interface ModelSpread {
  tempMin: number;
  tempMax: number;
  windMin: number;
  windMax: number;
  precipMax: number;
  models: number;
}

export interface MeteogramPoint {
  t: number;
  temp: number;
  feels?: number;
  precip: number;
  windSpeed: number;
  windDir: number;
  gust?: number;
  wx?: number;
  cloud?: number;
  activeVal: number;
  /** Range across all available models at this hour, when at least two cover it. */
  spread?: ModelSpread;
}

export type ChartMetric = 'temp' | 'rain' | 'wind';

interface MeteogramProps {
  points: MeteogramPoint[];
  lon: number;
  lat: number;
  layer: string;
  metric?: ChartMetric;
  /** Chances of rain or snow in blocks of hours, shown above the amounts. */
  chances?: ChanceBlock[];
  settings: UserSettings;
  zone?: string;
  /** Where another model takes over. */
  extension: { fromMs: number; source: string } | null;
  activeTimeMs: number;
  onSelectTime: (ms: number) => void;
}

/** Point shown as selected: the closest one within 90 minutes of the map's time, or -1. */
export function selectedPointIndex(points: MeteogramPoint[], activeTimeMs: number): number {
  let best = -1;
  let bestDiff = 90 * 60e3;
  points.forEach((p, i) => {
    const diff = Math.abs(p.t - activeTimeMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  });
  return best;
}

const COL_W = 54;
const CHART_H = 78;
const PAD_TOP = 18;
const PAD_BOTTOM = 10;
/** Lighter rates (mm/h) are not drawn. */
const MIN_BAR = 0.05;

const xOf = (i: number) => i * COL_W + COL_W / 2;

/** Where a moment lies between the columns, which can be further apart in time later on. */
function xAt(points: MeteogramPoint[], ms: number): number {
  const next = points.findIndex((p) => p.t > ms);
  if (next === 0) return 0;
  if (next < 0) return points.length * COL_W;
  const [a, b] = [points[next - 1].t, points[next].t];
  return xOf(next - 1) + ((ms - a) / (b - a)) * COL_W;
}

/** Dark enough on both themes to read the number on it. */
function chanceColour(pct: number): string {
  const [r, g, b] = rampColour(rampOf('pop'), pct);
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

export function Meteogram(props: MeteogramProps) {
  const { points, lon, lat, layer, metric = 'temp', chances = [], settings, zone, extension, activeTimeMs, onSelectTime } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const selectedIdx = selectedPointIndex(points, activeTimeMs);
  const startMs = points[0]?.t;

  // Keep the selected hour in view when it is picked elsewhere, like on the time slider or in the list of days
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || selectedIdx < 0) return;
    const left = selectedIdx * COL_W;
    if (left < el.scrollLeft) el.scrollLeft = left;
    else if (left + COL_W > el.scrollLeft + el.clientWidth) el.scrollLeft = left + COL_W - el.clientWidth;
  }, [selectedIdx, startMs]);

  if (!points.length) {
    return <div className="mg-empty">{t('loadingForecast')}</div>;
  }

  const width = Math.max(points.length * COL_W, 300);
  const windDigits = settings.wind === 'ms' ? 1 : 0;
  const tempOf = (v = NaN) => convertTemp(v, settings.temp);
  const windOf = (v = NaN) => (Number.isFinite(v) ? convertWind(v, settings.wind) : NaN);
  const main = metric === 'rain' ? [] : points.map((p) => (metric === 'wind' ? windOf(p.windSpeed) : tempOf(p.temp)));
  const second = metric === 'rain' ? [] : points.map((p) => (metric === 'wind' ? windOf(p.gust) : tempOf(p.feels)));
  const spreadHi =
    metric === 'rain'
      ? []
      : points.map((p) => (p.spread ? (metric === 'wind' ? windOf(p.spread.windMax) : tempOf(p.spread.tempMax)) : NaN));
  const spreadLo =
    metric === 'rain'
      ? []
      : points.map((p) => (p.spread ? (metric === 'wind' ? windOf(p.spread.windMin) : tempOf(p.spread.tempMin)) : NaN));
  const label = (v: number) => (metric === 'wind' ? fixed(v, windDigits) : `${Math.round(v)}°`);

  const drawn = [...main, ...second, ...spreadHi, ...spreadLo].filter(Number.isFinite);
  const top = drawn.length ? Math.max(...drawn) : 1;
  const bottom = metric === 'wind' ? 0 : drawn.length ? Math.min(...drawn) : 0;
  const span = Math.max(top - bottom, 6);
  const yOf = (v: number) => PAD_TOP + ((top - v) / span) * (CHART_H - PAD_TOP - PAD_BOTTOM);
  const lineOf = (values: number[]) =>
    values.flatMap((v, i) => (Number.isFinite(v) ? [`${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`] : []));
  const mainPts = lineOf(main);
  const secondPts = lineOf(second);
  // Contiguous shaded polygons for hours covered by multiple models
  const spreadBands: string[] = [];
  if (metric !== 'rain') {
    let segHi: string[] = [];
    let segLo: string[] = [];
    const flush = () => {
      if (segHi.length >= 2) spreadBands.push([...segHi, ...segLo.reverse()].join(' '));
      segHi = [];
      segLo = [];
    };
    for (let i = 0; i < points.length; i += 1) {
      if (Number.isFinite(spreadHi[i]) && Number.isFinite(spreadLo[i])) {
        const x = xOf(i).toFixed(1);
        segHi.push(`${x},${yOf(spreadHi[i]).toFixed(1)}`);
        segLo.push(`${x},${yOf(spreadLo[i]).toFixed(1)}`);
      } else {
        flush();
      }
    }
    flush();
  }
  const colourLayer = metric === 'wind' ? 'wind10m' : 'temp2m';
  const rawOf = (p: MeteogramPoint) => (metric === 'wind' ? p.windSpeed : p.temp);
  // Height stands for the value, so colouring by height gives every value its colour on the map
  const raw = metric === 'rain' ? [] : points.map(rawOf).filter(Number.isFinite);
  const [rawTop, rawBottom] = [Math.max(...raw), Math.min(...raw)];
  const shown = (v: number) => (metric === 'wind' ? windOf(v) : tempOf(v));
  const lineColour = rawTop > rawBottom ? `url(#${id}line)` : raw.length ? layerColour(colourLayer, rawTop) : 'none';
  const xIn = (pt: string) => pt.split(',')[0];

  const maxPrecip = Math.max(
    2.5,
    ...points.map((p) =>
      Math.max(Number.isFinite(p.precip) ? p.precip : 0, metric === 'rain' && p.spread ? p.spread.precipMax : 0),
    ),
  );
  const showBars = metric !== 'wind';
  const extensionIdx = extension ? points.findIndex((p) => p.t >= extension.fromMs) : -1;
  const dry = metric === 'rain' && !points.some((p) => p.precip >= MIN_BAR || (p.spread?.precipMax ?? 0) >= MIN_BAR);

  return (
    <div className="mg-scroll" ref={scrollRef}>
      <div className="mg-inner" style={{ width }}>
        {metric === 'rain' && chances.length > 0 && (
          <div className="mg-chances">
            {chances.map((b) => {
              const [left, right] = [xAt(points, b.from), xAt(points, b.to)];
              const pct = roundChance(b.pct);
              if (right - left < COL_W / 3) return null;
              const colour = pct >= 10 ? chanceColour(pct) : '';
              return (
                <span
                  key={b.from}
                  style={{ left, width: right - left - 2, ...(colour && { background: colour, color: inkOn(colour) }) }}
                >
                  {pct}%
                </span>
              );
            })}
          </div>
        )}
        <svg className="mg-svg" width={width} height={CHART_H} viewBox={`0 0 ${width} ${CHART_H}`}>
          <defs>
            {rawTop > rawBottom && (
              <linearGradient
                id={`${id}line`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1={yOf(shown(rawTop))}
                x2="0"
                y2={yOf(shown(rawBottom))}
              >
                {gradientStops(colourLayer, rawTop, rawBottom).map(([share, colour], i) => (
                  <stop key={i} offset={share} stopColor={colour} />
                ))}
              </linearGradient>
            )}
            <linearGradient id={`${id}fade`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fff" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0.05" />
            </linearGradient>
            <mask id={`${id}mask`} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={CHART_H}>
              <rect width={width} height={CHART_H} fill={`url(#${id}fade)`} />
            </mask>
          </defs>

          {extensionIdx > 0 && (
            <g>
              <line
                x1={extensionIdx * COL_W}
                x2={extensionIdx * COL_W}
                y1={0}
                y2={CHART_H}
                stroke="rgb(var(--tint) / 0.4)"
                strokeDasharray="2 3"
              />
              <text x={extensionIdx * COL_W + 4} y={CHART_H - 3} fill="var(--muted)" fontSize="9" fontWeight="700">
                {extension!.source}
              </text>
            </g>
          )}

          {showBars &&
            points.map((p, i) => {
              const hasMain = p.precip >= MIN_BAR;
              const hi = metric === 'rain' && p.spread ? p.spread.precipMax : 0;
              const hasHi = hi >= MIN_BAR && hi > (hasMain ? p.precip : 0) + 0.05;
              if (!hasMain && !hasHi) return null;
              const barH = hasMain ? Math.max(3, (p.precip / maxPrecip) * (CHART_H - PAD_TOP)) : 0;
              const hiH = hasHi ? Math.max(3, (hi / maxPrecip) * (CHART_H - PAD_TOP)) : 0;
              return (
                <g key={`pr-${p.t}`}>
                  {hasHi && (
                    <rect
                      x={xOf(i) - 10}
                      y={CHART_H - hiH}
                      width={20}
                      height={hiH}
                      rx={3}
                      fill="rgb(var(--tint) / 0.14)"
                      stroke="rgb(var(--tint) / 0.35)"
                      strokeDasharray="2 2"
                    />
                  )}
                  {hasMain && (
                    <rect
                      x={xOf(i) - 10}
                      y={CHART_H - barH}
                      width={20}
                      height={barH}
                      rx={3}
                      fill={layerColour('precip', p.precip)}
                      stroke="var(--mark-edge)"
                      opacity={metric === 'rain' ? 1 : 0.55}
                    />
                  )}
                  {metric === 'rain' && hasMain && (
                    <text x={xOf(i)} y={CHART_H - barH - 5} textAnchor="middle" fill="var(--body)" fontSize="10" fontWeight="600">
                      {formatBySettings('precip', settings, p.precip).split(' ')[0]}
                    </text>
                  )}
                </g>
              );
            })}
          {metric === 'rain' && (
            <line x1={0} x2={width} y1={CHART_H - 0.5} y2={CHART_H - 0.5} stroke="rgb(var(--tint) / 0.25)" />
          )}
          {dry && (
            <text x={12} y={CHART_H / 2 + 4} fill="var(--muted)" fontSize="12">
              {t('precipNone', { n: Math.round((points[points.length - 1].t - points[0].t) / 3600e3) })}
            </text>
          )}

          {mainPts.length > 0 && (
            <polygon
              points={`${xIn(mainPts[0])},${CHART_H} ${mainPts.join(' ')} ${xIn(mainPts[mainPts.length - 1])},${CHART_H}`}
              fill={lineColour}
              mask={`url(#${id}mask)`}
            />
          )}
          {spreadBands.map((pts, i) => (
            <polygon
              key={`sp-${i}`}
              points={pts}
              fill="rgb(var(--tint) / 0.14)"
              stroke="rgb(var(--tint) / 0.28)"
              strokeWidth="1"
              strokeLinejoin="round"
            />
          ))}
          {secondPts.length > 0 && (
            <polyline
              points={secondPts.join(' ')}
              fill="none"
              stroke="rgb(var(--tint) / 0.55)"
              strokeWidth="1.5"
              strokeDasharray="3 3"
              strokeLinejoin="round"
            />
          )}
          {mainPts.length > 0 &&
            ([['var(--mark-edge)', 5], [lineColour, 3]] as const).map(([stroke, strokeWidth]) => (
              <polyline
                key={strokeWidth}
                points={mainPts.join(' ')}
                fill="none"
                stroke={stroke}
                strokeWidth={strokeWidth}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

          {main.map((v, i) => {
            if (!Number.isFinite(v)) return null;
            const cx = xOf(i);
            const cy = yOf(v);
            const isSel = i === selectedIdx;
            return (
              <g key={`pt-${points[i].t}`}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSel ? 4.5 : 2.8}
                  fill={isSel ? 'var(--strong)' : layerColour(colourLayer, rawOf(points[i]))}
                  stroke={isSel ? 'var(--sheet)' : 'var(--mark-edge)'}
                  strokeWidth={isSel ? 1.5 : 1}
                />
                <text
                  x={cx}
                  y={Math.max(12, cy - 7)}
                  textAnchor="middle"
                  fill={isSel ? 'var(--strong)' : 'var(--body)'}
                  fontSize="10"
                  fontWeight={isSel ? '700' : '600'}
                >
                  {label(v)}
                </text>
              </g>
            );
          })}
        </svg>

        <div className="mg-cols">
          {points.map((p, i) => {
            const isSel = i === selectedIdx;
            const newDay = i > 0 && localTime(p.t, zone).day !== localTime(points[i - 1].t, zone).day;
            const hasWind = Number.isFinite(p.windSpeed) && Number.isFinite(p.windDir);
            const icon = wxIcon(p.wx ?? 0, p.cloud ?? NaN, p.precip, isNightAt(lat, lon, p.t));
            return (
              <button
                key={p.t}
                type="button"
                className={`mg-col ${isSel ? 'mg-col-active' : ''} ${newDay ? 'mg-col-day' : ''}`}
                style={{ width: COL_W }}
                onClick={() => onSelectTime(p.t)}
              >
                <WeatherIcon name={icon} size={18} label={wxIconText(icon)} />
                <span className="mg-time">
                  {newDay && <b>{formatWeekday(p.t, zone)} </b>}
                  {formatHourTick(p.t, settings.hour24, zone)}
                </span>
                {hasWind ? (
                  <span className="mg-wind" title={compass(p.windDir)}>
                    <Icon
                      name="wind-arrow"
                      size={9}
                      filled
                      className="mg-arrow"
                      style={{ transform: `rotate(${Math.round(p.windDir + 180)}deg)` }}
                    />
                    {fixed(convertWind(p.windSpeed, settings.wind), windDigits)}
                  </span>
                ) : (
                  <span className="mg-wind">—</span>
                )}
                {layer !== 'temp2m' && !layer.startsWith('wind') && (
                  <span className="mg-extra">{formatBySettings(layer, settings, p.activeVal)}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
