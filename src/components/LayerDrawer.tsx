import { useState } from 'react';
import { t, tOptional, type MessageKey } from '../i18n';
import { runAge } from '../weather/summary';
import { MODELS, extraModelOf, type WeatherManifest } from '../weather/types';
import { Icon, type IconName } from './Icon';

export interface WeatherLayerMeta {
  id:
    | 'temp2m' | 'feels' | 'dew2m' | 'precip' | 'wx' | 'radar' | 'rain' | 'snow' | 'snowdepth' | 'wind10m' | 'gust'
    | 'cloud' | 'solar' | 'visibility' | 'cape' | 'rh' | 'pressure'
    | 'wave' | 'swell' | 'waveperiod' | 'seatemp' | 'pm25' | 'pm10' | 'dust' | 'lightning' | 'hail' | 'smoke' | 'pop' | 'uv' | 'anomaly';
  icon: IconName;
  group: LayerGroup;
  /** Heights or periods to choose from, each a layer of its own. The first one a model has is shown at first. */
  variants?: 'height' | 'rain' | 'snow' | 'cloud';
  /** What it means, for layers whose name doesn't say. */
  note?: MessageKey;
}

export interface LayerVariant {
  id: string;
  label: string;
}

type LayerGroup = 'temp' | 'rain' | 'snow' | 'wind' | 'storm' | 'sky' | 'air' | 'sea' | 'particles';

const LAYER_GROUPS: Array<{ id: LayerGroup; icon: IconName }> = [
  { id: 'temp', icon: 'temperature' },
  { id: 'rain', icon: 'precipitation' },
  { id: 'snow', icon: 'snowflake' },
  { id: 'wind', icon: 'wind' },
  { id: 'storm', icon: 'storm' },
  { id: 'sky', icon: 'cloud' },
  { id: 'air', icon: 'humidity' },
  { id: 'sea', icon: 'wave' },
  { id: 'particles', icon: 'particles' },
];

export const WEATHER_LAYERS: WeatherLayerMeta[] = [
  { id: 'temp2m', icon: 'temperature', group: 'temp' },
  { id: 'feels', icon: 'feels', group: 'temp' },
  { id: 'dew2m', icon: 'dew-point', group: 'temp' },
  { id: 'anomaly', icon: 'unusual', group: 'temp', note: 'anomalyNote' },
  { id: 'precip', icon: 'precipitation', group: 'rain' },
  { id: 'pop', icon: 'umbrella', group: 'rain', note: 'popNote' },
  { id: 'wx', icon: 'weather', group: 'rain' },
  { id: 'radar', icon: 'radar', group: 'rain' },
  { id: 'rain', icon: 'rain-total', group: 'rain', variants: 'rain' },
  { id: 'snowdepth', icon: 'snow-depth', group: 'snow' },
  { id: 'snow', icon: 'snowflake', group: 'snow', variants: 'snow' },
  { id: 'wind10m', icon: 'wind', group: 'wind', variants: 'height' },
  { id: 'gust', icon: 'gust', group: 'wind' },
  { id: 'cape', icon: 'storm', group: 'storm', note: 'capeNote' },
  { id: 'lightning', icon: 'lightning', group: 'storm', note: 'lightningNote' },
  { id: 'hail', icon: 'hail', group: 'storm', note: 'hailNote' },
  { id: 'cloud', icon: 'cloud', group: 'sky', variants: 'cloud' },
  { id: 'solar', icon: 'sun', group: 'sky' },
  { id: 'uv', icon: 'glasses', group: 'sky', note: 'uvNote' },
  { id: 'visibility', icon: 'visibility', group: 'sky' },
  { id: 'rh', icon: 'humidity', group: 'air' },
  { id: 'pressure', icon: 'pressure', group: 'air' },
  { id: 'wave', icon: 'wave', group: 'sea', note: 'seaNote' },
  { id: 'swell', icon: 'swell', group: 'sea' },
  { id: 'waveperiod', icon: 'period', group: 'sea' },
  { id: 'seatemp', icon: 'temperature', group: 'sea' },
  { id: 'pm25', icon: 'particles', group: 'particles', note: 'particlesNote' },
  { id: 'pm10', icon: 'particles', group: 'particles' },
  { id: 'dust', icon: 'wind', group: 'particles' },
  { id: 'smoke', icon: 'smoke', group: 'particles', note: 'smokeNote' },
];

/** A layer's heights or periods, in the order they are listed. */
export function variantsOf(meta: WeatherLayerMeta): LayerVariant[] {
  if (!meta.variants) return [];
  if (meta.variants === 'height') return [10, 80, 100].map((m) => ({ id: `wind${m}m`, label: `${m} m` }));
  if (meta.variants === 'cloud') {
    return [
      { id: 'cloud', label: t('cloud.all') },
      { id: 'lowcloud', label: t('cloud.low') },
      { id: 'midcloud', label: t('cloud.mid') },
      { id: 'highcloud', label: t('cloud.high') },
    ];
  }
  return [
    ...[3, 24].map((n) => ({ id: `${meta.variants}${n}`, label: t('hoursShort', { n }) })),
    { id: `${meta.variants}total`, label: t('allHours') },
  ];
}

