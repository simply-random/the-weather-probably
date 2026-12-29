import { decodeField, sampleField } from '../../src/weather/fieldData';
import type { WeatherGrid } from '../../src/weather/types';
import type { SeasonVar } from '../types';
import { dataBaseUrl } from './client';

export type SkillSeason = 'DJF' | 'MAM' | 'JJA' | 'SON';
export type SkillTier = 'good' | 'modest' | 'low' | 'none';

export const SKILL_GRID: WeatherGrid = {
  type: 'll',
  nx: 360,
  ny: 181,
  lon0: 0,
  lat0: 90,
  step: 1,
};

const SKILL_SCALE = 0.01;

export function seasonOfDate(d: Date = new Date()): SkillSeason {
  const m = d.getUTCMonth() + 1;
  if (m === 12 || m <= 2) return 'DJF';
  if (m <= 5) return 'MAM';
  if (m <= 8) return 'JJA';
  return 'SON';
}

export function classifySkill(rpss: number): { tier: SkillTier; rpss: number } {
  if (!Number.isFinite(rpss) || rpss <= 0) return { tier: 'none', rpss: Number.isFinite(rpss) ? rpss : 0 };
  if (rpss >= 0.15) return { tier: 'good', rpss };
  if (rpss >= 0.05) return { tier: 'modest', rpss };
  return { tier: 'low', rpss };
}

export function skillSentence(rpss: number): string {
  const { tier } = classifySkill(rpss);
  const pct = Math.round(rpss * 100);
  if (tier === 'good') return `Useful skill here at this lead (+${pct}% over chance in past forecasts).`;
  if (tier === 'modest') return `Modest skill here at this lead (+${pct}% over chance): lean on it lightly.`;
  if (tier === 'low') return `Slight skill here at this lead (+${pct}% over chance): wide uncertainty.`;
  return 'No reliable skill here at this lead in past forecasts — treat as equal chances.';
}

/** Return a copy of `field` with cells where `skill <= minSkill` masked to NaN (unshaded on map). */
export function maskFieldBySkill(field: Float32Array, skill: Float32Array, minSkill = 0): Float32Array {
  if (field.length !== skill.length) return field;
  const out = new Float32Array(field.length);
  for (let i = 0; i < field.length; i += 1) {
    out[i] = skill[i] <= minSkill ? NaN : field[i];
  }
  return out;
}

export function sampleSkillAt(skill: Float32Array, lon: number, lat: number): number {
  return sampleField(skill, SKILL_GRID, lon, lat);
}

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const u8 = new Uint8Array(buf);
  if (u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const w = ds.writable.getWriter();
    void w.write(u8);
    void w.close();
    return new Response(ds.readable).arrayBuffer();
  }
  return buf;
}

export async function fetchSkillGrid(
  season: SkillSeason,
  variable: SeasonVar,
  periodId: string,
  signal?: AbortSignal,
): Promise<Float32Array | null> {
  const base = dataBaseUrl('climate');
  const url = `${base}/climate/skill/${season}/${variable}_${periodId}.i16.gz`;
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    if ((res.headers.get('Content-Type') || '').includes('text/html')) return null;
    const raw = await gunzipIfNeeded(await res.arrayBuffer());
    const [values] = decodeField(raw, SKILL_GRID, { scale: SKILL_SCALE, offset: 0, vector: false });
    return values;
  } catch {
    return null;
  }
}
