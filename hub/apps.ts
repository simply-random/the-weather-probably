import airIcon from '../air/public/icon.svg?url';
import climateIcon from '../climate/public/icon.svg?url';
import groundIcon from '../ground/public/icon.svg?url';
import oceanIcon from '../ocean/public/icon.svg?url';
import weatherIcon from '../public/icon.svg?url';
import seasonIcon from '../season/public/icon.svg?url';
import skyIcon from '../sky/public/icon.svg?url';
import tripIcon from '../trip/public/icon.svg?url';

export interface AppEntry {
  id: string;
  name: string;
  tagline: string;
  horizon: string;
  group: 'time' | 'earth' | 'plan';
  url: string;
  icon: string;
  devPort: number;
  accent: string;
  highlights: string[];
}

export const HUB_APPS: readonly AppEntry[] = [
  {
    id: 'weather',
    name: 'The Weather, Probably',
    tagline: 'Hourly & 15-day global forecasts, radar, satellite, wind streamlines, and NWS alerts.',
    horizon: 'Hours – 15 days',
    group: 'time',
    url: 'https://the-weather-probably.pages.dev',
    icon: weatherIcon,
    devPort: 5173,
    accent: '#38bdf8',
    highlights: ['GFS · ECMWF · HRRR · AIFS · NBM', 'WebGL2 wind particles & radar', 'Push alerts & 9 languages'],
  },
  {
    id: 'season',
    name: 'The Season, Probably',
    tagline: 'Subseasonal & seasonal tercile probabilities, ENSO, Polar Vortex, MJO, and 30-year history.',
    horizon: 'Weeks 2 – 9 months',
    group: 'time',
    url: 'https://the-season-probably.pages.dev',
    icon: seasonIcon,
    devPort: 5174,
    accent: '#fbbf24',
    highlights: ['GEFS 35d · C3S · CFSv2', 'ENSO, MJO & Polar Vortex signals', 'Historical analogs & skill'],
  },
  {
    id: 'climate',
    name: 'The Climate, Probably',
    tagline: 'Decades-ahead CMIP6 projections, warming stripes, extreme shifts, and climate analog cities.',
    horizon: '1950 – 2100',
    group: 'time',
    url: 'https://the-climate-probably.pages.dev',
    icon: climateIcon,
    devPort: 5175,
    accent: '#f97316',
    highlights: ['NASA NEX-GDDP-CMIP6 (SSP2-4.5 & 5-8.5)', 'Climate analog city matcher', 'Hot days & frost-night shifts'],
  },
  {
    id: 'sky',
    name: 'The Sky, Probably',
    tagline: 'Live OVATION aurora oval, cloud-adjusted stargazing score, solar wind, and 27-day space weather.',
    horizon: 'Tonight – 27 days',
    group: 'earth',
    url: 'https://the-sky-probably.pages.dev',
    icon: skyIcon,
    devPort: 5176,
    accent: '#22c55e',
    highlights: ['NOAA SWPC OVATION aurora + GFS clouds', 'Solar wind, Kp & G/R/S storm scales', 'Moon, twilight & meteor showers'],
  },
  {
    id: 'ocean',
    name: 'The Ocean, Probably',
    tagline: 'Animated global ocean currents, ground-swell & surf windows, tides, and coral heat stress.',
    horizon: 'Hours – 7 days',
    group: 'earth',
    url: 'https://the-ocean-probably.pages.dev',
    icon: oceanIcon,
    devPort: 5177,
    accent: '#0ea5e9',
    highlights: ['WebGL2 animated ocean current particles', 'GFS-Wave swell, SST & marine heatwaves', 'NOAA CO-OPS tides & surf scoring'],
  },
  {
    id: 'air',
    name: 'The Air, Probably',
    tagline: 'Full global AQI (PM2.5, PM10, O₃, NO₂, CO), wildfire smoke plumes, and active fire hotspots.',
    horizon: 'Hours – 5 days',
    group: 'earth',
    url: 'https://the-air-probably.pages.dev',
    icon: airIcon,
    devPort: 5178,
    accent: '#a855f7',
    highlights: ['NASA GEOS-CF & GEFS-Aerosols', 'NASA FIRMS active fire hotspots', 'Cleanest outdoor window today'],
  },
  {
    id: 'ground',
    name: 'The Ground, Probably',
    tagline: 'Real-time global earthquakes, active volcanoes, river flood gauges, and wildfire hazards.',
    horizon: 'Live Earth hazards',
    group: 'earth',
    url: 'https://the-ground-probably.pages.dev',
    icon: groundIcon,
    devPort: 5179,
    accent: '#ef4444',
    highlights: ['USGS live earthquakes & ShakeMap', 'Volcano advisories & river flood alerts', 'Soil moisture + rainfall landslide risk'],
  },
  {
    id: 'trip',
    name: 'The Trip, Probably',
    tagline: 'Time-shifted road-trip corridor weather and weekend destination finder using live grids.',
    horizon: 'Route & weekend planner',
    group: 'plan',
    url: 'https://the-trip-probably.pages.dev',
    icon: tripIcon,
    devPort: 5180,
    accent: '#14b8a6',
    highlights: ['OSRM routing + weather at arrival time', 'Crosswind, rain, snow & visibility alerts', 'Ranks Saved Places for best weekend'],
  },
];

export const HUB_APP_URL = 'https://probably-apps.pages.dev';
