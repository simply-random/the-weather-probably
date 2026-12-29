import { t } from '../i18n';
import { FRONT_COLOURS, FRONT_SHAPES } from '../map/frontIcons';
import type { FrontKind } from '../weather/fronts';

const KINDS: FrontKind[] = ['cold', 'warm', 'stationary', 'occluded'];

/** What the front symbols mean, and which moment they are for: charts are hours apart, unlike the forecast. */
export function FrontsKey({ status }: { status: string }) {
  return (
    <div className="weather-key fronts-key">
      <span className="key-status">{status}</span>
      {KINDS.map((kind) => {
        const { width, shapes } = FRONT_SHAPES[kind];
        const w = Math.max(width, 24);
        return (
          <span key={kind} className="weather-key-item">
            <svg width={w} height={20} viewBox={`${-w / 2} -10 ${w} 20`} aria-hidden="true">
              <rect x={-w / 2} y={-1.25} width={w} height={2.5} fill={kind === 'warm' ? FRONT_COLOURS.warm : kind === 'occluded' ? FRONT_COLOURS.occluded : FRONT_COLOURS.cold} />
              {kind === 'stationary' && <rect x={0} y={-1.25} width={w / 2} height={2.5} fill={FRONT_COLOURS.warm} />}
              {shapes.map((s) => (
                <path key={s.x} d={s.d} fill={s.colour} transform={`translate(${s.x} 0)${s.flip ? ' scale(1 -1)' : ''}`} />
              ))}
            </svg>
            {t(`front.${kind}`)}
          </span>
        );
      })}
    </div>
  );
}
