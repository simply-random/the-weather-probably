import { useMemo, useState } from 'react';
import type { TempUnit } from '../../src/weather/units';
import {
  buildPlaceYearSeries,
  formatHistoryWindowLabel,
  type HistoryManifest,
  type HistorySpan,
  type HistoryWindow,
  type PlaceHistory,
  type YearBarPoint,
} from '../data/history';
import { SOURCE_URLS } from '../data/sources';
import { st } from '../i18n';
import type { SeasonVar } from '../types';

interface PastYearsChartProps {
  history: PlaceHistory | null;
  manifest: HistoryManifest | null;
  variable: SeasonVar;
  tempUnit: TempUnit;
  startMonth: number;
  span: HistorySpan;
  windowYears: HistoryWindow;
  selectedYear?: number | null;
  analogYears?: number[];
  onWindowYears: (w: HistoryWindow) => void;
  onPickYear?: (year: number) => void;
}

const WINDOWS: readonly HistoryWindow[] = [1, 3, 5, 10, 20, 30];

function formatHistVal(variable: SeasonVar, val: number, tempUnit: TempUnit): string {
  if (variable === 'temp') {
    const scaled = tempUnit === 'F' ? val * 1.8 : val;
    const sign = scaled > 0 ? '+' : '';
    return `${sign}${scaled.toFixed(1)} °${tempUnit}`;
  }
  const rounded = Math.round(val);
  return `${rounded > 0 ? '+' : ''}${rounded}%`;
}

