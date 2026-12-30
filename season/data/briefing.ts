import type { TempUnit } from '../../src/weather/units';
import { formatAnomaly, summarizeTercile, type TercileOutlook } from './client';
import type { YearSeriesSummary } from './history';

export interface RiskTrajectory {
  kind: 'drought-worsen' | 'drought-relief' | 'wet-flood' | 'heat-persist' | 'cold-persist';
  title: string;
  detail: string;
}

/**
 * Deterministic 2–3 sentence plain-language seasonal summary for a location.
 */
export function buildSeasonalBriefing(input: {
  periodLabel: string;
  temp: TercileOutlook | null;
  precip: TercileOutlook | null;
  tempUnit: TempUnit;
  modelAgreement: 'agree' | 'split' | null;
  tempHistory?: YearSeriesSummary | null;
  analogYears?: number[];
}): string | null {
  const { periodLabel, temp, precip, tempUnit, modelAgreement, tempHistory, analogYears } = input;
  if (!temp || !precip) return null;

  const ts = summarizeTercile(temp);
  const ps = summarizeTercile(precip);

  const tempPhrase =
    ts.category === 'above'
      ? `warmer than usual (${ts.prob}%, ${formatAnomaly('temp', ts.anom, tempUnit)})`
      : ts.category === 'below'
        ? `colder than usual (${ts.prob}%, ${formatAnomaly('temp', ts.anom, tempUnit)})`
        : ts.category === 'near'
          ? `near usual temperatures (${ts.prob}%)`
          : 'no strong temperature tilt';

  const precipPhrase =
    ps.category === 'above'
      ? `wetter (${ps.prob}%)`
      : ps.category === 'below'
        ? `drier (${ps.prob}%)`
        : ps.category === 'near'
          ? `near-usual precipitation`
          : 'equal chances for rain & snow';

  const agreeNote =
    modelAgreement === 'agree'
      ? ' Major seasonal models agree.'
      : modelAgreement === 'split'
        ? ' Models disagree, so confidence is lower.'
        : '';

  const sentences: string[] = [`${periodLabel} leans ${tempPhrase} with ${precipPhrase}.${agreeNote}`];

  if (tempHistory && tempHistory.points.length >= 5) {
    const recent = tempHistory.points.slice(-10);
    const warmCount = recent.filter((p) => p.value > 0).length;
    const coldCount = recent.filter((p) => p.value < 0).length;
    if (warmCount >= Math.ceil(recent.length * 0.65)) {
      sentences.push(`${warmCount} of the last ${recent.length} years here were warmer than the 1991–2020 normal.`);
    } else if (coldCount >= Math.ceil(recent.length * 0.65)) {
      sentences.push(`${coldCount} of the last ${recent.length} years here were cooler than the 1991–2020 normal.`);
    }
  }

  if (analogYears && analogYears.length > 0) {
    sentences.push(`Closest climate-pattern analogs: ${analogYears.slice(0, 3).join(', ')}.`);
  }

  return sentences.join(' ');
}

/**
 * Combine current ground/recent conditions (USDM drought, CPC soil moisture, past 30d temp)
 * with the upcoming forecast to flag practical multi-week risk trajectories.
 */
export function buildRiskTrajectory(input: {
  droughtLevel: number | null;
  soilAnomMm: number | null;
  past30TempC: number | null;
  temp: TercileOutlook | null;
  precip: TercileOutlook | null;
}): RiskTrajectory | null {
  const { droughtLevel, soilAnomMm, past30TempC, temp, precip } = input;
  if (!temp || !precip) return null;

  const ps = summarizeTercile(precip);
  const ts = summarizeTercile(temp);
  const dryGround = (droughtLevel !== null && droughtLevel >= 1) || (soilAnomMm !== null && soilAnomMm <= -25);
  const wetGround = soilAnomMm !== null && soilAnomMm >= 30;

  if (dryGround && ps.category === 'below' && ps.prob >= 45) {
    return {
      kind: 'drought-worsen',
      title: 'Dry conditions likely to persist',
      detail: 'Ground is already dry and the outlook leans drier than usual.',
    };
  }
  if (dryGround && ps.category === 'above' && ps.prob >= 45) {
    return {
      kind: 'drought-relief',
      title: 'Drought relief possible',
      detail: 'Ground is dry now, but the outlook favors wetter-than-usual conditions.',
    };
  }
  if (wetGround && ps.category === 'above' && ps.prob >= 45) {
    return {
      kind: 'wet-flood',
      title: 'Elevated wet-ground risk',
      detail: 'Soils are already saturated and more rain or snow is favored.',
    };
  }
  if (past30TempC !== null && past30TempC >= 1.8 && ts.category === 'above' && ts.prob >= 50) {
    return {
      kind: 'heat-persist',
      title: 'Persistent warmth',
      detail: 'The past 30 days ran well above normal and warmer odds continue.',
    };
  }
  if (past30TempC !== null && past30TempC <= -1.8 && ts.category === 'below' && ts.prob >= 50) {
    return {
      kind: 'cold-persist',
      title: 'Persistent cold',
      detail: 'The past 30 days ran well below normal and colder odds continue.',
    };
  }
  return null;
}
