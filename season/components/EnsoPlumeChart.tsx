import type { EnsoPlumeData } from '../data/client';

const W = 320;
const H = 160;
const PAD = { top: 14, right: 12, bottom: 26, left: 34 };

function ensoLabel(v: number): string {
  if (v >= 1.5) return 'Strong El Niño';
  if (v >= 0.5) return 'El Niño';
  if (v <= -1.5) return 'Strong La Niña';
  if (v <= -0.5) return 'La Niña';
  return 'ENSO-neutral';
}

export function EnsoPlumeChart({ data }: { data: EnsoPlumeData }) {
  const pts = data.points;
  if (!pts.length) return null;

  const yMin = Math.min(-2.0, ...pts.map((p) => p.p10)) - 0.2;
  const yMax = Math.max(2.0, ...pts.map((p) => p.p90)) + 0.2;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const xOf = (i: number) => PAD.left + (pts.length === 1 ? plotW / 2 : (i / (pts.length - 1)) * plotW);
  const yOf = (v: number) => PAD.top + ((yMax - v) / (yMax - yMin)) * plotH;

  const bandPath = (loKey: 'p10' | 'p25', hiKey: 'p90' | 'p75') => {
    const top = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p[hiKey]).toFixed(1)}`).join(' ');
    const bot = [...pts]
      .reverse()
      .map((p, j) => `L${xOf(pts.length - 1 - j).toFixed(1)},${yOf(p[loKey]).toFixed(1)}`)
      .join(' ');
    return `${top} ${bot} Z`;
  };

  const medianLine = pts
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.p50).toFixed(1)}`)
    .join(' ');

  const first = pts[0];
  const last = pts[pts.length - 1];
  const sign = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} °C`;

  return (
    <div className="season-signal-card">
      <div className="season-signal-head">
        <strong>ENSO (Niño 3.4)</strong>
        <span className="season-signal-badge">{ensoLabel(first.p50)}</span>
      </div>
      <p className="season-note">
        Next month: <strong>{sign(first.p50)}</strong> ({ensoLabel(first.p50)}) → {last.label}:{' '}
        <strong>{sign(last.p50)}</strong> ({ensoLabel(last.p50)}).
      </p>

      <svg viewBox={`0 0 ${W} ${H}`} className="season-plume-svg" role="img" aria-label="Niño 3.4 forecast plume">
        {/* El Niño (+0.5) and La Niña (-0.5) thresholds */}
        <line x1={PAD.left} x2={W - PAD.right} y1={yOf(0.5)} y2={yOf(0.5)} stroke="#ef4444" strokeDasharray="3 3" opacity="0.65" />
        <line x1={PAD.left} x2={W - PAD.right} y1={yOf(0)} y2={yOf(0)} stroke="currentColor" opacity="0.25" />
        <line x1={PAD.left} x2={W - PAD.right} y1={yOf(-0.5)} y2={yOf(-0.5)} stroke="#3b82f6" strokeDasharray="3 3" opacity="0.65" />

        {/* Y ticks */}
        {[-2, -1, 0, 1, 2].map((tick) => (
          <text key={tick} x={PAD.left - 6} y={yOf(tick) + 3} textAnchor="end" fontSize="9" fill="currentColor" opacity="0.65">
            {tick > 0 ? `+${tick}` : tick}°
          </text>
        ))}

        {/* 10-90% and 25-75% bands */}
        <path d={bandPath('p10', 'p90')} fill="#f59e0b" opacity="0.18" />
        <path d={bandPath('p25', 'p75')} fill="#f59e0b" opacity="0.34" />

        {/* Median line & dots */}
        <path d={medianLine} fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <circle key={p.ym} cx={xOf(i)} cy={yOf(p.p50)} r="2.6" fill="#f59e0b" />
        ))}

        {/* X labels (every 2nd month to avoid crowding) */}
        {pts.map((p, i) =>
          i % 2 === 0 || i === pts.length - 1 ? (
            <text key={p.ym} x={xOf(i)} y={H - 8} textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.7">
              {p.label.split(' ')[0]}
            </text>
          ) : null,
        )}
      </svg>

      <div className="season-source-line">
        {data.source} · 10–90% &amp; 25–75% spread · ±0.5 °C thresholds
      </div>
    </div>
  );
}