export function PastYearsChart({
  history,
  manifest,
  variable,
  tempUnit,
  startMonth,
  span,
  windowYears,
  selectedYear,
  analogYears,
  onWindowYears,
  onPickYear,
}: PastYearsChartProps) {
  const [hovered, setHovered] = useState<YearBarPoint | null>(null);
  const analogSet = useMemo(() => new Set(analogYears ?? []), [analogYears]);

  const summary = useMemo(() => {
    if (!history || !manifest) return null;
    return buildPlaceYearSeries(history, manifest, variable, startMonth, span, windowYears);
  }, [history, manifest, variable, startMonth, span, windowYears]);

  if (!manifest || !history) {
    return <p className="season-note">{st('historyUnavailable')}</p>;
  }

  if (!summary || summary.points.length === 0) {
    return <p className="season-note">{st('historyUnavailable')}</p>;
  }

  const { points, min, max, trendPerDecade } = summary;
  const maxAbs = Math.max(
    variable === 'temp' ? 1.5 : 25,
    ...points.map((p) => Math.abs(p.value)),
  );

  const W = 320;
  const H = 96;
  const padX = 6;
  const padTop = 8;
  const padBot = 20;
  const plotH = H - padTop - padBot;
  const zeroY = padTop + plotH / 2;
  const halfH = plotH / 2;
  const step = (W - padX * 2) / points.length;
  const barW = Math.max(3, Math.min(18, step - 2));

  const posColor = variable === 'temp' ? '#f97316' : '#22c55e';
  const negColor = variable === 'temp' ? '#3b82f6' : '#d97706';
  const hasOni = points.some((p) => p.oni !== null);

  const windowLabel = formatHistoryWindowLabel(startMonth, span);
  const firstYear = points[0].year;
  const lastYear = points[points.length - 1].year;

  return (
    <div className="season-history-box">
      <div className="season-history-head">
        <span>
          <strong>{windowLabel}</strong> · {firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}`} ({st('historyVsNormal')})
        </span>
        <div className="season-history-pills" role="group" aria-label={st('pastYears')}>
          {WINDOWS.map((w) => (
            <button
              key={w}
              type="button"
              className={`season-history-pill ${windowYears === w ? 'active' : ''}`}
              onClick={() => onWindowYears(w)}
            >
              {w}y
            </button>
          ))}
        </div>
      </div>

      <svg
        className="season-history-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`${windowLabel} ${firstYear}–${lastYear}`}
        onMouseLeave={() => setHovered(null)}
      >
        <line x1={padX} y1={zeroY} x2={W - padX} y2={zeroY} stroke="currentColor" strokeOpacity={0.28} strokeWidth={1} />
        {points.map((p, i) => {
          const cx = padX + i * step + step / 2;
          const h = Math.max(1.5, (Math.abs(p.value) / maxAbs) * halfH);
          const y = p.value >= 0 ? zeroY - h : zeroY;
          const isSelected = selectedYear === p.year;
          const isHovered = hovered?.year === p.year;
          const fill = p.value >= 0 ? posColor : negColor;
          return (
            <g
              key={p.year}
              className="season-history-bar"
              onMouseEnter={() => setHovered(p)}
              onClick={() => onPickYear?.(p.year)}
              style={{ cursor: onPickYear ? 'pointer' : 'default' }}
            >
              <rect
                x={cx - step / 2}
                y={padTop}
                width={step}
                height={plotH + padBot}
                fill="transparent"
              />
              <rect
                x={cx - barW / 2}
                y={y}
                width={barW}
                height={h}
                rx={1.5}
                fill={fill}
                fillOpacity={isHovered || isSelected ? 1 : 0.78}
                stroke={isSelected ? 'var(--text)' : 'none'}
                strokeWidth={isSelected ? 1.2 : 0}
              />
              {p.ensoPhase !== 'neutral' && (
                <circle
                  cx={cx}
                  cy={H - 12}
                  r={2.2}
                  fill={p.ensoPhase === 'el_nino' ? '#ef4444' : '#3b82f6'}
                />
              )}
              {analogSet.has(p.year) && (
                <circle cx={cx} cy={padTop - 2} r={2.2} fill="#f59e0b" />
              )}
              {(i === 0 || i === points.length - 1 || i === Math.floor(points.length / 2)) && (
                <text
                  x={cx}
                  y={H - 1}
                  textAnchor={points.length === 1 ? 'middle' : i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
                  fontSize="8.5"
                  fill="currentColor"
                  fillOpacity={0.65}
                >
                  {p.year}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hovered ? (
        <div className="season-history-readout">
          <strong>{hovered.year}:</strong> {formatHistVal(variable, hovered.value, tempUnit)}
          {hovered.ensoPhase === 'el_nino' && ' · El Niño'}
          {hovered.ensoPhase === 'la_nina' && ' · La Niña'}
          {analogSet.has(hovered.year) && ' · Analog year'}
        </div>
      ) : (
        <div className="season-history-stats">
          {points.length === 1 ? (
            <span>
              <strong>{points[0].year}:</strong> {formatHistVal(variable, points[0].value, tempUnit)}
            </span>
          ) : (
            max &&
            min && (
              <span>
                {variable === 'temp' ? st('historyWarmest') : st('historyWettest')}:{' '}
                <strong>{max.year}</strong> ({formatHistVal(variable, max.value, tempUnit)}) ·{' '}
                {variable === 'temp' ? st('historyColdest') : st('historyDriest')}:{' '}
                <strong>{min.year}</strong> ({formatHistVal(variable, min.value, tempUnit)})
              </span>
            )
          )}
          {trendPerDecade !== null && (
            <span>
              {st('historyTrend')}: <strong>{formatHistVal(variable, trendPerDecade, tempUnit)} / 10y</strong>
              {hasOni && (
                <span className="season-history-enso-key">
                  {' '}· <i className="dot-nino" />El Niño <i className="dot-nina" />La Niña
                </span>
              )}
            </span>
          )}
          <span className="season-source-line">
            <a className="season-source-link" href={SOURCE_URLS.era5} target="_blank" rel="noreferrer">
              Copernicus {manifest.source}
            </a>
            {hasOni && (
              <>
                {' · '}
                <a className="season-source-link" href={SOURCE_URLS.cpc} target="_blank" rel="noreferrer">
                  NOAA CPC ONI
                </a>
              </>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
