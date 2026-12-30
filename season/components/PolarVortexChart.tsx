import type { AoNaoData, PolarVortexData } from '../data/signals';

const W = 320;
const H = 160;
const PAD = { top: 14, right: 12, bottom: 26, left: 36 };

export function PolarVortexChart({ data, aoNao }: { data: PolarVortexData; aoNao: AoNaoData | null }) {
  const pts = data.points;
  if (!pts.length) return null;

  const yMin = Math.min(-15, ...pts.map((p) => p.p10)) - 3;
  const yMax = Math.max(45, ...pts.map((p) => p.p90)) + 3;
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

  const ticks = [-20, 0, 20, 40, 60].filter((t) => t >= yMin && t <= yMax);
  const fmtIdx = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;

  return (
    <div className="season-signal-card">
      <div className="season-signal-head">
        <strong>Polar Vortex &amp; SSW</strong>
        <span className="season-signal-badge">{data.status}</span>
      </div>
      <p className="season-note">
        10 hPa 60°N wind: <strong>{data.currentU10.toFixed(1)} m/s</strong>.{' '}
        {data.isSummer
          ? 'In summer easterly phase (SSWs occur in winter).'
          : `35-day Major SSW chance (<0 m/s): ${data.sswChance35d}%.`}
      </p>

      <svg viewBox={`0 0 ${W} ${H}`} className="season-plume-svg" role="img" aria-label="Polar Vortex 35-day wind plume">
        {/* 0 m/s Major SSW reversal threshold */}
        <line x1={PAD.left} x2={W - PAD.right} y1={yOf(0)} y2={yOf(0)} stroke="#ef4444" strokeDasharray="3 3" opacity="0.8" />

        {ticks.map((tick) => (
          <text key={tick} x={PAD.left - 6} y={yOf(tick) + 3} textAnchor="end" fontSize="9" fill="currentColor" opacity="0.65">
            {tick}
          </text>
        ))}

        {/* 10-90% and 25-75% spread bands */}
        <path d={bandPath('p10', 'p90')} fill="#38bdf8" opacity="0.18" />
        <path d={bandPath('p25', 'p75')} fill="#38bdf8" opacity="0.34" />
        <path d={medianLine} fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />

        {/* Day ticks */}
        {[0, 7, 14, 21, 28, 35].map((d) => {
          const idx = pts.findIndex((p) => p.day === d);
          if (idx < 0) return null;
          return (
            <text key={d} x={xOf(idx)} y={H - 8} textAnchor="middle" fontSize="9" fill="currentColor" opacity="0.7">
              {d === 0 ? 'Now' : `D+${d}`}
            </text>
          );
        })}
      </svg>

      {aoNao && (aoNao.ao || aoNao.nao) && (
        <div className="season-outlook-text">
          <span>Surface coupling</span>
          <strong>
            {aoNao.ao && `AO ${fmtIdx(aoNao.ao.val)}`}
            {aoNao.ao && aoNao.nao ? ' · ' : ''}
            {aoNao.nao && `NAO ${fmtIdx(aoNao.nao.val)}`}
          </strong>
        </div>
      )}

      <div className="season-source-line">
        {data.source} ({data.members}m) · 0 m/s = Major SSW reversal
      </div>
    </div>
  );
}
