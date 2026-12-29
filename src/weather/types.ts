export interface LccGrid {
  type: 'lcc';
  nx: number;
  ny: number;
  lat1: number;
  lat2: number;
  lat0: number;
  lon0: number;
  R: number;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
}

export interface LatLonGrid {
  type: 'll';
  nx: number;
  ny: number;
  lon0: number;
  lat0: number;
  step: number;
}

/** Lat/lon on a globe turned so that its 0, 0 lies at `lat0`, `lon0`. `x0`, `y0`: first column and northernmost row there. */
export interface RotatedGrid {
  type: 'rll';
  nx: number;
  ny: number;
  lat0: number;
  lon0: number;
  x0: number;
  y0: number;
  step: number;
}

export type WeatherGrid = LccGrid | LatLonGrid | RotatedGrid;

export interface WeatherLayerSpec {
  title: string;
  unit: string;
  scale: number;
  offset?: number;
  vector?: boolean;
  categorical?: boolean;
  /** Worked out in the app instead of downloaded. */
  derived?: 'humidity' | { total: string; hours: number };
}

export interface LatestRunRef {
  run: string;
  dir: string;
}

export interface WeatherManifest {
  model: string;
  title: string;
  resolution: string;
  run: string;
  dir: string;
  grid: WeatherGrid;
  steps: number[];
  hours: Record<string, number[]>;
  layers: Record<string, WeatherLayerSpec>;
  /** Every second grid point, stored under `half/`. Missing for runs published before format 2. */
  half?: { grid: WeatherGrid };
  /** Place files: every hour of `layers`, in that order, for one block of cells. Missing before format 2. */
  points?: { block: number; layers: string[] };
  complete?: boolean;
  updated?: string;
}

export interface DecodedField {
  grid: WeatherGrid;
  fields: Float32Array[];
  /** Values are category codes (e.g. `wx`) and must never be interpolated. */
  categorical?: boolean;
}

export interface ModelOption {
  id: string;
  label: string;
  km: string;
  area: 'areaUs' | 'areaGlobal' | 'areaCanada' | 'areaEurope';
  /** What sets it apart from the others, for people who don't know the names. */
  about?: 'aboutAi' | 'aboutBlend';
}

/** Data sets for layers that no weather model has. They aren't offered as models: their layers choose them. */
export const EXTRA_MODELS: ModelOption[] = [
  { id: 'wave', label: 'WAVE', km: '25', area: 'areaGlobal' },
  { id: 'aero', label: 'AERO', km: '25', area: 'areaGlobal' },
  { id: 'outlook', label: 'GEFS', km: '25', area: 'areaGlobal' },
];

const EXTRA_LAYERS: Record<string, string> = {
  wave: 'wave', swell: 'wave', waveperiod: 'wave', seatemp: 'wave', pm25: 'aero', pm10: 'aero', dust: 'aero',
  pop: 'outlook', uv: 'outlook', anomaly: 'outlook',
};

/** The data set a layer always comes from; undefined for the weather models' layers. */
export function extraModelOf(layer: string): string | undefined {
  return EXTRA_LAYERS[layer];
}

export const MODELS: ModelOption[] = [
  { id: 'hrrr', label: 'HRRR', km: '3', area: 'areaUs' },
  { id: 'nbm', label: 'NBM', km: '2.5', area: 'areaUs', about: 'aboutBlend' },
  { id: 'hrdps', label: 'HRDPS', km: '2.5', area: 'areaCanada' },
  { id: 'icon', label: 'ICON', km: '7', area: 'areaEurope' },
  { id: 'gfs', label: 'GFS', km: '25', area: 'areaGlobal' },
  { id: 'ecmwf', label: 'ECMWF', km: '25', area: 'areaGlobal' },
  { id: 'aifs', label: 'AIFS', km: '25', area: 'areaGlobal', about: 'aboutAi' },
];
