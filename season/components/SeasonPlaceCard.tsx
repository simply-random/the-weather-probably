import { useState } from 'react';
import { Icon } from '../../src/components/Icon';
import { formatCoords } from '../../src/i18n';
import type { Place } from '../../src/weather/home';
import type { TempUnit } from '../../src/weather/units';
import {
  formatAnomaly,
  summarizeTercile,
  type LongrangeManifest,
  type PlacePeriodOutlooks,
  type TercileOutlook,
} from '../data/client';
import { DROUGHT_NAMES } from '../data/context';
import type { RiskTrajectory } from '../data/briefing';
import type { HistoryManifest, HistorySpan, HistoryWindow, PlaceHistory } from '../data/history';
import { chipTint } from '../data/ramps';
import { skillSentence } from '../data/skill';
import type { VerificationPeriod } from '../data/verification';
import { regionIdForCoords } from '../data/verification';
import { st } from '../i18n';
import { PERIODS, WEATHER_APP_URL, type SeasonVar } from '../types';
import { PastYearsChart } from './PastYearsChart';

interface SeasonPlaceCardProps {
  place: Place;
  saved: boolean;
  variable: SeasonVar;
  tempUnit: TempUnit;
  periodIndex: number;
  manifest: LongrangeManifest | null;
  outlooks: PlacePeriodOutlooks | null;
  skillRpss: number | null;
  usualTemp: string | null;
  modelAgreement: 'agree' | 'split' | null;
  droughtLevel: number | null;
  ensoHint: string | null;
  vortexHint: string | null;
  briefing: string | null;
  riskTrajectory: RiskTrajectory | null;
  analogYears: number[];
  verification: VerificationPeriod | null;
  history: PlaceHistory | null;
  historyManifest: HistoryManifest | null;
  historyActive: boolean;
  historyMonth: number;
  historySpan: HistorySpan;
  historyWindow: HistoryWindow;
  historySelectedYear: number | null;
  onHistoryWindow: (w: HistoryWindow) => void;
  onPickHistoryYear: (year: number) => void;
  onSelectPeriod: (i: number) => void;
  onToggleSave: () => void;
  onClose: () => void;
}

function shortWord(variable: SeasonVar, o: TercileOutlook): string {
  const s = summarizeTercile(o);
  if (s.category === 'equal') return '—';
  if (s.category === 'near') return `${st('nearUsual')} ${s.prob}%`;
  const word =
    variable === 'temp'
      ? s.category === 'above'
        ? st('warmer')
        : st('colder')
      : s.category === 'above'
        ? st('wetter')
        : st('drier');
  return `${word} ${s.prob}%`;
}

function renderOutlookLine(
  label: string,
  variable: SeasonVar,
  outlook: TercileOutlook,
  tempUnit: TempUnit,
  usualTemp?: string | null,
) {
  const s = summarizeTercile(outlook);
  const anomStr = formatAnomaly(variable, s.anom, tempUnit);
  const usualSuffix = variable === 'temp' && usualTemp ? ` · ${st('usualTemp', { val: usualTemp })}` : '';
  let headline: string;
  if (s.category === 'equal') {
    headline = usualTemp && variable === 'temp' ? `${st('equalChances')} (${st('usualTemp', { val: usualTemp })})` : st('equalChances');
  } else if (s.category === 'near') {
    headline = `${st('nearUsual')} (${s.prob}%${usualSuffix})`;
  } else {
    const word =
      variable === 'temp'
        ? s.category === 'above'
          ? st('warmer')
          : st('colder')
        : s.category === 'above'
          ? st('wetter')
          : st('drier');
    headline = `${word} (${s.prob}%, ${anomStr}${usualSuffix})`;
  }

  return (
    <div className="season-outlook-row">
      <div className="season-outlook-text">
        <span>{label}</span>
        <strong>{headline}</strong>
      </div>
      <div className="season-tercile-bar" aria-label={`${outlook.pBelow}% / ${outlook.pNear}% / ${outlook.pAbove}%`}>
        <div className={`season-tb-below ${variable}`} style={{ width: `${outlook.pBelow}%` }} title={`${outlook.pBelow}%`} />
        <div className="season-tb-near" style={{ width: `${outlook.pNear}%` }} title={`${outlook.pNear}%`} />
        <div className={`season-tb-above ${variable}`} style={{ width: `${outlook.pAbove}%` }} title={`${outlook.pAbove}%`} />
      </div>
    </div>
  );
}

