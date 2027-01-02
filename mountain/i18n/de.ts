import type { MountainMessages } from './en';

export const messages: MountainMessages = {
  appName: 'The Mountain, Probably',
  title: 'The Mountain, Probably — Ski, Schnee & Bergwandern',
  subtitle: 'Ski, Schnee & Bergwandern',

  modeSki: 'Ski',
  modeHike: 'Wandern',

  railSnowDepth: 'Schnee',
  railSnowfall: 'Neuschnee',
  railGusts: 'Böen',
  railTemp: 'Temp',

  layerSnowDepth: 'Schneehöhe',
  layerSnowfall: 'Neuschnee-Prognose',
  layerGusts: 'Grat-Windböen',
  layerTemp: 'Temperatur',
  layerSourceGfs: 'NOAA GFS 0.25°',

  unitCm: 'cm',
  unitIn: 'Zoll',
  unitM: 'm',
  unitFt: 'ft',
  unitKmh: 'km/h',
  unitMph: 'mph',

  scaleSnowDepthDesc: 'Schneehöhe am Boden (cm)',
  scaleSnowfallDesc: 'Prognostizierter Neuschnee (cm)',
  scaleGustDesc: 'Windböen (m/s)',
  scaleTempDesc: 'Temperatur (°C)',

  scoreHour: '{mode} {score}/100 · +{hour}h',

  skiDeepPowder: 'Tiefer Powder',
  skiFreshSnow: 'Neuschnee',
  skiCrispGroomed: 'Griffig & präpariert',
  skiWindHold: 'Windstopp-Risiko',
  skiWetSlushy: 'Nass / Sulzig',
  skiThinCover: 'Wenig / kein Schnee',

  snowQualityDryPowder: 'Trockener Powder',
  snowQualityPacked: 'Kompakt / griffig',
  snowQualityWetHeavy: 'Nass / schwer',
  snowQualityIcyCrust: 'Harsch / Eis',
  snowQualityBare: 'Aper / schneefrei',

  hikePrime: 'Top-Wanderfenster',
  hikeGood: 'Gute Bedingungen',
  hikeBreezyCool: 'Windig / kühl',
  hikeStormRisk: 'Gewitter- & Blitzrisiko',
  hikeHarsh: 'Rau / exponiert',

  trailDryClear: 'Trocken & klar',
  trailMuddy: 'Wahrscheinlich matschig',
  trailIcySpikes: 'Eisig — Grödel einpacken',
  trailSnowy: 'Schneebedeckter Weg',
  trailHighUv: 'Trocken · hohe alpine UV',

  riskLow: 'Gering',
  riskModerate: 'Mäßig',
  riskHigh: 'Hoch',

  visClear: 'Klar',
  visFlatLight: 'Diffuses Licht',
  visWhiteout: 'Schlechte Sicht',

  elevTitle: 'Höhenprofil',
  elevFreezeLine: 'Schneegrenze {elev}',
  elevBase: 'Tal',
  elevMid: 'Mitte',
  elevSummit: 'Gipfel',
  phaseSnow: 'Schnee',
  phaseMix: 'Mix',
  phaseRain: 'Regen',

  tileSnow24h: '24h / 72h Schnee',
  tileSnow7d: '7 Tage gesamt: {val}',
  tileBaseDepth: 'Schneehöhe',
  tileLiftWind: 'Grat-Böen',
  tileLiftRisk: 'Liftstopp-Risiko: {risk}',
  tileVisibility: 'Sicht & Licht',
  tileCloudSub: 'Bewölkung {pct}%',

  tileBestWindow: 'Bestes 3h-Fenster',
  tileBestWindowSub: 'Bewertung {score}/100 heute',
  tileDaylight: 'Tageslicht',
  tileSunsetSub: 'Sonnenuntergang {time}',
  tileTrailCond: 'Wegzustand',
  tileLightningSub: 'Blitzrisiko: {risk}',
  tileSummitWind: 'Gipfelwind & UV',
  tileUvSub: 'UV {uv} · Böen {gust}',

  showSkiWindow: '5-Tage-Skifenster',
  hideSkiWindow: '5-Tage-Skifenster ausblenden',
  skiWindowTitle: '5-Tage-Skifenster',
  showHikeWindow: '5-Tage-Wanderfenster',
  hideHikeWindow: '5-Tage-Wanderfenster ausblenden',
  hikeWindowTitle: '5-Tage-Wanderfenster',
  windowBest: 'Bestes: {time} ({score}/100)',
  windowBarTitle: '{time}: {score}/100',

  linkDriveTrip: 'Anfahrt in The Trip prüfen',
  linkSmokeAir: 'Rauch & AQI in The Air prüfen',

  timelineAria: 'Bergwetter-Zeitleiste',
  forecastHourAria: 'Vorhersagestunde',
  forecastHourOffset: '+{hour}h',

  sourceGfsName: 'NOAA GFS 0.25°',
  sourceGfsAgency: 'US-Regierung, gemeinfrei',
  sourceGfsScope: 'Globale 7-Tage-Gitter für Schneehöhe, Neuschnee, Windböen und Temperatur',
  sourceOpenMeteoName: 'Open-Meteo Vorhersage',
  sourceOpenMeteoAgency: 'CC BY 4.0',
  sourceOpenMeteoScope: 'Stündliche Höhe, Nullgradgrenze, Neuschnee, Wind, CAPE, UV und Tageslicht',
};
