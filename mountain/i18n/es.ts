import type { MountainMessages } from './en';

export const messages: MountainMessages = {
  appName: 'The Mountain, Probably',
  title: 'The Mountain, Probably — Esquí, Nieve y Senderismo',
  subtitle: 'Esquí, Nieve y Senderismo',

  modeSki: 'Esquí',
  modeHike: 'Senderismo',

  railSnowDepth: 'Nieve',
  railSnowfall: 'Polvo',
  railGusts: 'Rachas',
  railTemp: 'Temp',

  layerSnowDepth: 'Espesor de nieve',
  layerSnowfall: 'Nevada prevista',
  layerGusts: 'Rachas en cumbre',
  layerTemp: 'Temperatura',
  layerSourceGfs: 'NOAA GFS 0.25°',

  unitCm: 'cm',
  unitIn: 'in',
  unitM: 'm',
  unitFt: 'ft',
  unitKmh: 'km/h',
  unitMph: 'mph',

  scaleSnowDepthDesc: 'Espesor de nieve en suelo (cm)',
  scaleSnowfallDesc: 'Nevada acumulada prevista (cm)',
  scaleGustDesc: 'Rachas de viento (m/s)',
  scaleTempDesc: 'Temperatura superficial (°C)',

  scoreHour: '{mode} {score}/100 · +{hour}h',

  skiDeepPowder: 'Nieve polvo profunda',
  skiFreshSnow: 'Nieve fresca',
  skiCrispGroomed: 'Pistas firmes',
  skiWindHold: 'Riesgo de cierre por viento',
  skiWetSlushy: 'Húmeda / primavera',
  skiThinCover: 'Poca o sin nieve',

  snowQualityDryPowder: 'Polvo seco',
  snowQualityPacked: 'Compacta / pisada',
  snowQualityWetHeavy: 'Húmeda / pesada',
  snowQualityIcyCrust: 'Costra / hielo',
  snowQualityBare: 'Suelo sin nieve',

  hikePrime: 'Ventana óptima',
  hikeGood: 'Buenas condiciones',
  hikeBreezyCool: 'Ventoso / fresco',
  hikeStormRisk: 'Riesgo de tormenta eléctrica',
  hikeHarsh: 'Condiciones duras',

  trailDryClear: 'Seco y despejado',
  trailMuddy: 'Probable barro',
  trailIcySpikes: 'Hielo — lleva crampones',
  trailSnowy: 'Sendero nevado',
  trailHighUv: 'Seco · UV alpino alto',

  riskLow: 'Bajo',
  riskModerate: 'Moderado',
  riskHigh: 'Alto',

  visClear: 'Despejado',
  visFlatLight: 'Luz plana',
  visWhiteout: 'Baja visibilidad',

  elevTitle: 'Perfil de altitud',
  elevFreezeLine: 'Cota de nieve {elev}',
  elevBase: 'Base',
  elevMid: 'Media',
  elevSummit: 'Cumbre',
  phaseSnow: 'Nieve',
  phaseMix: 'Mixta',
  phaseRain: 'Lluvia',

  tileSnow24h: 'Nieve 24h / 72h',
  tileSnow7d: 'Total 7 días: {val}',
  tileBaseDepth: 'Espesor',
  tileLiftWind: 'Rachas en cumbre',
  tileLiftRisk: 'Riesgo remontes: {risk}',
  tileVisibility: 'Visibilidad y luz',
  tileCloudSub: 'Nubosidad {pct}%',

  tileBestWindow: 'Mejor ventana 3h',
  tileBestWindowSub: 'Puntuación {score}/100 hoy',
  tileDaylight: 'Luz diurna',
  tileSunsetSub: 'Atardecer {time}',
  tileTrailCond: 'Estado del sendero',
  tileLightningSub: 'Riesgo de rayos: {risk}',
  tileSummitWind: 'Viento y UV en cumbre',
  tileUvSub: 'UV {uv} · Rachas {gust}',

  showSkiWindow: 'Ventana de esquí 5 días',
  hideSkiWindow: 'Ocultar ventana de esquí',
  skiWindowTitle: 'Ventana de esquí 5 días',
  showHikeWindow: 'Ventana de senderismo 5 días',
  hideHikeWindow: 'Ocultar ventana de senderismo',
  hikeWindowTitle: 'Ventana de senderismo 5 días',
  windowBest: 'Mejor: {time} ({score}/100)',
  windowBarTitle: '{time}: {score}/100',

  linkDriveTrip: 'Ver ruta en coche en The Trip',
  linkSmokeAir: 'Ver humo y AQI en The Air',

  timelineAria: 'Línea temporal de montaña',
  forecastHourAria: 'Hora de previsión',
  forecastHourOffset: '+{hour}h',

  sourceGfsName: 'NOAA GFS 0.25°',
  sourceGfsAgency: 'Dominio público EE. UU.',
  sourceGfsScope: 'Mallas globales de 7 días de espesor de nieve, nevada, rachas y temperatura',
  sourceOpenMeteoName: 'Open-Meteo Forecast',
  sourceOpenMeteoAgency: 'CC BY 4.0',
  sourceOpenMeteoScope: 'Altitud horaria, cota de nieve, nevada, viento, CAPE, UV y luz diurna',
};