export function SeasonPlaceCard({
  place,
  saved,
  variable,
  tempUnit,
  periodIndex,
  manifest,
  outlooks,
  skillRpss,
  usualTemp,
  modelAgreement,
  droughtLevel,
  ensoHint,
  vortexHint,
  briefing,
  riskTrajectory,
  analogYears,
  verification,
  history,
  historyManifest,
  historyActive,
  historyMonth,
  historySpan,
  historyWindow,
  historySelectedYear,
  onHistoryWindow,
  onPickHistoryYear,
  onSelectPeriod,
  onToggleSave,
  onClose,
}: SeasonPlaceCardProps) {
  const [showTimeline, setShowTimeline] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const historyVisible = showHistory || historyActive;
  const period = PERIODS[periodIndex] ?? PERIODS[0];
  const weatherHref = `${WEATHER_APP_URL}/#lat=${place.lat.toFixed(3)}&lon=${place.lon.toFixed(3)}`;
  const periodOutlook = outlooks?.[period.id];
  const periodMeta = manifest?.periods.find((p) => p.id === period.id);

  return (
    <aside className="season-card">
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
            aria-label={saved ? st('removePlace') : st('savePlace')}
            title={saved ? st('removePlace') : st('savePlace')}
          >
            <Icon name="star" size={18} filled={saved} />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={st('close')}
            title={st('close')}
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      </div>

      <div className="season-chips" role="tablist">
        {PERIODS.map((p, i) => {
          const o = outlooks?.[p.id]?.[variable];
          const tint = o ? chipTint(variable, o.pBelow, o.pAbove) : undefined;
          return (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={i === periodIndex}
              className={`season-chip ${i === periodIndex ? 'active' : ''}`}
              style={tint ? { background: tint, color: '#fff', borderColor: tint } : undefined}
              onClick={() => onSelectPeriod(i)}
            >
              {p.shortLabel}
            </button>
          );
        })}
      </div>

      {periodOutlook ? (
        <div className="season-outlook-box">
          <div className="season-period-meta">
            <strong>{period.label()}</strong>
            {periodMeta && <span>{periodMeta.label ?? `${periodMeta.start} – ${periodMeta.end}`}</span>}
          </div>
          {renderOutlookLine(st('varTemp'), 'temp', periodOutlook.temp, tempUnit, usualTemp)}
          {renderOutlookLine(st('varPrecip'), 'precip', periodOutlook.precip, tempUnit)}
          <div className="season-badge-row">
            {manifest && (
              <span className="season-source-line">
                {manifest.label ?? `${manifest.model.toUpperCase()} ${manifest.members}m`} · {manifest.run.slice(0, 8)}
              </span>
            )}
            {modelAgreement && (
              <span className={`season-mini-badge ${modelAgreement}`}>
                {modelAgreement === 'agree' ? st('modelsAgree') : st('modelsSplit')}
              </span>
            )}
          </div>
        </div>
      ) : (
        <p className="season-note">
          <strong>{period.label()}:</strong> {st('noDataYet')}
        </p>
      )}

      {briefing && <p className="season-briefing">{briefing}</p>}

      {riskTrajectory && (
        <div className={`season-risk-pill ${riskTrajectory.kind}`}>
          <strong>{riskTrajectory.title}</strong>
          <span>{riskTrajectory.detail}</span>
        </div>
      )}

      {droughtLevel !== null && (
        <div className="season-drought-pill">
          {st('droughtNow', { level: DROUGHT_NAMES[droughtLevel] ?? `D${droughtLevel}` })}
        </div>
      )}

      {ensoHint && <p className="season-note">{ensoHint}</p>}
      {vortexHint && <p className="season-note">{vortexHint}</p>}

      <div className="season-card-toggles">
        {outlooks && (
          <button
            type="button"
            className="season-timeline-toggle"
            onClick={() => setShowTimeline((v) => !v)}
          >
            {showTimeline ? st('hidePeriods') : st('allPeriods')}
          </button>
        )}
        <button
          type="button"
          className={`season-timeline-toggle ${historyVisible ? 'active' : ''}`}
          onClick={() => setShowHistory((v) => !v)}
        >
          {historyVisible ? st('hidePastYears') : st('pastYears')}
        </button>
      </div>

      {historyVisible && (
        <PastYearsChart
          history={history}
          manifest={historyManifest}
          variable={variable}
          tempUnit={tempUnit}
          startMonth={historyMonth}
          span={historySpan}
          windowYears={historyWindow}
          selectedYear={historySelectedYear}
          analogYears={analogYears}
          onWindowYears={onHistoryWindow}
          onPickYear={onPickHistoryYear}
        />
      )}

      {outlooks && showTimeline && (
        <div className="season-timeline">
          {PERIODS.map((p, i) => {
            const po = outlooks[p.id];
            if (!po) return null;
            return (
              <button
                key={p.id}
                type="button"
                className={`season-timeline-row ${i === periodIndex ? 'active' : ''}`}
                onClick={() => onSelectPeriod(i)}
              >
                <strong>{p.shortLabel}</strong>
                <span>{shortWord('temp', po.temp)}</span>
                <span>{shortWord('precip', po.precip)}</span>
              </button>
            );
          })}
        </div>
      )}

      <p className="season-note">
        <strong>{st('howSure')}:</strong>{' '}
        {skillRpss !== null && Number.isFinite(skillRpss) ? skillSentence(skillRpss) : st('howSureFallback')}
        {verification && (() => {
          const rid = regionIdForCoords(place.lat, place.lon);
          const ts = verification.temp[rid] ?? verification.temp.global;
          const ps = verification.precip[rid] ?? verification.precip.global;
          if (!ts && !ps) return null;
          return (
            <>
              {' '}
              Last check ({verification.ym}, {(ts ?? ps).label}):{' '}
              {ts ? `Temp ${ts.hitPct}% right` : ''}
              {ts && ps ? ' · ' : ''}
              {ps ? `Rain & snow ${ps.hitPct}% right` : ''}.
            </>
          );
        })()}
      </p>

      <a className="season-link" href={weatherHref} target="_blank" rel="noreferrer">
        {st('days1to10')} →
      </a>
    </aside>
  );
}
