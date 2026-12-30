import { useState } from 'react';
import { formatHistoryWindowLabel, type HistorySpan, type HistoryWindow } from '../data/history';
import {
  buildSignalYearSeries,
  type SignalHistoryData,
  type SignalHistoryKey,
  type SignalYearPoint,
} from '../data/signals';
import { formatSourceDate, SOURCE_URLS } from '../data/sources';
import { st } from '../i18n';

interface SignalHistoryPanelProps {
  data: SignalHistoryData | null;
  startMonth: number;
  span: HistorySpan;
  windowYears: HistoryWindow;
  selectedYear: number | null;
  analogYears: number[];
  onWindowYears: (w: HistoryWindow) => void;
  onPickYear: (year: number) => void;
  onOpenAnalogs: () => void;
}

interface SignalSpec {
  key: SignalHistoryKey;
  title: string;
  unit: string;
  sourceLabel: string;
  sourceUrl: string;
  posColor: string;
  negColor: string;
  minScale: number;
  format: (v: number) => string;
}

const SIGNAL_SPECS: readonly SignalSpec[] = [
  {
    key: 'oni',
    title: 'El Niño / La Niña (ONI)',
    unit: '°C',
    sourceLabel: 'NOAA CPC',
    sourceUrl: SOURCE_URLS.cpc,
    posColor: '#ef4444',
    negColor: '#3b82f6',
    minScale: 1.5,
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} °C`,
  },
  {
    key: 'ao',
    title: 'Arctic Oscillation (AO)',
    unit: 'σ',
    sourceLabel: 'NOAA CPC',
    sourceUrl: SOURCE_URLS.cpc,
    posColor: '#f97316',
    negColor: '#3b82f6',
    minScale: 1.5,
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
  },
  {
    key: 'nao',
    title: 'North Atlantic (NAO)',
    unit: 'σ',
    sourceLabel: 'NOAA CPC',
    sourceUrl: SOURCE_URLS.cpc,
    posColor: '#f97316',
    negColor: '#3b82f6',
    minScale: 1.5,
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
  },
  {
    key: 'pna',
    title: 'West–East US Seesaw (PNA)',
    unit: 'σ',
    sourceLabel: 'NOAA CPC',
    sourceUrl: SOURCE_URLS.cpc,
    posColor: '#f97316',
    negColor: '#3b82f6',
    minScale: 1.5,
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
  },
  {
    key: 'sam',
    title: 'Southern Storm Track (SAM)',
    unit: 'σ',
    sourceLabel: 'NOAA CPC',
    sourceUrl: SOURCE_URLS.cpc,
    posColor: '#f97316',
    negColor: '#3b82f6',
    minScale: 1.5,
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`,
  },
  {
    key: 'arcticIce',
    title: 'Arctic Sea Ice Anomaly',
    unit: 'M km²',
    sourceLabel: 'NSIDC',
    sourceUrl: SOURCE_URLS.nsidc,
    posColor: '#38bdf8',
    negColor: '#f97316',
    minScale: 1.2,
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} M km²`,
  },
  {
    key: 'antarcticIce',
    title: 'Antarctic Sea Ice Anomaly',
    unit: 'M km²',
    sourceLabel: 'NSIDC',
    sourceUrl: SOURCE_URLS.nsidc,
    posColor: '#38bdf8',
    negColor: '#f97316',
    minScale: 1.2,
    format: (v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} M km²`,
  },
];

const WINDOWS: readonly HistoryWindow[] = [1, 3, 5, 10, 20, 30];

function SignalBarRow({
  spec,
  points,
  selectedYear,
  onPickYear,
}: {
  spec: SignalSpec;
  points: SignalYearPoint[];
  selectedYear: number | null;
  onPickYear: (year: number) => void;
}) {
  const [hovered, setHovered] = useState<SignalYearPoint | null>(null);
  if (points.length === 0) return null;

  const maxAbs = Math.max(spec.minScale, ...points.map((p) => Math.abs(p.value)));
  const W = 280;
  const H = 64;
  const padX = 4;
  const padTop = 6;
  const padBot = 14;
  const plotH = H - padTop - padBot;
  const zeroY = padTop + plotH / 2;
  const halfH = plotH / 2;
  const step = (W - padX * 2) / points.length;
  const barW = Math.max(2.5, Math.min(14, step - 2));

  const activePoint = hovered ?? (selectedYear !== null ? points.find((p) => p.year === selectedYear) ?? null : null);

  return (
    <div className="season-signal-card">
      <div className="season-signal-head">
        <strong>{spec.title}</strong>
        {activePoint ? (
          <span className="season-signal-badge">
            {activePoint.year}: {spec.format(activePoint.value)}
          </span>
        ) : (
          <span className="season-source-line">{spec.unit}</span>
        )}
      </div>

      <svg
        className="season-history-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={spec.title}
        onMouseLeave={() => setHovered(null)}
      >
        <line x1={padX} y1={zeroY} x2={W - padX} y2={zeroY} stroke="currentColor" strokeOpacity={0.25} strokeWidth={1} />
        {points.map((p, i) => {
          const cx = padX + i * step + step / 2;
          const h = Math.max(1.5, (Math.abs(p.value) / maxAbs) * halfH);
          const y = p.value >= 0 ? zeroY - h : zeroY;
          const isSelected = selectedYear === p.year;
          const isHovered = hovered?.year === p.year;
          const fill = p.value >= 0 ? spec.posColor : spec.negColor;
          return (
            <g
              key={p.year}
              onMouseEnter={() => setHovered(p)}
              onClick={() => onPickYear(p.year)}
              style={{ cursor: 'pointer' }}
            >
              <rect x={cx - step / 2} y={padTop} width={step} height={plotH + padBot} fill="transparent" />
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
              {(i === 0 || i === points.length - 1 || i === Math.floor(points.length / 2)) && (
                <text
                  x={cx}
                  y={H - 1}
                  textAnchor={points.length === 1 ? 'middle' : i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
                  fontSize="8"
                  fill="currentColor"
                  fillOpacity={0.62}
                >
                  {p.year}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="season-source-line">
        <a className="season-source-link" href={spec.sourceUrl} target="_blank" rel="noreferrer">
          {spec.sourceLabel}
        </a>
        {' · Click any year to view map'}
      </div>
    </div>
  );
}

export function SignalHistoryPanel({
  data,
  startMonth,
  span,
  windowYears,
  selectedYear,
  analogYears,
  onWindowYears,
  onPickYear,
  onOpenAnalogs,
}: SignalHistoryPanelProps) {
  if (!data) {
    return <p className="season-note">{st('historyUnavailable')}</p>;
  }

  const windowLabel = formatHistoryWindowLabel(startMonth, span);

  return (
    <>
      <div className="season-history-head">
        <span>
          <strong>{windowLabel}</strong>
          {selectedYear ? ` · ${selectedYear}` : ''}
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

      {analogYears.length > 0 && (
        <div className="season-analog-banner">
          <span>
            <strong>Years like this:</strong> {analogYears.slice(0, 5).join(', ')}
          </span>
          <button type="button" className="season-history-pill active" onClick={onOpenAnalogs}>
            View map
          </button>
        </div>
      )}

      {SIGNAL_SPECS.map((spec) => (
        <SignalBarRow
          key={spec.key}
          spec={spec}
          points={buildSignalYearSeries(data, spec.key, startMonth, span, windowYears)}
          selectedYear={selectedYear}
          onPickYear={onPickYear}
        />
      ))}

      <div className="season-source-line">
        {data.source}
        {formatSourceDate(data.updated) && ` · ${formatSourceDate(data.updated)}`}
      </div>
    </>
  );
}
