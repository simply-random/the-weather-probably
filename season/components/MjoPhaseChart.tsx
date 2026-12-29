import { mjoRegionName, type MjoData } from '../data/signals';

const SIZE = 210;
const CX = SIZE / 2;
const CY = SIZE / 2;
const MAX_R = 3.2;
const SCALE = (SIZE / 2 - 22) / MAX_R;

export function MjoPhaseChart({ data }: { data: MjoData }) {
  const pts = data.track;
  if (!pts.length) return null;

  const latest = data.latest ?? pts[pts.length - 1];
  const xOf = (r1: number) => CX + Math.max(-MAX_R, Math.min(MAX_R, r1)) * SCALE;
  const yOf = (r2: number) => CY - Math.max(-MAX_R, Math.min(MAX_R, r2)) * SCALE;

  const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.r1).toFixed(1)},${yOf(p.r2).toFixed(1)}`).join(' ');
  const active = latest.amp >= 1.0;

  return (
    <div className="season-signal-card">
      <div className="season-signal-head">
        <strong>MJO ({data.index})</strong>
        <span className="season-signal-badge">
          {active ? `Phase ${latest.phase}` : 'Weak'}
        </span>
      </div>
      <p className="season-note">
        {active
          ? `Active in Phase ${latest.phase} (${mjoRegionName(latest.phase)}, amp ${latest.amp.toFixed(2)}).`
          : `Weak / inside unit circle (amp ${latest.amp.toFixed(2)}, Phase ${latest.phase}).`}
      </p>

      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="season-mjo-svg" role="img" aria-label="MJO phase wheel">
        {/* Outer frame & 8 phase diagonals */}
        <circle cx={CX} cy={CY} r={MAX_R * SCALE} fill="none" stroke="currentColor" opacity="0.2" />
        <circle cx={CX} cy={CY} r={1.0 * SCALE} fill="currentColor" fillOpacity="0.06" stroke="currentColor" strokeDasharray="3 3" opacity="0.45" />
        {[0, 45, 90, 135].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          const dx = Math.cos(rad) * MAX_R * SCALE;
          const dy = Math.sin(rad) * MAX_R * SCALE;
          return (
            <line key={deg} x1={CX - dx} y1={CY - dy} x2={CX + dx} y2={CY + dy} stroke="currentColor" opacity="0.16" />
          );
        })}

        {/* Phase numbers 1..8 */}
        {[1, 2, 3, 4, 5, 6, 7, 8].map((ph) => {
          const midDeg = -157.5 + (ph - 1) * 45;
          const rad = (midDeg * Math.PI) / 180;
          const r = (MAX_R - 0.35) * SCALE;
          return (
            <text
              key={ph}
              x={CX + Math.cos(rad) * r}
              y={CY - Math.sin(rad) * r + 3}
              textAnchor="middle"
              fontSize="9"
              fill="currentColor"
              opacity={ph === latest.phase ? 0.95 : 0.5}
              fontWeight={ph === latest.phase ? '700' : '400'}
            >
              {ph}
            </text>
          );
        })}

        {/* 40-day trajectory */}
        <path d={pathD} fill="none" stroke="#38bdf8" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={xOf(latest.r1)} cy={yOf(latest.r2)} r="4" fill="#f97316" stroke="#fff" strokeWidth="1.2" />
      </svg>

      <div className="season-source-line">
        {data.source} · 40-day observed track through {latest.date}
      </div>
    </div>
  );
}