export function variantTitle(meta: WeatherLayerMeta): string {
  return t(meta.variants === 'height' ? 'windAltitude' : meta.variants === 'cloud' ? 'cloudHeight' : 'period');
}

/** Everything a menu entry can put on the map, the one to start with first. */
function layerIds(meta: WeatherLayerMeta): string[] {
  if (!meta.variants) return [meta.id];
  if (meta.variants === 'height' || meta.variants === 'cloud') return variantsOf(meta).map((v) => v.id);
  return [`${meta.variants}24`, `${meta.variants}total`, `${meta.variants}3`];
}

/** The layer in the menu that stands for the one on the map. */
export function layerMetaOf(layer: string): WeatherLayerMeta {
  return WEATHER_LAYERS.find((l) => layerIds(l).includes(layer)) ?? WEATHER_LAYERS[0];
}

/** What to show when a run doesn't have `layer`: another height or period of it, or else temperature. */
export function closestLayer(layer: string, manifest: WeatherManifest): string {
  return layerIds(layerMetaOf(layer)).find((id) => manifest.layers[id]) ?? 'temp2m';
}

/** Name of a layer, with its height (above the usual 10 m) or period. */
export function layerName(layer: string): string {
  const own = tOptional(`layer.${layer}`);
  if (own) return own;
  const meta = layerMetaOf(layer);
  const name = t(`layer.${meta.id}`);
  const label = layer.endsWith('total') ? t('sinceStart') : variantsOf(meta).find((v) => v.id === layer)?.label;
  return `${name}, ${label}`;
}

interface LayerDrawerProps {
  layer: string;
  liveRadar: boolean;
  /** The weather model's run, also while a layer from another data set is on the map. */
  manifest: WeatherManifest | null;
  runs: Record<string, WeatherManifest>;
  /** Runs Auto can turn to for layers the one on the map lacks; empty when the user picked the model. */
  autoRuns: WeatherManifest[];
  /** Keep the menu open after a choice, where it doesn't cover the map. */
  stayOpen: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
}

