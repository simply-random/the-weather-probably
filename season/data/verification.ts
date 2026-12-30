import { dataBaseUrl } from './client';

export interface RegionScore {
  label: string;
  hitPct: number;
  coveragePct: number;
}

export interface VerificationPeriod {
  ym: string;
  model: string;
  temp: Record<string, RegionScore>;
  precip: Record<string, RegionScore>;
}

export interface VerificationData {
  updated: string;
  source: string;
  periods: VerificationPeriod[];
}

export async function fetchVerification(signal?: AbortSignal): Promise<VerificationData | null> {
  const baseUrl = dataBaseUrl('history');
  try {
    const res = await fetch(`${baseUrl}/history/era5/verification.json`, { signal });
    if (!res.ok) return null;
    if ((res.headers.get('Content-Type') || '').includes('text/html')) return null;
    const data = (await res.json()) as VerificationData;
    return Array.isArray(data.periods) ? data : null;
  } catch {
    return null;
  }
}

export function regionIdForCoords(lat: number, lon: number): string {
  const lon360 = ((lon % 360) + 360) % 360;
  if (lat >= 15 && lat <= 72 && lon360 >= 190 && lon360 <= 305) return 'na';
  if (lat >= 35 && lat <= 72 && (lon360 >= 350 || lon360 <= 45)) return 'eu';
  if (lat >= 5 && lat <= 70 && lon360 >= 60 && lon360 <= 150) return 'asia';
  if (lat >= -23 && lat <= 23) return 'tropics';
  if (lat <= -15) return 'sh';
  return 'global';
}
