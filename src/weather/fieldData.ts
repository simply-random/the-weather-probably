import type { DecodedField, LccGrid, WeatherGrid, WeatherLayerSpec } from './types';

export const MISSING = -32768;

/**
 * Decodes a binary field buffer (after gzip decompression) into Float32Array(s) (NaN where blank),
 * row-major, row 0 north.
 */
export function decodeField(
  buffer: ArrayBuffer,
  grid: Pick<WeatherGrid, 'nx' | 'ny'>,
  layer: Pick<WeatherLayerSpec, 'scale' | 'offset' | 'vector'>,
): Float32Array[] {
  const { nx, ny } = grid;
  const fields = layer.vector ? 2 : 1;
  const scale = layer.scale;
  const offset = layer.offset || 0;
  const view = new DataView(buffer);
  const out: Float32Array[] = [];
  let pos = 0;
  for (let f = 0; f < fields; f += 1) {
    const flags = new Uint8Array(buffer, pos, ny);
    pos += ny;
    const values = new Float32Array(nx * ny);
    for (let r = 0; r < ny; r += 1) {
      const delta = flags[r] === 0;
      let acc = 0;
      const base = r * nx;
      for (let c = 0; c < nx; c += 1) {
        const q = view.getInt16(pos + 2 * (base + c), true);
        if (q === MISSING) {
          values[base + c] = NaN;
          continue;
        }
        acc = delta ? acc + q : q;
        values[base + c] = acc * scale + offset;
      }
    }
    pos += 2 * nx * ny;
    out.push(values);
  }
  return out;
}

const RAD = Math.PI / 180;

export function lccConstants(g: LccGrid): { n: number; F: number; rho0: number } {
  const p1 = g.lat1 * RAD;
  const p2 = g.lat2 * RAD;
  const t = (p: number) => Math.tan(Math.PI / 4 + p / 2);
  const n = Math.abs(p1 - p2) < 1e-9
    ? Math.sin(p1)
    : Math.log(Math.cos(p1) / Math.cos(p2)) / Math.log(t(p2) / t(p1));
  const F = (Math.cos(p1) * t(p1) ** n) / n;
  const rho0 = (g.R * F) / t(g.lat0 * RAD) ** n;
  return { n, F, rho0 };
}

export function gridIndex(g: WeatherGrid, lon: number, lat: number): [number, number] {
  if (g.type === 'lcc') {
    const { n, F, rho0 } = lccConstants(g);
    const rho = (g.R * F) / Math.tan(Math.PI / 4 + (lat * RAD) / 2) ** n;
    const dlon = ((((lon - g.lon0 + 180) % 360) + 360) % 360) - 180;
    const th = n * dlon * RAD;
    const x = rho * Math.sin(th);
    const y = rho0 - rho * Math.cos(th);
    return [(g.y0 - y) / g.dy, (x - g.x0) / g.dx];
  }
  if (g.type === 'rll') {
    const tilt = g.lat0 * RAD;
    const phi = lat * RAD;
    const dl = (lon - g.lon0) * RAD;
    const x = Math.cos(phi) * Math.cos(dl);
    const y = Math.cos(phi) * Math.sin(dl);
    const z = Math.sin(phi);
    const rlat = Math.asin(Math.cos(tilt) * z - Math.sin(tilt) * x) / RAD;
    const rlon = Math.atan2(y, Math.cos(tilt) * x + Math.sin(tilt) * z) / RAD;
    return [(g.y0 - rlat) / g.step, (rlon - g.x0) / g.step];
  }
  const dlon = (((lon - g.lon0) % 360) + 360) % 360;
  return [(g.lat0 - lat) / g.step, dlon / g.step];
}

export function isGlobalGrid(g: WeatherGrid): boolean {
  return g.type === 'll' && Math.abs(g.nx * g.step - 360) < g.step * 0.5;
}

export function sampleField(values: Float32Array, g: WeatherGrid, lon: number, lat: number): number {
  const [row, col] = gridIndex(g, lon, lat);
  if (isGlobalGrid(g)) {
    if (!(row >= 0 && row <= g.ny - 1)) return NaN;
    const r0 = Math.min(Math.floor(row), g.ny - 2);
    const c0 = ((Math.floor(col) % g.nx) + g.nx) % g.nx;
    const c1 = (c0 + 1) % g.nx;
    const fr = row - r0;
    const fc = col - Math.floor(col);
    const a = values[r0 * g.nx + c0];
    const b = values[r0 * g.nx + c1];
    const c = values[(r0 + 1) * g.nx + c0];
    const d = values[(r0 + 1) * g.nx + c1];
    return (
      a * (1 - fr) * (1 - fc) +
      b * (1 - fr) * fc +
      c * fr * (1 - fc) +
      d * fr * fc
    );
  }
  if (!(row >= 0 && col >= 0 && row <= g.ny - 1 && col <= g.nx - 1)) return NaN;
  const r0 = Math.min(Math.floor(row), g.ny - 2);
  const c0 = Math.min(Math.floor(col), g.nx - 2);
  const fr = row - r0;
  const fc = col - c0;
  const a = values[r0 * g.nx + c0];
  const b = values[r0 * g.nx + c0 + 1];
  const c = values[(r0 + 1) * g.nx + c0];
  const d = values[(r0 + 1) * g.nx + c0 + 1];
  return (
    a * (1 - fr) * (1 - fc) +
    b * (1 - fr) * fc +
    c * fr * (1 - fc) +
    d * fr * fc
  );
}

/** Nearest-cell lookup for category codes, where averaging neighbours would invent a different category. */
export function sampleNearest(values: Float32Array, g: WeatherGrid, lon: number, lat: number): number {
  const [row, col] = gridIndex(g, lon, lat);
  const wrap = isGlobalGrid(g);
  if (!(row >= 0 && row <= g.ny - 1)) return NaN;
  if (!wrap && !(col >= 0 && col <= g.nx - 1)) return NaN;
  const c = Math.round(col);
  return values[Math.round(row) * g.nx + (wrap ? c % g.nx : c)];
}

/** Value at a point: speed for vector fields, nearest cell for categories, bilinear otherwise. */
export function sampleValue(f: DecodedField | null, lon: number, lat: number): number {
  if (!f) return NaN;
  const [a, b] = f.fields;
  if (b) return Math.hypot(sampleField(a, f.grid, lon, lat), sampleField(b, f.grid, lon, lat));
  return (f.categorical ? sampleNearest : sampleField)(a, f.grid, lon, lat);
}

/** Direction the wind blows from, in degrees. */
export function windFrom(u: number, v: number): number {
  return (270 - (Math.atan2(v, u) * 180) / Math.PI + 360) % 360;
}

/** Index of the forecast hour whose valid time is closest to `targetMs` (0 for an empty list). */
export function nearestHourIndex(dir: string, hours: number[], targetMs: number): number {
  let best = 0;
  let bestDiff = Infinity;
  hours.forEach((h, i) => {
    const diff = Math.abs(validTime(dir, h) - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  });
  return best;
}

export function validTime(dir: string, hour: number): number {
  const t = Date.UTC(
    Number(dir.slice(0, 4)),
    Number(dir.slice(4, 6)) - 1,
    Number(dir.slice(6, 8)),
    Number(dir.slice(8, 10)),
  );
  return t + hour * 3600e3;
}