/** Layers by category. Shown only while open, so it always opens on the category of the current layer. */
export function LayerDrawer({ layer, liveRadar, manifest, runs, autoRuns, stayOpen, onSelect, onClose }: LayerDrawerProps) {
  const current = layerMetaOf(layer);
  const [group, setGroup] = useState(current.group);
  const missing = (id: string) => {
    const extra = extraModelOf(id);
    return extra ? !runs[extra]?.layers[id] : Boolean(manifest && !manifest.layers[id]);
  };
  const modelsWith = (id: string) => MODELS.filter((m) => runs[m.id]?.layers[id]).map((m) => m.label);
  const onlyIn = (id: string) =>
    missing(id) && modelsWith(id).length > 0 && <small>{t('onlyIn', { models: modelsWith(id).join(', ') })}</small>;
  /** Not worth listing when no model has it. */
  const known = (id: string) => !missing(id) || modelsWith(id).length > 0;
  const listed = WEATHER_LAYERS.filter((l) => layerIds(l).some(known));
  /** Heights and periods the model on the map has. A lone one is no choice, so it isn't shown. */
  const choices = listed
    .filter((l) => l.group === group && l.variants)
    .map((meta) => ({ meta, variants: variantsOf(meta).filter((v) => !missing(v.id)) }))
    .filter(({ variants }) => variants.length > 1);
  const choose = (id: string) => {
    onSelect(id);
    if (!stayOpen) onClose();
  };

  return (
    <div className="drawer-backdrop">
      <div className="drawer-sheet">
        <div className="drawer-handle" />
        <div className="drawer-header">
          <strong>{t('layers')}</strong>
          <button type="button" className="close-btn" onClick={onClose} aria-label={t('close')}>
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="layer-menu">
          <div className="layer-groups">
            {LAYER_GROUPS.filter((g) => listed.some((l) => l.group === g.id)).map((g) => (
              <button
                key={g.id}
                type="button"
                className={`layer-group ${g.id === group ? 'layer-group-open' : ''}`}
                aria-pressed={g.id === group}
                onClick={(e) => {
                  setGroup(g.id);
                  e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
                }}
              >
                <Icon name={g.icon} size={16} />
                <span>{t(`group.${g.id}`)}</span>
              </button>
            ))}
          </div>

          <div className="layer-grid">
            {listed.filter((l) => l.group === group).map((item) => {
              const isActive = !liveRadar && item === current;
              const first =
                layerIds(item).find((id) => !missing(id)) ?? layerIds(item).find((id) => autoRuns.some((r) => r.layers[id]));
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`layer-card ${isActive ? 'layer-card-active' : ''}`}
                  aria-pressed={isActive}
                  disabled={!first}
                  onClick={() => choose(item === current ? layer : first!)}
                >
                  <Icon name={item.icon} size={24} />
                  <span className="lc-label">
                    {t(`layer.${item.id}`)}
                    {!first && onlyIn(layerIds(item)[0])}
                  </span>
                </button>
              );
            })}
            {choices.map(({ meta, variants }) => (
              <div key={meta.id} className="layer-variants">
                <span>{meta.variants === 'rain' || meta.variants === 'snow' ? t(`layer.${meta.id}`) : variantTitle(meta)}</span>
                <div className="seg-group">
                  {variants.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      className={`seg-btn ${!liveRadar && layer === v.id ? 'seg-active' : ''}`}
                      aria-pressed={!liveRadar && layer === v.id}
                      onClick={() => choose(v.id)}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {listed.filter((l) => l.group === group && l.note).map((l) => (
              <p key={l.id} className="layer-note">{t(l.note!)}</p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ModelDrawerProps {
  open: boolean;
  model: string;
  /** The app chose `model`. */
  auto: boolean;
  runs: Record<string, WeatherManifest>;
  nowMs: number;
  /** null: Auto. */
  onSelect: (id: string | null) => void;
  onClose: () => void;
}

const MODEL_GUIDE: Array<{ id: string; spec: MessageKey; pro: MessageKey; con: MessageKey }> = [
  { id: 'hrrr', spec: 'guide.hrrr.spec', pro: 'guide.hrrr.pro', con: 'guide.hrrr.con' },
  { id: 'nbm', spec: 'guide.nbm.spec', pro: 'guide.nbm.pro', con: 'guide.nbm.con' },
  { id: 'hrdps', spec: 'guide.hrdps.spec', pro: 'guide.hrdps.pro', con: 'guide.hrdps.con' },
  { id: 'icon', spec: 'guide.icon.spec', pro: 'guide.icon.pro', con: 'guide.icon.con' },
  { id: 'gfs', spec: 'guide.gfs.spec', pro: 'guide.gfs.pro', con: 'guide.gfs.con' },
  { id: 'ecmwf', spec: 'guide.ecmwf.spec', pro: 'guide.ecmwf.pro', con: 'guide.ecmwf.con' },
  { id: 'aifs', spec: 'guide.aifs.spec', pro: 'guide.aifs.pro', con: 'guide.aifs.con' },
];

export function ModelDrawer({ open, model, auto, runs, nowMs, onSelect, onClose }: ModelDrawerProps) {
  if (!open) return null;
  const visibleModels = MODELS.filter((m) => runs[m.id] || m.id === model);
  return (
    <div className="drawer-backdrop">
      <div className="drawer-sheet">
        <div className="drawer-handle" />
        <div className="drawer-header">
          <strong>{t('forecastModel')}</strong>
          <button type="button" className="close-btn" onClick={onClose} aria-label={t('close')}>
            <Icon name="close" size={16} />
          </button>
        </div>
        <div className="model-list">
          <button
            type="button"
            className={`model-row ${auto ? 'model-row-active' : ''}`}
            aria-pressed={auto}
            onClick={() => {
              onSelect(null);
              onClose();
            }}
          >
            <div>
              <strong>{t('auto')}</strong>
              <span>{t('autoNote')}</span>
            </div>
            {auto && <small>{MODELS.find((m) => m.id === model)?.label}</small>}
          </button>
          {visibleModels.map((m) => {
            const run = runs[m.id];
            const isCurrent = !auto && m.id === model;
            return (
              <button
                key={m.id}
                type="button"
                className={`model-row ${isCurrent ? 'model-row-active' : ''}`}
                aria-pressed={isCurrent}
                onClick={() => {
                  onSelect(m.id);
                  onClose();
                }}
              >
                <div>
                  <strong>{m.label}</strong>
                  <span>{m.km} km · {t(m.area)}{m.about && ` · ${t(m.about)}`}</span>
                </div>
                <small>
                  {run ? (
                    <>
                      <span>{t('daysAhead', { n: Math.round(run.steps[run.steps.length - 1] / 24) || 1 })}</span>
                      <span>{runAge(run, nowMs).text}</span>
                    </>
                  ) : '—'}
                </small>
              </button>
            );
          })}
          <details className="setting-section model-guide">
            <summary>
              {t('modelGuide')}
              <Icon name="chevron" size={16} />
            </summary>
            <div className="setting-section-body model-guide-list">
              {MODEL_GUIDE.map((g) => {
                const m = MODELS.find((item) => item.id === g.id);
                if (!m) return null;
                return (
                  <div key={g.id} className="model-guide-item">
                    <div className="model-guide-head">
                      <strong>{m.label}</strong>
                      <span>{m.km} km · {t(m.area)} · {t(g.spec)}</span>
                    </div>
                    <p className="model-guide-pro">+ {t(g.pro)}</p>
                    <p className="model-guide-con">− {t(g.con)}</p>
                  </div>
                );
              })}
              <p className="model-guide-note">{t('modelGuideNote')}</p>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
