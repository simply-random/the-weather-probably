import type { AirMessages } from './en';

export const messages: AirMessages = {
  title: 'The Air, Probably',
  subtitle: 'IQA, fumée & incendies',

  railFires: 'Feux',
  railFiresLabel: 'Afficher ou masquer les feux actifs',
  railLayersLabel: 'Couches de qualité de l’air',
  layerPm25Short: 'PM2,5',
  layerPm10Short: 'PM10',
  layerDustShort: 'Poussière',

  layerPm25: 'Particules fines (PM2,5)',
  layerPm10: 'Particules grossières (PM10)',
  layerDust: 'Panaches de poussière au sol',
  layerSourceGefs: 'GEFS-Aerosols 0,25°',

  scaleUnit: 'µg/m³',
  scaleDescription: 'Concentration de particules (µg/m³)',

  usAqi: 'US AQI',
  forecastHourOffset: '+{hours}h',
  tilePm: 'PM2,5 / PM10',
  pm10Label: 'PM10 : {value}',
  tileGases: 'Ozone (O₃) / NO₂',
  no2Label: 'NO₂ : {value}',
  cleanestWindow: 'Créneau le plus propre',
  cleanestWindowSub: 'AQI sur 3h le plus bas aujourd’hui',
  cleanestWindowValue: '{start}–{end} (AQI ~{aqi})',
  pollenPeak: 'Pollen (pic 24h)',
  pollenTypes: 'Graminées · Bouleau · Ambroisie',
  pollenNone: 'Faible / N/D',
  pollenLow: 'Faible ({value} gr/m³)',
  pollenModerate: 'Modéré ({value} gr/m³)',
  pollenHigh: 'Élevé ({value} gr/m³)',

  showAqiChart: 'Graphique AQI 48h',
  hideAqiChart: 'Masquer le graphique AQI 48h',
  aqiChartTitle: 'Prévision US AQI sur 48 heures',
  aqiPeak: 'Pic {value}',
  aqiBarTooltip: '{time} : AQI {value}',

  aqiUnknown: 'Inconnu',
  aqiGood: 'Bon',
  aqiModerate: 'Modéré',
  aqiSensitive: 'Mauvais (Sensibles)',
  aqiUnhealthy: 'Mauvais',
  aqiVeryUnhealthy: 'Très mauvais',
  aqiHazardous: 'Dangereux',

  timelineLabel: 'Frise chronologique de qualité de l’air',
  forecastHourLabel: 'Échéance de prévision',
  dockMeta: 'GEFS-Aerosols · {count} feux actifs',

  wildfireFallback: 'Feu de forêt',

  sourceGefsAgency: 'Domaine public du gouvernement américain',
  sourceGefsScope: 'Grilles mondiales à 5 jours des concentrations de PM2,5, PM10 et poussière',
  sourceOpenMeteoScope: 'US AQI, PM2,5, PM10, ozone (O₃), NO₂ et indice UV horaires partout',
  sourceEonetName: 'NASA EONET Incendies',
  sourceEonetScope: 'Emplacements des feux de forêt actifs dans le monde',
};
