import { Icon } from '../../src/components/Icon';
import type { ClimateManifest, HistoryStripesData } from '../data/client';
import { stripeColor } from '../data/ramps';
import { CLIMATE_SOURCES } from '../data/sources';
import { ct } from '../i18n';
import type { ClimateScenario } from '../types';

interface ClimateOverviewDrawerProps {
  open: boolean;
  manifest: ClimateManifest | null;
  stripes: HistoryStripesData | null;
  scenario: ClimateScenario;
  onScenario: (sc: ClimateScenario) => void;
  onClose: () => void;
}

export function ClimateOverviewDrawer({
  open,
  manifest,
  stripes,
  scenario,
  onScenario,
  onClose,
}: ClimateOverviewDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop">
      <aside className="drawer-sheet drawer-tall season-drawer" aria-label={ct('globalOverviewTitle')}>
        <div className="drawer-handle" />
        <div className="season-drawer-head">
          <h3>{ct('globalOverviewTitle')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={ct('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="settings-scroll">
          {stripes && (
            <div className="season-outlook-box" style={{ marginBottom: 10 }}>
              <div className="season-period-meta">
                <strong>{ct('warmingStripes')}</strong>
                <span>
                  {stripes.years[0]}–{stripes.years[stripes.years.length - 1]}
                </span>
              </div>
              <div className="climate-stripes" role="img" aria-label={ct('warmingStripes')}>
                {stripes.globalAnom.map((anom, i) => (
                  <div
                    key={stripes.years[i]}
                    className="climate-stripe-bar"
                    style={{ background: stripeColor(anom) }}
                    title={`${stripes.years[i]}: ${anom >= 0 ? '+' : ''}${anom.toFixed(2)} °C`}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="season-field">
            <label>{ct('scenario')}</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                type="button"
                className={`season-layer-tile ${scenario === 'ssp245' ? 'active' : ''}`}
                onClick={() => onScenario('ssp245')}
              >
                <span className="season-layer-text">
                  <span>{ct('ssp245Name')}</span>
                  <small className="season-layer-src">{ct('ssp245Desc')}</small>
                </span>
              </button>
              <button
                type="button"
                className={`season-layer-tile ${scenario === 'ssp585' ? 'active' : ''}`}
                onClick={() => onScenario('ssp585')}
              >
                <span className="season-layer-text">
                  <span>{ct('ssp585Name')}</span>
                  <small className="season-layer-src">{ct('ssp585Desc')}</small>
                </span>
              </button>
            </div>
          </div>

          {manifest && (
            <div className="season-outlook-box" style={{ marginTop: 10 }}>
              <div className="season-period-meta">
                <strong>{ct('ensembleModels', { count: manifest.models.length })}</strong>
                <span>{manifest.baseline}</span>
              </div>
              <p className="season-note" style={{ margin: 0 }}>
                {manifest.models.join(' · ')}
              </p>
            </div>
          )}

          <div className="season-outlook-box" style={{ marginTop: 10 }}>
            <div className="season-period-meta">
              <strong>{ct('dataSources')}</strong>
            </div>
            {CLIMATE_SOURCES.map((s) => (
              <p key={s.id} className="season-note" style={{ margin: '4px 0 0' }}>
                <a className="season-source-link" href={s.url} target="_blank" rel="noreferrer">
                  {s.name}
                </a>{' '}
                ({s.agency}) — {s.scope}.
              </p>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
