/** Pictures from weather satellites that stay above one point of the equator, put together around the world. */

const MINUTE_MS = 60e3;
/** Every satellite here has a picture at the full and the half hour. */
const EVERY_MS = 30 * MINUTE_MS;
const FRAMES = 6;
/**
 * EUMETSAT gives its pictures away once they are an hour old, and asks for a licence before. NASA's take about 45
 * minutes. So everything shown is at least this old.
 */
const MIN_AGE_MS = 65 * MINUTE_MS;

export interface SatelliteFrame {
  id: string;
  timeMs: number;
}

export interface SatelliteSource {
  id: string;
  /** West to east. Tiles that reach past these are shown whole, so neighbours overlap. */
  lon: [number, number];
  maxzoom: number;
  credit: 'nasa' | 'eumetsat';
  tiles: (time: string) => string;
}

const gibs = (layer: string, level: number) => (time: string) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${time}/GoogleMapsCompatible_Level${level}/{z}/{y}/{x}.png`;

// The time must always be given: without one the server answers with a picture that can be days old
const eumetsat = (layer: string) => (time: string) =>
  'https://view.eumetsat.int/geoserver/wms?service=WMS&version=1.1.1&request=GetMap' +
  `&layers=${layer}&styles=&srs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&transparent=true` +
  `&format=image/vnd.jpeg-png&time=${time}`;

/** Lowest first. True colour by day and infrared at night, except over Asia, where it is always infrared. */
export const SATELLITES: SatelliteSource[] = [
  { id: 'indian', lon: [55, 95], maxzoom: 6, credit: 'eumetsat', tiles: eumetsat('msg_iodc:ir108') },
  { id: 'himawari', lon: [95, 180], maxzoom: 6, credit: 'nasa', tiles: gibs('Himawari_AHI_Band13_Clean_Infrared', 6) },
  { id: 'goes-west', lon: [-180, -106], maxzoom: 7, credit: 'nasa', tiles: gibs('GOES-West_ABI_GeoColor', 7) },
  { id: 'goes-east', lon: [-106, -37], maxzoom: 7, credit: 'nasa', tiles: gibs('GOES-East_ABI_GeoColor', 7) },
  { id: 'meteosat', lon: [-37, 55], maxzoom: 7, credit: 'eumetsat', tiles: eumetsat('mtg_fd:rgb_geocolour') },
];

export const satelliteTime = (ms: number) => new Date(ms).toISOString().replace('.000', '');

/** The last pictures, oldest first. */
export function satelliteFrames(nowMs: number): SatelliteFrame[] {
  const newest = Math.floor((nowMs - MIN_AGE_MS) / EVERY_MS) * EVERY_MS;
  return Array.from({ length: FRAMES }, (_, i) => {
    const timeMs = newest - (FRAMES - 1 - i) * EVERY_MS;
    return { id: `sat-${timeMs}`, timeMs };
  });
}
