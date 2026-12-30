import { useState } from 'react';
import { Icon } from '../../src/components/Icon';
import { formatCoords } from '../../src/i18n';
import type { Place } from '../../src/weather/home';
import type { AnalogCity } from '../data/analogs';
import type { ClimateManifest, HistoryStripesData, PlaceClimateSummary } from '../data/client';
import { stripeColor } from '../data/ramps';
import { ct } from '../i18n';
import {
  DECADES,
  SEASON_APP_URL,
  WEATHER_APP_URL,
  type ClimateDecade,
  type ClimateScenario,
} from '../types';

interface ClimatePlaceCardProps {
  place: Place;
  manifest: ClimateManifest | null;
  summary: PlaceClimateSummary | null;
  analog: AnalogCity | null;
  stripes: HistoryStripesData | null;
  scenario: ClimateScenario;
  decade: ClimateDecade;
  unit: 'C' | 'F';
  saved: boolean;
  showAnalogLink: boolean;
  loading: boolean;
  onSelectDecade: (dec: ClimateDecade) => void;
  onToggleSave: () => void;
  onToggleAnalogLink: () => void;
  onJumpAnalog: (analog: AnalogCity) => void;
  onClose: () => void;
}

function fmtTemp(c: number, unit: 'C' | 'F'): string {
  if (!Number.isFinite(c)) return '—';
  const v = unit === 'F' ? c * 1.8 + 32 : c;
  return `${Math.round(v)}°${unit}`;
}

function fmtDelta(c: number, unit: 'C' | 'F'): string {
  if (!Number.isFinite(c)) return '—';
  const v = unit === 'F' ? c * 1.8 : c;
  const sign = v >= 0 ? '+' : '';
  return `${sign}${v.toFixed(1)}°${unit}`;
}

function fmtSignedInt(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const r = Math.round(n);
  return `${r >= 0 ? '+' : ''}${r}`;
}

