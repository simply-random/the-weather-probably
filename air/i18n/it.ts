import type { AirMessages } from './en';

export const messages: AirMessages = {
  title: 'The Air, Probably',
  subtitle: 'IQA, fumo e incendi',

  railFires: 'Incendi',
  railFiresLabel: 'Mostra o nascondi incendi attivi',
  railLayersLabel: 'Livelli qualità dell’aria',
  layerPm25Short: 'PM2.5',
  layerPm10Short: 'PM10',
  layerDustShort: 'Polvere',

  layerPm25: 'Particolato fine (PM2.5)',
  layerPm10: 'Particolato grossolano (PM10)',
  layerDust: 'Pennacchi di polvere al suolo',
  layerSourceGefs: 'GEFS-Aerosols 0,25°',

  scaleUnit: 'µg/m³',
  scaleDescription: 'Concentrazione di particolato (µg/m³)',

  usAqi: 'US AQI',
  forecastHourOffset: '+{hours}h',
  tilePm: 'PM2.5 / PM10',
  pm10Label: 'PM10: {value}',
  tileGases: 'Ozono (O₃) / NO₂',
  no2Label: 'NO₂: {value}',
  cleanestWindow: 'Fascia più pulita',
  cleanestWindowSub: 'AQI medio su 3 ore più basso oggi',
  cleanestWindowValue: '{start}–{end} (AQI ~{aqi})',
  pollenPeak: 'Pollini (picco 24h)',
  pollenTypes: 'Graminacee · Betulla · Ambrosia',
  pollenNone: 'Basso / N/D',
  pollenLow: 'Basso ({value} gr/m³)',
  pollenModerate: 'Moderato ({value} gr/m³)',
  pollenHigh: 'Alto ({value} gr/m³)',

  showAqiChart: 'Grafico AQI 48 ore',
  hideAqiChart: 'Nascondi grafico AQI 48h',
  aqiChartTitle: 'Previsione US AQI a 48 ore',
  aqiPeak: 'Picco {value}',
  aqiBarTooltip: '{time}: AQI {value}',

  aqiUnknown: 'Sconosciuto',
  aqiGood: 'Buona',
  aqiModerate: 'Moderata',
  aqiSensitive: 'Insalubre (Sensibili)',
  aqiUnhealthy: 'Insalubre',
  aqiVeryUnhealthy: 'Molto insalubre',
  aqiHazardous: 'Pericolosa',

  timelineLabel: 'Sequenza temporale qualità dell’aria',
  forecastHourLabel: 'Ora di previsione',
  dockMeta: 'GEFS-Aerosols · {count} incendi attivi',

  wildfireFallback: 'Incendio boschivo',

  sourceGefsAgency: 'Pubblico dominio del Governo USA',
  sourceGefsScope: 'Griglie globali a 5 giorni di concentrazione di PM2.5, PM10 e polvere',
  sourceOpenMeteoScope: 'US AQI, PM2.5, PM10, ozono (O₃), NO₂ e indice UV orari per ogni località',
  sourceEonetName: 'NASA EONET Incendi',
  sourceEonetScope: 'Posizioni degli incendi boschivi attivi nel mondo',
};
