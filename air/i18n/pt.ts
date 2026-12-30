import type { AirMessages } from './en';

export const messages: AirMessages = {
  title: 'The Air, Probably',
  subtitle: 'IQA, fumaça e incêndios',

  railFires: 'Focos',
  railFiresLabel: 'Alternar incêndios ativos',
  railLayersLabel: 'Camadas de qualidade do ar',
  layerPm25Short: 'PM2.5',
  layerPm10Short: 'PM10',
  layerDustShort: 'Poeira',

  layerPm25: 'Partículas finas (PM2.5)',
  layerPm10: 'Partículas grossas (PM10)',
  layerDust: 'Plumas de poeira superficial',
  layerSourceGefs: 'GEFS-Aerosols 0,25°',

  scaleUnit: 'µg/m³',
  scaleDescription: 'Concentração de partículas (µg/m³)',

  usAqi: 'US AQI',
  forecastHourOffset: '+{hours}h',
  tilePm: 'PM2.5 / PM10',
  pm10Label: 'PM10: {value}',
  tileGases: 'Ozônio (O₃) / NO₂',
  no2Label: 'NO₂: {value}',
  cleanestWindow: 'Janela mais limpa',
  cleanestWindowSub: 'Menor AQI de 3 horas hoje',
  cleanestWindowValue: '{start}–{end} (AQI ~{aqi})',
  pollenPeak: 'Pólen (pico 24h)',
  pollenTypes: 'Gramíneas · Bétula · Ambrósia',
  pollenNone: 'Baixo / N/D',
  pollenLow: 'Baixo ({value} gr/m³)',
  pollenModerate: 'Moderado ({value} gr/m³)',
  pollenHigh: 'Alto ({value} gr/m³)',

  showAqiChart: 'Gráfico AQI de 48h',
  hideAqiChart: 'Ocultar gráfico AQI de 48h',
  aqiChartTitle: 'Previsão US AQI de 48 horas',
  aqiPeak: 'Pico {value}',
  aqiBarTooltip: '{time}: AQI {value}',

  aqiUnknown: 'Desconhecido',
  aqiGood: 'Boa',
  aqiModerate: 'Moderada',
  aqiSensitive: 'Ruim (Sensíveis)',
  aqiUnhealthy: 'Insalubre',
  aqiVeryUnhealthy: 'Muito insalubre',
  aqiHazardous: 'Perigosa',

  timelineLabel: 'Linha do tempo da qualidade do ar',
  forecastHourLabel: 'Hora da previsão',
  dockMeta: 'GEFS-Aerosols · {count} incêndios ativos',

  wildfireFallback: 'Incêndio florestal',

  sourceGefsAgency: 'Domínio público do Governo dos EUA',
  sourceGefsScope: 'Grades globais de 5 dias de concentração de PM2.5, PM10 e poeira',
  sourceOpenMeteoScope: 'US AQI, PM2.5, PM10, ozônio (O₃), NO₂ e índice UV por hora para qualquer local',
  sourceEonetName: 'NASA EONET Incêndios',
  sourceEonetScope: 'Localizações de incêndios florestais ativos no mundo',
};