function TrajectoryChart({
  summary,
  stripes,
  scenario,
  decade,
  unit,
}: {
  summary: PlaceClimateSummary;
  stripes: HistoryStripesData | null;
  scenario: ClimateScenario;
  decade: ClimateDecade;
  unit: 'C' | 'F';
}) {
  const W = 310;
  const H = 112;
  const padL = 30;
  const padR = 10;
  const padT = 10;
  const padB = 20;

  const ssp245 = summary.trajectory.ssp245;
  const ssp585 = summary.trajectory.ssp585;

  const local2090 = ssp245[ssp245.length - 1]?.tempAnom ?? 2.0;
  const global2090 = stripes?.projectedGlobal?.ssp245?.['2090'] ?? 2.05;
  const localScale = Math.max(0.5, Math.min(2.2, local2090 / Math.max(global2090, 0.5)));

  const obsPts: Array<[number, number]> =
    stripes?.years.map((y, i) => [y, (stripes.globalAnom[i] ?? 0) * localScale]) ?? [
      [1950, -0.5],
      [1985, -0.2],
      [2000, 0.0],
      [2025, 0.75 * localScale],
    ];

  const allVals = [
    ...obsPts.map((p) => p[1]),
    ...ssp245.map((p) => p.tempAnom + p.spread * 0.5),
    ...ssp585.map((p) => p.tempAnom + p.spread * 0.5),
    0,
  ].filter(Number.isFinite);

  const minY = Math.min(-1.0, Math.floor(Math.min(...allVals)));
  const maxY = Math.max(2.5, Math.ceil(Math.max(...allVals) + 0.4));

  const xOf = (yr: number) => padL + ((yr - 1950) / (2095 - 1950)) * (W - padL - padR);
  const yOf = (v: number) => padT + ((maxY - v) / (maxY - minY)) * (H - padT - padB);

  const toPath = (pts: Array<[number, number]>) =>
    pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${xOf(x).toFixed(1)},${yOf(y).toFixed(1)}`).join(' ');

  const lastObs = obsPts[obsPts.length - 1] ?? [2025, 0.7];
  const p245: Array<[number, number]> = [lastObs, ...ssp245.map((p): [number, number] => [p.decade, p.tempAnom])];
  const p585: Array<[number, number]> = [lastObs, ...ssp585.map((p): [number, number] => [p.decade, p.tempAnom])];

  const activeSeries = scenario === 'ssp245' ? ssp245 : ssp585;
  const upper: Array<[number, number]> = [
    lastObs,
    ...activeSeries.map((p): [number, number] => [p.decade, p.tempAnom + p.spread * 0.5]),
  ];
  const lower: Array<[number, number]> = [
    lastObs,
    ...activeSeries.map((p): [number, number] => [p.decade, p.tempAnom - p.spread * 0.5]),
  ].reverse();
  const conePath = `${toPath(upper)} ${lower
    .map(([x, y]) => `L${xOf(x).toFixed(1)},${yOf(y).toFixed(1)}`)
    .join(' ')} Z`;

  const activePt = activeSeries.find((p) => p.decade === decade);

  return (
    <div className="season-outlook-box">
      <div className="season-period-meta">
        <strong>{ct('trajectoryTitle')}</strong>
        <span>{ct('vsBaseline')}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={ct('trajectoryTitle')}>
        <line
          x1={padL}
          x2={W - padR}
          y1={yOf(0)}
          y2={yOf(0)}
          stroke="currentColor"
          strokeOpacity={0.22}
          strokeDasharray="3 3"
        />
        {[0, Math.round(maxY / 2), Math.round(maxY)].map((v) => (
          <text
            key={v}
            x={padL - 4}
            y={yOf(v) + 3}
            textAnchor="end"
            fontSize="9"
            fill="currentColor"
            opacity={0.6}
          >
            {v === 0 ? '0°' : fmtDelta(v, unit).replace('.0', '')}
          </text>
        ))}
        <path d={conePath} fill={scenario === 'ssp585' ? '#ef4444' : '#f59e0b'} fillOpacity={0.18} />
        <path d={toPath(obsPts)} fill="none" stroke="#94a3b8" strokeWidth={1.6} />
        <path
          d={toPath(p245)}
          fill="none"
          stroke="#f59e0b"
          strokeWidth={scenario === 'ssp245' ? 2.4 : 1.3}
          strokeOpacity={scenario === 'ssp245' ? 1 : 0.45}
        />
        <path
          d={toPath(p585)}
          fill="none"
          stroke="#ef4444"
          strokeWidth={scenario === 'ssp585' ? 2.4 : 1.3}
          strokeOpacity={scenario === 'ssp585' ? 1 : 0.45}
        />
        {activePt && (
          <circle
            cx={xOf(activePt.decade)}
            cy={yOf(activePt.tempAnom)}
            r={4.2}
            fill={scenario === 'ssp585' ? '#ef4444' : '#f59e0b'}
            stroke="#ffffff"
            strokeWidth={1.5}
          />
        )}
        {[1960, 2000, ...DECADES].map((yr) => (
          <text
            key={yr}
            x={xOf(yr)}
            y={H - 4}
            textAnchor="middle"
            fontSize="9"
            fill="currentColor"
            opacity={yr === decade ? 1 : 0.55}
            fontWeight={yr === decade ? 700 : 400}
          >
            {yr}
          </text>
        ))}
      </svg>
    </div>
  );
}

export function ClimatePlaceCard({
  place,
  manifest,
  summary,
  analog,
  stripes,
  scenario,
  decade,
  unit,
  saved,
  showAnalogLink,
  loading,
  onSelectDecade,
  onToggleSave,
  onToggleAnalogLink,
  onJumpAnalog,
  onClose,
}: ClimatePlaceCardProps) {
  const [showTrajectory, setShowTrajectory] = useState(false);
  const [showExtremes, setShowExtremes] = useState(false);

  const a = summary?.active;
  const loAnom = a ? a.tempAnom - a.spread * 0.5 : NaN;
  const hiAnom = a ? a.tempAnom + a.spread * 0.5 : NaN;
  const futTemp = summary && a ? summary.baselineTemp + a.tempAnom : NaN;
  const futHot = summary && a ? Math.max(0, Math.round(summary.baselineHotDays + a.hotDaysDiff)) : 0;
  const futFrost = summary && a ? Math.max(0, Math.round(summary.baselineFrostDays + a.frostDaysDiff)) : 0;

  const coordHash = `#${place.lat.toFixed(2)},${place.lon.toFixed(2)}`;
  const activeSeries = summary?.trajectory[scenario] ?? [];

  return (
    <aside className="season-card" aria-label={place.label}>
      <div className="season-card-head">
        <div>
          <h2>{place.label}</h2>
          <div className="season-card-sub">
            {place.subtitle ? `${place.subtitle} · ` : ''}
            {formatCoords(place.lat, place.lon)}
          </div>
        </div>
        <div className="season-card-btns">
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleSave}
            aria-label={ct('savedPlaces')}
            aria-pressed={saved}
          >
            <Icon name="star" size={18} filled={saved} />
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={ct('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>
      </div>

      <div className="season-chips" role="tablist">
        {DECADES.map((d) => {
          const pt = activeSeries.find((p) => p.decade === d);
          const tint = pt && Number.isFinite(pt.tempAnom) ? stripeColor(pt.tempAnom) : undefined;
          const active = d === decade;
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={active}
              className={`season-chip ${active ? 'active' : ''}`}
              style={tint ? { background: tint, color: '#fff', borderColor: tint } : undefined}
              onClick={() => onSelectDecade(d)}
            >
              {ct('decadeLabel', { decade: d })}
            </button>
          );
        })}
      </div>

      {loading || !summary || !a ? (
        <p className="season-note">{ct('loading')}</p>
      ) : (
        <>
          <div className="season-outlook-box">
            <div className="season-period-meta">
              <strong>{ct('decadeLabel', { decade })}</strong>
              <span>
                {ct('decadeWindow', { start: decade - 9, end: decade + 10 })} ·{' '}
                {scenario === 'ssp245' ? ct('ssp245Short') : ct('ssp585Short')}
              </span>
            </div>

            <div className="season-outlook-row">
              <div className="season-outlook-text">
                <span>{ct('layerTemp')}</span>
                <strong>
                  {fmtDelta(a.tempAnom, unit)} ({ct('usualTemp', { temp: fmtTemp(summary.baselineTemp, unit) })} →{' '}
                  {fmtTemp(futTemp, unit)})
                </strong>
              </div>
            </div>

            <div className="season-outlook-row">
              <div className="season-outlook-text">
                <span>{ct('layerPrecip')}</span>
                <strong>
                  {fmtSignedInt(a.precipPct)}% ({Math.round(summary.baselinePrecip)} mm/yr)
                </strong>
              </div>
            </div>

            <div className="season-badge-row">
              <span className="season-source-line">
                {ct('modelRange', { lo: fmtDelta(loAnom, unit), hi: fmtDelta(hiAnom, unit) })}
                {manifest ? ` · ${manifest.models.length}m CMIP6` : ''}
              </span>
            </div>

            {(() => {
              const p245 = summary.trajectory.ssp245.find((p) => p.decade === decade)?.tempAnom;
              const p585 = summary.trajectory.ssp585.find((p) => p.decade === decade)?.tempAnom;
              const savedC = p245 !== undefined && p585 !== undefined ? p585 - p245 : NaN;
              const local2090 = summary.trajectory.ssp245[summary.trajectory.ssp245.length - 1]?.tempAnom ?? 2.0;
              const global2090 = stripes?.projectedGlobal?.ssp245?.['2090'] ?? 2.05;
              const localScale = Math.max(0.5, Math.min(2.2, local2090 / Math.max(global2090, 0.5)));
              const localHist = (stripes?.globalAnom ?? []).filter((_, i) => i % 2 === 0).map((v) => v * localScale);
              const futBars = (summary.trajectory[scenario] ?? []).flatMap((p) => [p.tempAnom, p.tempAnom]);
              const allBars = [...localHist, ...futBars];
              return (
                <>
                  {allBars.length > 0 && (
                    <div className="climate-stripes" style={{ height: 18, marginTop: 4 }} title="Local warming stripes (1950–2100)">
                      {allBars.map((v, i) => (
                        <div key={i} className="climate-stripe-bar" style={{ background: stripeColor(v) }} />
                      ))}
                    </div>
                  )}
                  {Number.isFinite(savedC) && savedC > 0.1 && (
                    <div className="season-source-line" style={{ marginTop: 4 }}>
                      SSP2-4.5 vs SSP5-8.5: saves {fmtDelta(savedC, unit).replace('+', '')} by the {decade}s
                    </div>
                  )}
                </>
              );
            })()}
          </div>

          {analog && (
            <div className="climate-analog-box">
              <div className="climate-analog-header">
                <span>{ct('analogHeader')}</span>
                <span>{ct('analogMeta', { pct: analog.similarityPct, km: analog.distanceKm })}</span>
              </div>
              <div className="climate-analog-sentence">
                {ct('analogSentence', { decade, city: analog.name })}
              </div>
              <div className="climate-analog-actions">
                <button type="button" className="season-pill-btn" onClick={onToggleAnalogLink}>
                  {showAnalogLink ? ct('analogHideOnMap') : ct('analogShowOnMap')}
                </button>
                <button type="button" className="season-pill-btn" onClick={() => onJumpAnalog(analog)}>
                  {ct('analogJump', { city: analog.name })}
                </button>
              </div>
            </div>
          )}

          <div className="season-card-toggles">
            <button
              type="button"
              className={`season-timeline-toggle ${showTrajectory ? 'active' : ''}`}
              onClick={() => setShowTrajectory((v) => !v)}
            >
              {ct('trajectoryTitle')}
            </button>
            <button
              type="button"
              className={`season-timeline-toggle ${showExtremes ? 'active' : ''}`}
              onClick={() => setShowExtremes((v) => !v)}
            >
              {ct('thresholdsTitle')}
            </button>
          </div>

          {showTrajectory && (
            <TrajectoryChart
              summary={summary}
              stripes={stripes}
              scenario={scenario}
              decade={decade}
              unit={unit}
            />
          )}

          {showExtremes && (
            <>
              <div className="climate-metrics-grid">
                <div className="climate-metric-tile">
                  <span>{ct('hotDaysLabel')}</span>
                  <strong>{ct('daysPerYear', { n: fmtSignedInt(a.hotDaysDiff) })}</strong>
                  <small>
                    {ct('nowToFuture', { now: Math.round(summary.baselineHotDays), fut: futHot })}
                  </small>
                </div>
                <div className="climate-metric-tile">
                  <span>{ct('frostDaysLabel')}</span>
                  <strong>{ct('daysPerYear', { n: fmtSignedInt(a.frostDaysDiff) })}</strong>
                  <small>
                    {ct('nowToFuture', { now: Math.round(summary.baselineFrostDays), fut: futFrost })}
                  </small>
                </div>
                <div className="climate-metric-tile">
                  <span>{ct('summerWinterLabel')}</span>
                  <strong>
                    {fmtDelta(a.summerAnom, unit)} / {fmtDelta(a.winterAnom, unit)}
                  </strong>
                  <small>{ct('vsBaseline')}</small>
                </div>
                <div className="climate-metric-tile">
                  <span>{ct('dryDaysLabel')}</span>
                  <strong>{ct('daysPerYear', { n: fmtSignedInt(a.dryDaysDiff) })}</strong>
                  <small>{ct('vsBaseline')}</small>
                </div>
              </div>

              <div className="climate-sister-links">
                <a className="climate-sister-link" href={`${WEATHER_APP_URL}/${coordHash}`} target="_blank" rel="noreferrer">
                  <span>{ct('openWeather')}</span>
                  <Icon name="chevron" size={16} />
                </a>
                <a className="climate-sister-link" href={`${SEASON_APP_URL}/${coordHash}`} target="_blank" rel="noreferrer">
                  <span>{ct('openSeason')}</span>
                  <Icon name="chevron" size={16} />
                </a>
              </div>
            </>
          )}
        </>
      )}
    </aside>
  );
}
