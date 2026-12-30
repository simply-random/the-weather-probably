import type { HistorySpan } from './history';
import {
  buildSignalYearSeries,
  type AoNaoData,
  type EnsoStatusData,
  type SignalHistoryData,
  type SignalHistoryKey,
  type TeleconnectionsData,
} from './signals';

export interface AnalogYear {
  year: number;
  /** Normalized similarity score in 0..100 (higher = closer match) */
  similarity: number;
  /** Weighted RMS distance across matched indices */
  distance: number;
  matchedIndices: number;
  oni: number | null;
}

const WEIGHTS: Partial<Record<SignalHistoryKey, number>> = {
  oni: 2.2,
  ao: 0.75,
  nao: 0.75,
  pna: 0.65,
  sam: 0.55,
};

/**
 * Find the closest historical analog years matching the current climate driver setup
 * (ENSO ONI + AO, NAO, PNA, SAM) for a given calendar month or 3-month season.
 */
export function findAnalogYears(
  history: SignalHistoryData | null,
  current: {
    ensoStatus: EnsoStatusData | null;
    aoNao: AoNaoData | null;
    teleconnections: TeleconnectionsData | null;
  },
  startMonth: number,
  span: HistorySpan,
  options: { maxYears?: number; excludeYear?: number } = {},
): AnalogYear[] {
  if (!history) return [];
  const maxYears = options.maxYears ?? 5;
  const excludeYear = options.excludeYear ?? new Date().getUTCFullYear();

  const target: Partial<Record<SignalHistoryKey, number>> = {};
  const curOni = current.ensoStatus?.oniAnom ?? current.ensoStatus?.nino34Ssta;
  if (typeof curOni === 'number' && Number.isFinite(curOni)) target.oni = curOni;
  if (typeof current.aoNao?.ao?.val === 'number' && Number.isFinite(current.aoNao.ao.val)) {
    target.ao = current.aoNao.ao.val;
  }
  if (typeof current.aoNao?.nao?.val === 'number' && Number.isFinite(current.aoNao.nao.val)) {
    target.nao = current.aoNao.nao.val;
  }
  if (typeof current.teleconnections?.pna?.val === 'number' && Number.isFinite(current.teleconnections.pna.val)) {
    target.pna = current.teleconnections.pna.val;
  }
  if (typeof current.teleconnections?.sam?.val === 'number' && Number.isFinite(current.teleconnections.sam.val)) {
    target.sam = current.teleconnections.sam.val;
  }

  const activeKeys = (Object.keys(target) as SignalHistoryKey[]).filter((k) => WEIGHTS[k] !== undefined);
  if (activeKeys.length === 0) return [];

  // Build year -> index -> value lookup across the full 30-year window
  const byYear = new Map<number, Partial<Record<SignalHistoryKey, number>>>();
  for (const key of activeKeys) {
    const pts = buildSignalYearSeries(history, key, startMonth, span, 30);
    for (const p of pts) {
      if (p.year === excludeYear) continue;
      const entry = byYear.get(p.year) ?? {};
      entry[key] = p.value;
      byYear.set(p.year, entry);
    }
  }

  const scored: AnalogYear[] = [];
  for (const [year, vals] of byYear.entries()) {
    // Require ONI match whenever ONI is part of target
    if (target.oni !== undefined && vals.oni === undefined) continue;
    let wSum = 0;
    let sqSum = 0;
    let matched = 0;
    for (const key of activeKeys) {
      const tv = target[key];
      const hv = vals[key];
      const w = WEIGHTS[key] ?? 0;
      if (tv === undefined || hv === undefined || w <= 0) continue;
      sqSum += w * (hv - tv) * (hv - tv);
      wSum += w;
      matched += 1;
    }
    if (wSum <= 0 || matched === 0) continue;
    const distance = Math.sqrt(sqSum / wSum);
    const similarity = Math.max(0, Math.min(100, Math.round(100 * Math.exp(-distance * 0.65))));
    scored.push({
      year,
      similarity,
      distance,
      matchedIndices: matched,
      oni: vals.oni ?? null,
    });
  }

  scored.sort((a, b) => a.distance - b.distance || b.year - a.year);
  return scored.slice(0, maxYears);
}
