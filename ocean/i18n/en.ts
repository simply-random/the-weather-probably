export const messages = {
  appName: 'The Ocean, Probably',
  title: 'The Ocean, Probably — Currents, Surf & Marine',
  subtitle: 'Currents, Surf & Marine',

  railWaves: 'Waves',
  railSwell: 'Swell',
  railPeriod: 'Period',
  railSst: 'SST',

  layerWave: 'Significant Wave Height',
  layerSwell: 'Primary Swell Height',
  layerWavePeriod: 'Peak Wave Period',
  layerSeaTemp: 'Sea Surface Temp',
  layerSourceGfsWave: 'GFS-Wave 0.25°',

  unitM: 'm',
  unitSec: 's',
  unitKt: 'kt',
  scaleWaveDesc: 'Wave height (m)',
  scaleSwellDesc: 'Primary swell height (m)',
  scalePeriodDesc: 'Wave period (s)',
  scaleSstDesc: 'Water temperature (°C)',

  surfScoreHour: 'Surf {score}/100 · +{hour}h',
  surfFlatInland: 'Flat / Inland',
  surfCleanGroundswell: 'Clean Groundswell',
  surfGood: 'Good Surf',
  surfFairChoppy: 'Fair / Choppy',
  surfCalmFlat: 'Calm / Flat',

  tileWaveSwell: 'Wave / Swell',
  tileSwellSub: 'Swell: {swell} · {dir}',
  tilePeakPeriod: 'Peak Period',
  tilePeriodHint: '≥ 12s = clean groundswell',
  tileCurrent: 'Ocean Current',
  tileCurrentFlow: 'Flow: {dir}',
  tileSst: 'Water Temp (SST)',
  tileSstSource: 'Open-Meteo Marine',

  tideStation: 'NOAA Tides · {name}',
  tideDistance: '{km} km',
  tideCurveAria: '24-hour tide curve',
  tideMinus3h: '-3h',
  tidePlus21h: '+21h',
  tideNow: 'Now ({height})',

  showSurfWindow: '5-day surf window',
  hideSurfWindow: 'Hide 5-day surf window',
  surfWindowTitle: '5-Day Surf Window',
  surfWindowBest: 'Best: {time} ({score}/100)',
  surfWindowBarTitle: '{time}: {wave} m (Surf {score}/100)',

  timelineAria: 'Marine forecast timeline',
  forecastHourAria: 'Forecast hour',
  forecastHourOffset: '+{hour}h',

  dirN: 'N',
  dirNE: 'NE',
  dirE: 'E',
  dirSE: 'SE',
  dirS: 'S',
  dirSW: 'SW',
  dirW: 'W',
  dirNW: 'NW',

  sourceGfsName: 'NOAA GFS-Wave 0.25°',
  sourceGfsAgency: 'U.S. Government Public Domain',
  sourceGfsScope: 'Global 7-day significant wave height, primary swell, and peak period grids',
  sourceOpenMeteoName: 'Open-Meteo Marine',
  sourceOpenMeteoAgency: 'CC BY 4.0',
  sourceOpenMeteoScope: 'Hourly ocean current velocity/direction, SST, and swell breakdown for any coastal point',
} as const;

export type OceanMessageKey = keyof typeof messages;
export type OceanMessages = Record<OceanMessageKey, string>;
