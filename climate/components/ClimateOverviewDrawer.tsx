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
    <section className="season-drawer season-signals-drawer" role="dialog" aria-label={ct('globalOverviewTitle')}>
      <div className="season-drawer-head">
        <strong>{ct('globalOverviewTitle')}</strong>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={ct('close')}>
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className="season-drawer-body">
        {stripes && (
          <div className="climate-chart-box" style={{ marginTop: 0 }}>
            <div className="climate-chart-title">
              <span>{ct('warmingStripes')}</span>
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

        <div className="climate-chart-box">
          <div className="climate-chart-title">
            <span>{ct('scenario')}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              type="button"
              className={`season-layer-btn ${scenario === 'ssp245' ? 'active' : ''}`}
              style={{ flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', gap: 4 }}
              onClick={() => onScenario('ssp245')}
            >
              <strong>{ct('ssp245Name')}</strong>
              <small style={{ opacity: 0.85, fontWeight: 400 }}>{ct('ssp245Desc')}</small>
            </button>
            <button
              type="button"
              className={`season-layer-btn ${scenario === 'ssp585' ? 'active' : ''}`}
              style={{ flexDirection: 'column', alignItems: 'flex-start', textAlign: 'left', gap: 4 }}
              onClick={() => onScenario('ssp585')}
            >
              <strong>{ct('ssp585Name')}</strong>
              <small style={{ opacity: 0.85, fontWeight: 400 }}>{ct('ssp585Desc')}</small>
            </button>
          </div>
        </div>

        {manifest && (
          <div className="climate-chart-box">
            <div className="climate-chart-title">
              <span>{ct('ensembleModels', { count: manifest.models.length })}</span>
              <span>{manifest.baseline}</span>
            </div>
            <p className="season-muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.45 }}>
              {manifest.models.join(' · ')}
            </p>
          </div>
        )}

        <div className="climate-chart-box">
          <div className="climate-chart-title">
            <span>{ct('dataSources')}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {CLIMATE_SOURCES.map((s) => (
              <a
                key={s.id}
                href={s.url}
                target="_blank"
                rel="noreferrer"
                className="climate-sister-link"
                style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}
              >
                <strong>{s.name}</strong>
                <small style={{ color: 'var(--muted)', fontWeight: 400 }}>
                  {s.agency} — {s.scope}
                </small>
              </a>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
