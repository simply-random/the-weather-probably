export const messages = {
  title: 'The Air, Probably',
  subtitle: 'AQI, Smoke & Fires',

  railFires: 'Fires',
  railFiresLabel: 'Toggle active wildfires',
  railLayersLabel: 'Air quality layers',
  layerPm25Short: 'PM2.5',
  layerPm10Short: 'PM10',
  layerDustShort: 'Dust',

  layerPm25: 'Fine Particles (PM2.5)',
  layerPm10: 'Coarse Particles (PM10)',
  layerDust: 'Surface Dust Plumes',
  layerSourceGefs: 'GEFS-Aerosols 0.25°',

  scaleUnit: 'µg/m³',
  scaleDescription: 'Particle concentration (µg/m³)',

  usAqi: 'US AQI',
  forecastHourOffset: '+{hours}h',
  tilePm: 'PM2.5 / PM10',
  pm10Label: 'PM10: {value}',
  tileGases: 'Ozone (O₃) / NO₂',
  no2Label: 'NO₂: {value}',
  cleanestWindow: 'Cleanest window',
  cleanestWindowSub: 'Lowest 3-hour AQI today',
  cleanestWindowValue: '{start}–{end} (AQI ~{aqi})',
  pollenPeak: 'Pollen (24h peak)',
  pollenTypes: 'Grass · Birch · Ragweed',
  pollenNone: 'Low / N/A',
  pollenLow: 'Low ({value} gr/m³)',
  pollenModerate: 'Moderate ({value} gr/m³)',
  pollenHigh: 'High ({value} gr/m³)',

  showAqiChart: '48-hour AQI chart',
  hideAqiChart: 'Hide 48h AQI chart',
  aqiChartTitle: '48-Hour US AQI Forecast',
  aqiPeak: 'Peak {value}',
  aqiBarTooltip: '{time}: AQI {value}',

  aqiUnknown: 'Unknown',
  aqiGood: 'Good',
  aqiModerate: 'Moderate',
  aqiSensitive: 'Unhealthy (Sensitive)',
  aqiUnhealthy: 'Unhealthy',
  aqiVeryUnhealthy: 'Very Unhealthy',
  aqiHazardous: 'Hazardous',

  timelineLabel: 'Air quality forecast timeline',
  forecastHourLabel: 'Forecast hour',
  dockMeta: 'GEFS-Aerosols · {count} active fires',

  wildfireFallback: 'Wildfire',

  sourceGefsAgency: 'U.S. Government Public Domain',
  sourceGefsScope: 'Global 5-day PM2.5, PM10, and dust concentration grids',
  sourceOpenMeteoScope: 'Hourly US AQI, PM2.5, PM10, Ozone (O₃), NO₂, and UV index for any place',
  sourceEonetName: 'NASA EONET Wildfires',
  sourceEonetScope: 'Active global wildfire event locations',
} as const;

export type AirMessageKey = keyof typeof messages;
export type AirMessages = Record<AirMessageKey, string>;
