import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import { isGlobalGrid, sampleField } from './fieldData';
import type { WeatherGrid } from './types';

export interface IsobarData {
  lines: FeatureCollection<LineString>;
  centers: FeatureCollection<Point>;
}

const STEP_HPA = 4;

/**
 * Generates smooth sea-level pressure isobar contours (every 4 hPa) and High/Low (`H`/`L`)
 * pressure centers directly in the browser from the decoded pressure grid using marching squares on a
 * lightweight lat/lon mesh.
 */
export function buildIsobars(values: Float32Array, grid: WeatherGrid): IsobarData {
  let minLon = -150;
  let maxLon = -52;
  let minLat = 16;
  let maxLat = 66;
  let stepDeg = 1.0;
  let rad = 6;
  if (isGlobalGrid(grid)) {
    minLon = -180;
    maxLon = 180;
    minLat = -76;
    maxLat = 76;
    stepDeg = 2.0;
    rad = 4;
  } else if (grid.type === 'll') {
    minLon = grid.lon0;
    maxLon = grid.lon0 + (grid.nx - 1) * grid.step;
    minLat = Math.max(-76, grid.lat0 - (grid.ny - 1) * grid.step);
    maxLat = Math.min(76, grid.lat0);
    stepDeg = 1.0;
    rad = 6;
  }
  const nx = Math.round((maxLon - minLon) / stepDeg) + 1;
  const ny = Math.round((maxLat - minLat) / stepDeg) + 1;

  const raw = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j += 1) {
    const lat = minLat + j * stepDeg;
    for (let i = 0; i < nx; i += 1) {
      const lon = minLon + i * stepDeg;
      raw[j * nx + i] = sampleField(values, grid, lon, lat);
    }
  }

  // 2-pass 3x3 box smoothing so isobars look crisp and meteorological
  let field = raw;
  for (let pass = 0; pass < 2; pass += 1) {
    const next = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j += 1) {
      for (let i = 0; i < nx; i += 1) {
        const c = field[j * nx + i];
        if (!Number.isFinite(c)) {
          next[j * nx + i] = NaN;
          continue;
        }
        let sum = 0;
        let cnt = 0;
        for (let dj = -1; dj <= 1; dj += 1) {
          const jj = j + dj;
          if (jj < 0 || jj >= ny) continue;
          for (let di = -1; di <= 1; di += 1) {
            const ii = i + di;
            if (ii < 0 || ii >= nx) continue;
            const v = field[jj * nx + ii];
            if (Number.isFinite(v)) {
              sum += v;
              cnt += 1;
            }
          }
        }
        next[j * nx + i] = cnt ? sum / cnt : NaN;
      }
    }
    field = next;
  }

  let pMin = Infinity;
  let pMax = -Infinity;
  for (let i = 0; i < field.length; i += 1) {
    const v = field[i];
    if (Number.isFinite(v)) {
      if (v < pMin) pMin = v;
      if (v > pMax) pMax = v;
    }
  }

  const lineFeatures: Array<Feature<LineString>> = [];
  if (Number.isFinite(pMin) && Number.isFinite(pMax)) {
    const startLvl = Math.ceil(pMin / STEP_HPA) * STEP_HPA;
    const endLvl = Math.floor(pMax / STEP_HPA) * STEP_HPA;

    for (let lvl = startLvl; lvl <= endLvl; lvl += STEP_HPA) {
      const segments: Array<[[number, number], [number, number]]> = [];
      for (let j = 0; j < ny - 1; j += 1) {
        const lat0 = minLat + j * stepDeg;
        const lat1 = lat0 + stepDeg;
        for (let i = 0; i < nx - 1; i += 1) {
          const v0 = field[j * nx + i];
          const v1 = field[j * nx + i + 1];
          const v2 = field[(j + 1) * nx + i + 1];
          const v3 = field[(j + 1) * nx + i];
          if (!Number.isFinite(v0) || !Number.isFinite(v1) || !Number.isFinite(v2) || !Number.isFinite(v3)) continue;

          const b0 = v0 >= lvl ? 1 : 0;
          const b1 = v1 >= lvl ? 2 : 0;
          const b2 = v2 >= lvl ? 4 : 0;
          const b3 = v3 >= lvl ? 8 : 0;
          const mask = b0 | b1 | b2 | b3;
          if (mask === 0 || mask === 15) continue;

          const lon0 = minLon + i * stepDeg;
          const lon1 = lon0 + stepDeg;
          const interp = (a: number, b: number) => (lvl - a) / (b - a || 1e-6);

          const eBottom: [number, number] = [lon0 + interp(v0, v1) * stepDeg, lat0];
          const eRight: [number, number] = [lon1, lat0 + interp(v1, v2) * stepDeg];
          const eTop: [number, number] = [lon0 + interp(v3, v2) * stepDeg, lat1];
          const eLeft: [number, number] = [lon0, lat0 + interp(v0, v3) * stepDeg];

          switch (mask) {
            case 1:
            case 14:
              segments.push([eLeft, eBottom]);
              break;
            case 2:
            case 13:
              segments.push([eBottom, eRight]);
              break;
            case 3:
            case 12:
              segments.push([eLeft, eRight]);
              break;
            case 4:
            case 11:
              segments.push([eRight, eTop]);
              break;
            case 5:
              segments.push([eLeft, eTop], [eBottom, eRight]);
              break;
            case 6:
            case 9:
              segments.push([eBottom, eTop]);
              break;
            case 7:
            case 8:
              segments.push([eLeft, eTop]);
              break;
            case 10:
              segments.push([eLeft, eBottom], [eRight, eTop]);
              break;
            default:
              break;
          }
        }
      }

      const chains = stitchSegments(segments);
      for (const coords of chains) {
        if (coords.length < 4) continue;
        lineFeatures.push({
          type: 'Feature',
          properties: { level: lvl, label: String(lvl) },
          geometry: { type: 'LineString', coordinates: coords },
        });
      }
    }
  }

  // Regional High (H) and Low (L) pressure centers within a radius of grid cells
  const centers: Array<Feature<Point>> = [];
  for (let j = rad; j < ny - rad; j += 1) {
    for (let i = rad; i < nx - rad; i += 1) {
      const v = field[j * nx + i];
      if (!Number.isFinite(v)) continue;
      let isMax = v >= 1018;
      let isMin = v <= 1006;
      if (!isMax && !isMin) continue;
      for (let dj = -rad; dj <= rad && (isMax || isMin); dj += 1) {
        for (let di = -rad; di <= rad; di += 1) {
          if (di === 0 && dj === 0) continue;
          const nb = field[(j + dj) * nx + (i + di)];
          if (!Number.isFinite(nb)) {
            isMax = false;
            isMin = false;
            break;
          }
          if (nb >= v) isMax = false;
          if (nb <= v) isMin = false;
        }
      }
      if (isMax || isMin) {
        centers.push({
          type: 'Feature',
          properties: {
            kind: isMax ? 'H' : 'L',
            pressure: Math.round(v),
            label: String(Math.round(v)),
          },
          geometry: {
            type: 'Point',
            coordinates: [minLon + i * stepDeg, minLat + j * stepDeg],
          },
        });
      }
    }
  }

  return {
    lines: { type: 'FeatureCollection', features: lineFeatures },
    centers: { type: 'FeatureCollection', features: centers },
  };
}

