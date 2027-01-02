import type { MountainMessages } from './en';

export const messages: MountainMessages = {
  appName: 'The Mountain, Probably',
  title: 'The Mountain, Probably — Sci, Neve ed Escursioni',
  subtitle: 'Sci, Neve ed Escursioni',

  modeSki: 'Sci',
  modeHike: 'Trekking',

  railSnowDepth: 'Neve',
  railSnowfall: 'Fresca',
  railGusts: 'Raffiche',
  railTemp: 'Temp',

  layerSnowDepth: 'Altezza neve',
  layerSnowfall: 'Nevicata prevista',
  layerGusts: 'Raffiche in cresta',
  layerTemp: 'Temperatura',
  layerSourceGfs: 'NOAA GFS 0.25°',

  unitCm: 'cm',
  unitIn: 'in',
  unitM: 'm',
  unitFt: 'ft',
  unitKmh: 'km/h',
  unitMph: 'mph',

  scaleSnowDepthDesc: 'Altezza neve al suolo (cm)',
  scaleSnowfallDesc: 'Neve prevista accumulata (cm)',
  scaleGustDesc: 'Raffiche di vento (m/s)',
  scaleTempDesc: 'Temperatura superficiale (°C)',

  scoreHour: '{mode} {score}/100 · +{hour}h',

  skiDeepPowder: 'Powder profonda',
  skiFreshSnow: 'Neve fresca',
  skiCrispGroomed: 'Piste compatte',
  skiWindHold: 'Rischio chiusura impianti',
  skiWetSlushy: 'Umida / papposa',
  skiThinCover: 'Poca o nessuna neve',

  snowQualityDryPowder: 'Polvere asciutta',
  snowQualityPacked: 'Compatta / battuta',
  snowQualityWetHeavy: 'Umida / pesante',
  snowQualityIcyCrust: 'Crosta / ghiaccio',
  snowQualityBare: 'Terreno scoperto',

  hikePrime: 'Finestra ideale',
  hikeGood: 'Buone condizioni',
  hikeBreezyCool: 'Ventoso / fresco',
  hikeStormRisk: 'Rischio temporali',
  hikeHarsh: 'Condizioni dure',

  trailDryClear: 'Asciutto e limpido',
  trailMuddy: 'Probabile fango',
  trailIcySpikes: 'Ghiaccio — porta ramponcini',
  trailSnowy: 'Sentiero innevato',
  trailHighUv: 'Asciutto · UV alpino alto',

  riskLow: 'Basso',
  riskModerate: 'Moderato',
  riskHigh: 'Alto',

  visClear: 'Buona',
  visFlatLight: 'Luce piatta',
  visWhiteout: 'Scarsa visibilità',

  elevTitle: 'Profilo altimetrico',
  elevFreezeLine: 'Quota neve {elev}',
  elevBase: 'Base',
  elevMid: 'Media',
  elevSummit: 'Vetta',
  phaseSnow: 'Neve',
  phaseMix: 'Mista',
  phaseRain: 'Pioggia',

  tileSnow24h: 'Neve 24h / 72h',
  tileSnow7d: 'Totale 7g: {val}',
  tileBaseDepth: 'Altezza neve',
  tileLiftWind: 'Raffiche in cresta',
  tileLiftRisk: 'Rischio impianti: {risk}',
  tileVisibility: 'Visibilità e luce',
  tileCloudSub: 'Nuvolosità {pct}%',

  tileBestWindow: 'Miglior fascia 3h',
  tileBestWindowSub: 'Punteggio {score}/100 oggi',
  tileDaylight: 'Luce diurna',
  tileSunsetSub: 'Tramonto {time}',
  tileTrailCond: 'Stato sentiero',
  tileLightningSub: 'Rischio fulmini: {risk}',
  tileSummitWind: 'Vento e UV vetta',
  tileUvSub: 'UV {uv} · Raffiche {gust}',

  showSkiWindow: 'Finestra sci 5 giorni',
  hideSkiWindow: 'Nascondi finestra sci',
  skiWindowTitle: 'Finestra sci 5 giorni',
  showHikeWindow: 'Finestra trekking 5 giorni',
  hideHikeWindow: 'Nascondi finestra trekking',
  hikeWindowTitle: 'Finestra trekking 5 giorni',
  windowBest: 'Migliore: {time} ({score}/100)',
  windowBarTitle: '{time}: {score}/100',

  linkDriveTrip: 'Controlla il viaggio in The Trip',
  linkSmokeAir: 'Controlla fumo e AQI in The Air',

  timelineAria: 'Linea temporale montagna',
  forecastHourAria: 'Ora previsione',
  forecastHourOffset: '+{hour}h',

  sourceGfsName: 'NOAA GFS 0.25°',
  sourceGfsAgency: 'Pubblico dominio USA',
  sourceGfsScope: 'Griglie globali 7 giorni di neve, raffiche e temperatura',
  sourceOpenMeteoName: 'Open-Meteo Forecast',
  sourceOpenMeteoAgency: 'CC BY 4.0',
  sourceOpenMeteoScope: 'Quota oraria, zero termico, neve, vento, CAPE, UV e luce',
};
