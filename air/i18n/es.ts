import type { AirMessages } from './en';

export const messages: AirMessages = {
  title: 'The Air, Probably',
  subtitle: 'ICA, humo e incendios',

  railFires: 'Incendios',
  railFiresLabel: 'Mostrar u ocultar incendios activos',
  railLayersLabel: 'Capas de calidad del aire',
  layerPm25Short: 'PM2.5',
  layerPm10Short: 'PM10',
  layerDustShort: 'Polvo',

  layerPm25: 'Partículas finas (PM2.5)',
  layerPm10: 'Partículas gruesas (PM10)',
  layerDust: 'Columnas de polvo superficial',
  layerSourceGefs: 'GEFS-Aerosols 0.25°',

  scaleUnit: 'µg/m³',
  scaleDescription: 'Concentración de partículas (µg/m³)',

  usAqi: 'US AQI',
  forecastHourOffset: '+{hours}h',
  tilePm: 'PM2.5 / PM10',
  pm10Label: 'PM10: {value}',
  tileGases: 'Ozono (O₃) / NO₂',
  no2Label: 'NO₂: {value}',
  cleanestWindow: 'Franja más limpia',
  cleanestWindowSub: 'Menor AQI de 3 horas hoy',
  cleanestWindowValue: '{start}–{end} (AQI ~{aqi})',
  pollenPeak: 'Polen (pico 24h)',
  pollenTypes: 'Gramíneas · Abedul · Ambrosía',
  pollenNone: 'Bajo / N/D',
  pollenLow: 'Bajo ({value} gr/m³)',
  pollenModerate: 'Moderado ({value} gr/m³)',
  pollenHigh: 'Alto ({value} gr/m³)',

  showAqiChart: 'Gráfico AQI de 48h',
  hideAqiChart: 'Ocultar gráfico AQI de 48h',
  aqiChartTitle: 'Pronóstico US AQI a 48 horas',
  aqiPeak: 'Pico {value}',
  aqiBarTooltip: '{time}: AQI {value}',

  aqiUnknown: 'Desconocido',
  aqiGood: 'Buena',
  aqiModerate: 'Moderada',
  aqiSensitive: 'Dañina (Sensibles)',
  aqiUnhealthy: 'Dañina',
  aqiVeryUnhealthy: 'Muy dañina',
  aqiHazardous: 'Peligrosa',

  timelineLabel: 'Línea temporal de calidad del aire',
  forecastHourLabel: 'Hora de pronóstico',
  dockMeta: 'GEFS-Aerosols · {count} incendios activos',

  wildfireFallback: 'Incendio forestal',

  sourceGefsAgency: 'Dominio público del Gobierno de EE. UU.',
  sourceGefsScope: 'Mallas globales a 5 días de concentración de PM2.5, PM10 y polvo',
  sourceOpenMeteoScope: 'US AQI, PM2.5, PM10, ozono (O₃), NO₂ e índice UV por hora para cualquier lugar',
  sourceEonetName: 'NASA EONET Incendios',
  sourceEonetScope: 'Ubicaciones de incendios forestales activos en el mundo',
};
