import type { MountainMessages } from './en';

export const messages: MountainMessages = {
  appName: 'The Mountain, Probably',
  title: 'The Mountain, Probably — Esqui, Neve e Trilhas',
  subtitle: 'Esqui, Neve e Trilhas',

  modeSki: 'Esqui',
  modeHike: 'Trilha',

  railSnowDepth: 'Neve',
  railSnowfall: 'Nevada',
  railGusts: 'Rajadas',
  railTemp: 'Temp',

  layerSnowDepth: 'Profundidade de neve',
  layerSnowfall: 'Neve prevista',
  layerGusts: 'Rajadas no cume',
  layerTemp: 'Temperatura',
  layerSourceGfs: 'NOAA GFS 0.25°',

  unitCm: 'cm',
  unitIn: 'pol',
  unitM: 'm',
  unitFt: 'ft',
  unitKmh: 'km/h',
  unitMph: 'mph',

  scaleSnowDepthDesc: 'Profundidade de neve no solo (cm)',
  scaleSnowfallDesc: 'Acumulado de neve previsto (cm)',
  scaleGustDesc: 'Rajadas de vento (m/s)',
  scaleTempDesc: 'Temperatura superficial (°C)',

  scoreHour: '{mode} {score}/100 · +{hour}h',

  skiDeepPowder: 'Powder profundo',
  skiFreshSnow: 'Neve fresca',
  skiCrispGroomed: 'Pistas firmes',
  skiWindHold: 'Risco de vento forte',
  skiWetSlushy: 'Úmida / pesada',
  skiThinCover: 'Pouca ou sem neve',

  snowQualityDryPowder: 'Powder seco',
  snowQualityPacked: 'Compacta / firme',
  snowQualityWetHeavy: 'Úmida / pesada',
  snowQualityIcyCrust: 'Crosta / gelo',
  snowQualityBare: 'Solo sem neve',

  hikePrime: 'Janela ideal',
  hikeGood: 'Boas condições',
  hikeBreezyCool: 'Ventoso / fresco',
  hikeStormRisk: 'Risco de tempestade',
  hikeHarsh: 'Condições severas',

  trailDryClear: 'Seca e limpa',
  trailMuddy: 'Provável lama',
  trailIcySpikes: 'Gelo — leve crampons',
  trailSnowy: 'Trilha nevada',
  trailHighUv: 'Seca · UV alpino alto',

  riskLow: 'Baixo',
  riskModerate: 'Moderado',
  riskHigh: 'Alto',

  visClear: 'Boa',
  visFlatLight: 'Luz difusa',
  visWhiteout: 'Baixa visibilidade',

  elevTitle: 'Perfil de altitude',
  elevFreezeLine: 'Linha de neve {elev}',
  elevBase: 'Base',
  elevMid: 'Meio',
  elevSummit: 'Cume',
  phaseSnow: 'Neve',
  phaseMix: 'Mista',
  phaseRain: 'Chuva',

  tileSnow24h: 'Neve 24h / 72h',
  tileSnow7d: 'Total 7d: {val}',
  tileBaseDepth: 'Profundidade',
  tileLiftWind: 'Rajadas no cume',
  tileLiftRisk: 'Risco teleférico: {risk}',
  tileVisibility: 'Visibilidade e luz',
  tileCloudSub: 'Nuvens {pct}%',

  tileBestWindow: 'Melhor janela 3h',
  tileBestWindowSub: 'Nota {score}/100 hoje',
  tileDaylight: 'Luz do dia',
  tileSunsetSub: 'Pôr do sol {time}',
  tileTrailCond: 'Condição da trilha',
  tileLightningSub: 'Risco de raios: {risk}',
  tileSummitWind: 'Vento e UV no cume',
  tileUvSub: 'UV {uv} · Rajadas {gust}',

  showSkiWindow: 'Janela de esqui 5 dias',
  hideSkiWindow: 'Ocultar janela de esqui',
  skiWindowTitle: 'Janela de esqui 5 dias',
  showHikeWindow: 'Janela de trilha 5 dias',
  hideHikeWindow: 'Ocultar janela de trilha',
  hikeWindowTitle: 'Janela de trilha 5 dias',
  windowBest: 'Melhor: {time} ({score}/100)',
  windowBarTitle: '{time}: {score}/100',

  linkDriveTrip: 'Ver estrada no The Trip',
  linkSmokeAir: 'Ver fumaça e AQI no The Air',

  timelineAria: 'Linha do tempo da montanha',
  forecastHourAria: 'Hora da previsão',
  forecastHourOffset: '+{hour}h',

  sourceGfsName: 'NOAA GFS 0.25°',
  sourceGfsAgency: 'Domínio público dos EUA',
  sourceGfsScope: 'Grades globais de 7 dias de neve, rajadas e temperatura',
  sourceOpenMeteoName: 'Open-Meteo Forecast',
  sourceOpenMeteoAgency: 'CC BY 4.0',
  sourceOpenMeteoScope: 'Altitude horária, nível de congelamento, neve, vento, CAPE, UV e luz',
};