function ptKey(p: [number, number]): string {
  return `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`;
}

function stitchSegments(segments: Array<[[number, number], [number, number]]>): Array<Array<[number, number]>> {
  const adj = new Map<string, number[]>();
  segments.forEach(([a, b], idx) => {
    const ka = ptKey(a);
    const kb = ptKey(b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka)!.push(idx);
    adj.get(kb)!.push(idx);
  });

  const used = new Uint8Array(segments.length);
  const chains: Array<Array<[number, number]>> = [];

  for (let i = 0; i < segments.length; i += 1) {
    if (used[i]) continue;
    used[i] = 1;
    const chain: Array<[number, number]> = [segments[i][0], segments[i][1]];

    while (true) {
      const tip = chain[chain.length - 1];
      const tipK = ptKey(tip);
      const nextIdx = (adj.get(tipK) || []).find((idx) => !used[idx]);
      if (nextIdx === undefined) break;
      used[nextIdx] = 1;
      const [a, b] = segments[nextIdx];
      chain.push(ptKey(a) === tipK ? b : a);
    }

    while (true) {
      const head = chain[0];
      const headK = ptKey(head);
      const prevIdx = (adj.get(headK) || []).find((idx) => !used[idx]);
      if (prevIdx === undefined) break;
      used[prevIdx] = 1;
      const [a, b] = segments[prevIdx];
      chain.unshift(ptKey(a) === headK ? b : a);
    }

    chains.push(chain);
  }
  return chains;
}
