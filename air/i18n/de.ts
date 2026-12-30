import type { AirMessages } from './en';

export const messages: AirMessages = {
  title: 'The Air, Probably',
  subtitle: 'Luftqualität, Rauch & Brände',

  railFires: 'Brände',
  railFiresLabel: 'Aktive Waldbrände ein-/ausblenden',
  railLayersLabel: 'Luftqualitätsebenen',
  layerPm25Short: 'PM2,5',
  layerPm10Short: 'PM10',
  layerDustShort: 'Staub',

  layerPm25: 'Feinstaub (PM2,5)',
  layerPm10: 'Grobstaub (PM10)',
  layerDust: 'Bodennaher Staub',
  layerSourceGefs: 'GEFS-Aerosols 0,25°',

  scaleUnit: 'µg/m³',
  scaleDescription: 'Partikelkonzentration (µg/m³)',

  usAqi: 'US-AQI',
  forecastHourOffset: '+{hours}h',
  tilePm: 'PM2,5 / PM10',
  pm10Label: 'PM10: {value}',
  tileGases: 'Ozon (O₃) / NO₂',
  no2Label: 'NO₂: {value}',
  cleanestWindow: 'Sauberstes Zeitfenster',
  cleanestWindowSub: 'Niedrigster 3-Std.-AQI heute',
  cleanestWindowValue: '{start}–{end} (AQI ~{aqi})',
  pollenPeak: 'Pollen (24h-Spitze)',
  pollenTypes: 'Gräser · Birke · Ambrosia',
  pollenNone: 'Gering / k. A.',
  pollenLow: 'Gering ({value} Pollen/m³)',
  pollenModerate: 'Mäßig ({value} Pollen/m³)',
  pollenHigh: 'Hoch ({value} Pollen/m³)',

  showAqiChart: '48-Std.-AQI-Verlauf',
  hideAqiChart: '48-Std.-AQI-Verlauf ausblenden',
  aqiChartTitle: '48-Stunden US-AQI-Vorhersage',
  aqiPeak: 'Spitze {value}',
  aqiBarTooltip: '{time}: AQI {value}',

  aqiUnknown: 'Unbekannt',
  aqiGood: 'Gut',
  aqiModerate: 'Mäßig',
  aqiSensitive: 'Ungesund (Empfindliche)',
  aqiUnhealthy: 'Ungesund',
  aqiVeryUnhealthy: 'Sehr ungesund',
  aqiHazardous: 'Gefährlich',

  timelineLabel: 'Zeitachse der Luftqualitätsvorhersage',
  forecastHourLabel: 'Vorhersagestunde',
  dockMeta: 'GEFS-Aerosols · {count} aktive Brände',

  wildfireFallback: 'Waldbrand',

  sourceGefsAgency: 'US-Regierung (Gemeinfrei)',
  sourceGefsScope: 'Globale 5-Tage-Raster für PM2,5, PM10 und Staubkonzentration',
  sourceOpenMeteoScope: 'Stündlicher US-AQI, PM2,5, PM10, Ozon (O₃), NO₂ und UV-Index für jeden Ort',
  sourceEonetName: 'NASA EONET Waldbrände',
  sourceEonetScope: 'Standorte aktiver globaler Waldbrände',
};
