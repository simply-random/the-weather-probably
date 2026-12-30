import { useEffect, useState } from 'react';
import { Icon } from '../../src/components/Icon';
import type { EnsoPlumeData } from '../data/client';
import type { HistorySpan, HistoryWindow } from '../data/history';
import type {
  AoNaoData,
  EnsoStatusData,
  MjoData,
  PolarVortexData,
  SeaIceData,
  SignalHistoryData,
  SnowData,
  TeleconnectionsData,
} from '../data/signals';
import { formatSourceDate, SOURCE_URLS } from '../data/sources';
import { st } from '../i18n';
import { EnsoPlumeChart } from './EnsoPlumeChart';
import { MjoPhaseChart } from './MjoPhaseChart';
import { PolarVortexChart } from './PolarVortexChart';
import { SignalHistoryPanel } from './SignalHistoryPanel';

interface SeasonSignalsDrawerProps {
  open: boolean;
  ensoStatus: EnsoStatusData | null;
  ensoPlume: EnsoPlumeData | null;
  polarVortex: PolarVortexData | null;
  aoNao: AoNaoData | null;
  teleconnections: TeleconnectionsData | null;
  mjo: MjoData | null;
  seaIce: SeaIceData | null;
  snow: SnowData | null;
  signalHistory: SignalHistoryData | null;
  historyActive: boolean;
  historyMonth: number;
  historySpan: HistorySpan;
  historyWindow: HistoryWindow;
  historySelectedYear: number | null;
  analogYears: number[];
  onHistoryWindow: (w: HistoryWindow) => void;
  onPickHistoryYear: (year: number) => void;
  onOpenAnalogs: () => void;
  onClose: () => void;
}

export function SeasonSignalsDrawer({
  open,
  ensoStatus,
  ensoPlume,
  polarVortex,
  aoNao,
  teleconnections,
  mjo,
  seaIce,
  snow,
  signalHistory,
  historyActive,
  historyMonth,
  historySpan,
  historyWindow,
  historySelectedYear,
  analogYears,
  onHistoryWindow,
  onPickHistoryYear,
  onOpenAnalogs,
  onClose,
}: SeasonSignalsDrawerProps) {
  const [tab, setTab] = useState<'now' | 'history'>(historyActive ? 'history' : 'now');

  useEffect(() => {
    if (open) setTab(historyActive ? 'history' : 'now');
  }, [open, historyActive]);

  if (!open) return null;

  const fmtAnom = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} M km²`;

  return (
    <div className="drawer-backdrop">
      <aside className="drawer-sheet drawer-tall season-drawer" aria-label={st('signals')}>
        <div className="drawer-handle" />
        <div className="season-drawer-head">
          <h3>{st('signals')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={st('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="season-seg" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'now'}
            className={tab === 'now' ? 'active' : ''}
            onClick={() => setTab('now')}
          >
            Now
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            className={tab === 'history' ? 'active' : ''}
            onClick={() => setTab('history')}
          >
            {st('pastYears')}
          </button>
        </div>

        {tab === 'history' ? (
          <SignalHistoryPanel
            data={signalHistory}
            startMonth={historyMonth}
            span={historySpan}
            windowYears={historyWindow}
            selectedYear={historySelectedYear}
            analogYears={analogYears}
            onWindowYears={onHistoryWindow}
            onPickYear={onPickHistoryYear}
            onOpenAnalogs={onOpenAnalogs}
          />
        ) : (
          <>
        {/* ENSO Status */}
        {ensoStatus && (
          <div className="season-signal-card">
            <div className="season-signal-head">
              <strong>El Niño &amp; La Niña Status</strong>
              <span className="season-signal-badge">{ensoStatus.alertStatus}</span>
            </div>
            {ensoStatus.synopsis && <p className="season-note">{ensoStatus.synopsis}</p>}
            <div className="season-source-line">
              {ensoStatus.nino34Ssta !== null &&
                `Pacific warmth: ${ensoStatus.nino34Ssta >= 0 ? '+' : ''}${ensoStatus.nino34Ssta.toFixed(1)} °C`}
              {ensoStatus.oniAnom !== null &&
                ` · 3-month index (ONI): ${ensoStatus.oniAnom >= 0 ? '+' : ''}${ensoStatus.oniAnom.toFixed(1)} °C`}
            </div>
            <div className="season-source-line">
              <a className="season-source-link" href={SOURCE_URLS.cpc} target="_blank" rel="noreferrer">
                {ensoStatus.source || 'NOAA CPC'}
              </a>
              {formatSourceDate(ensoStatus.updated) && ` · ${formatSourceDate(ensoStatus.updated)}`}
            </div>
          </div>
        )}

        {/* ENSO Plume */}
        {ensoPlume && <EnsoPlumeChart data={ensoPlume} />}

        {/* Polar Vortex & SSW */}
        {polarVortex && <PolarVortexChart data={polarVortex} aoNao={aoNao} />}

        {/* MJO 8-phase wheel */}
        {mjo && <MjoPhaseChart data={mjo} />}

        {/* Other Big Weather Patterns: IOD, SAM (AAO), PNA, QBO */}
        {teleconnections && (
          <div className="season-signal-card">
            <div className="season-signal-head">
              <strong>Other Big Weather Patterns</strong>
            </div>
            {teleconnections.iod !== null && (
              <div className="season-pattern-row">
                <div className="season-outlook-text">
                  <span>Indian Ocean (IOD)</span>
                  <strong>
                    {teleconnections.iod >= 0.4 ? 'Positive' : teleconnections.iod <= -0.4 ? 'Negative' : 'Neutral'}{' '}
                    ({teleconnections.iod >= 0 ? '+' : ''}
                    {teleconnections.iod.toFixed(1)}°)
                  </strong>
                </div>
                <small className="season-source-line">Drives rain &amp; drought across Australia, E. Africa &amp; India</small>
              </div>
            )}
            {teleconnections.sam && (
              <div className="season-pattern-row">
                <div className="season-outlook-text">
                  <span>Southern Storm Track (SAM)</span>
                  <strong>
                    {teleconnections.sam.val >= 0.5
                      ? 'Shifted south'
                      : teleconnections.sam.val <= -0.5
                        ? 'Shifted north'
                        : 'Normal'}{' '}
                    ({teleconnections.sam.val >= 0 ? '+' : ''}
                    {teleconnections.sam.val.toFixed(1)})
                  </strong>
                </div>
                <small className="season-source-line">Steers storms across Australia, NZ &amp; southern S. America</small>
              </div>
            )}
            {teleconnections.pna && (
              <div className="season-pattern-row">
                <div className="season-outlook-text">
                  <span>West–East US Seesaw (PNA)</span>
                  <strong>
                    {teleconnections.pna.val >= 0.5
                      ? 'Warm West / Cool East'
                      : teleconnections.pna.val <= -0.5
                        ? 'Cool West / Warm East'
                        : 'Neutral'}{' '}
                    ({teleconnections.pna.val >= 0 ? '+' : ''}
                    {teleconnections.pna.val.toFixed(1)})
                  </strong>
                </div>
                <small className="season-source-line">North American 1–3 week jet-stream pattern</small>
              </div>
            )}
            {teleconnections.qbo30 !== null && (
              <div className="season-pattern-row">
                <div className="season-outlook-text">
                  <span>High Tropical Winds (QBO)</span>
                  <strong>
                    {teleconnections.qbo30 <= -2 ? 'Easterly' : teleconnections.qbo30 >= 2 ? 'Westerly' : 'Flipping'}{' '}
                    ({teleconnections.qbo30 >= 0 ? '+' : ''}
                    {Math.round(teleconnections.qbo30)} m/s)
                  </strong>
                </div>
                <small className="season-source-line">
                  Flips every ~14 months; easterly winds raise winter Polar Vortex breakdown odds
                </small>
              </div>
            )}
            <div className="season-source-line">
              <a className="season-source-link" href={SOURCE_URLS.cpc} target="_blank" rel="noreferrer">
                {teleconnections.source}
              </a>
              {formatSourceDate(teleconnections.updated) && ` · ${formatSourceDate(teleconnections.updated)}`}
            </div>
          </div>
        )}

        {/* Sea ice & snow extent */}
        {(seaIce || snow) && (
          <div className="season-signal-card">
            <div className="season-signal-head">
              <strong>Ice &amp; Snow</strong>
            </div>
            {seaIce && (
              <>
                <div className="season-outlook-text">
                  <span>Arctic sea ice</span>
                  <strong>
                    {seaIce.arctic.extentMkm2.toFixed(2)} M km² ({fmtAnom(seaIce.arctic.anomMkm2)})
                  </strong>
                </div>
                <div className="season-outlook-text">
                  <span>Antarctic sea ice</span>
                  <strong>
                    {seaIce.antarctic.extentMkm2.toFixed(2)} M km² ({fmtAnom(seaIce.antarctic.anomMkm2)})
                  </strong>
                </div>
              </>
            )}
            {snow && (
              <div className="season-outlook-text">
                <span>NH snow cover</span>
                <strong>{snow.nhSnowMkm2.toFixed(1)} M km²</strong>
              </div>
            )}
            <div className="season-source-line">
              {seaIce && (
                <a className="season-source-link" href={SOURCE_URLS.nsidc} target="_blank" rel="noreferrer">
                  {seaIce.source}
                </a>
              )}
              {seaIce && snow ? ' · ' : ''}
              {snow && (
                <a className="season-source-link" href={SOURCE_URLS.rutgers} target="_blank" rel="noreferrer">
                  {snow.source}
                </a>
              )}
            </div>
          </div>
        )}
          </>
        )}
      </aside>
    </div>
  );
}
