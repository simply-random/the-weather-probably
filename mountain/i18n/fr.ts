import type { MountainMessages } from './en';

export const messages: MountainMessages = {
  appName: 'The Mountain, Probably',
  title: 'The Mountain, Probably — Ski, Neige & Randonnée',
  subtitle: 'Ski, Neige & Randonnée',

  modeSki: 'Ski',
  modeHike: 'Rando',

  railSnowDepth: 'Neige',
  railSnowfall: 'Poudreuse',
  railGusts: 'Rafales',
  railTemp: 'Temp',

  layerSnowDepth: 'Hauteur de neige',
  layerSnowfall: 'Chutes de neige prévues',
  layerGusts: 'Rafales sur les crêtes',
  layerTemp: 'Température',
  layerSourceGfs: 'NOAA GFS 0.25°',

  unitCm: 'cm',
  unitIn: 'po',
  unitM: 'm',
  unitFt: 'pi',
  unitKmh: 'km/h',
  unitMph: 'mph',

  scaleSnowDepthDesc: 'Hauteur de neige au sol (cm)',
  scaleSnowfallDesc: 'Cumul de neige prévu (cm)',
  scaleGustDesc: 'Rafales de vent (m/s)',
  scaleTempDesc: 'Température de surface (°C)',

  scoreHour: '{mode} {score}/100 · +{hour}h',

  skiDeepPowder: 'Grosse poudreuse',
  skiFreshSnow: 'Neige fraîche',
  skiCrispGroomed: 'Damée & ferme',
  skiWindHold: 'Risque arrêt remontées',
  skiWetSlushy: 'Humide / soupe',
  skiThinCover: 'Enneigement faible',

  snowQualityDryPowder: 'Poudreuse sèche',
  snowQualityPacked: 'Tassée / ferme',
  snowQualityWetHeavy: 'Humide / lourde',
  snowQualityIcyCrust: 'Croûtée / glacée',
  snowQualityBare: 'Sol nu',

  hikePrime: 'Créneau idéal',
  hikeGood: 'Bonnes conditions',
  hikeBreezyCool: 'Venteux / frais',
  hikeStormRisk: 'Risque orageux',
  hikeHarsh: 'Conditions rudes',

  trailDryClear: 'Sec et dégagé',
  trailMuddy: 'Probablement boueux',
  trailIcySpikes: 'Verglas — prévoir crampons',
  trailSnowy: 'Sentier enneigé',
  trailHighUv: 'Sec · UV alpin élevé',

  riskLow: 'Faible',
  riskModerate: 'Modéré',
  riskHigh: 'Élevé',

  visClear: 'Dégagée',
  visFlatLight: 'Jour blanc',
  visWhiteout: 'Visibilité réduite',

  elevTitle: 'Profil d’altitude',
  elevFreezeLine: 'Limite pluie-neige {elev}',
  elevBase: 'Bas',
  elevMid: 'Milieu',
  elevSummit: 'Sommet',
  phaseSnow: 'Neige',
  phaseMix: 'Mixte',
  phaseRain: 'Pluie',

  tileSnow24h: 'Neige 24h / 72h',
  tileSnow7d: 'Total 7 jours : {val}',
  tileBaseDepth: 'Hauteur neige',
  tileLiftWind: 'Rafales crêtes',
  tileLiftRisk: 'Risque vent : {risk}',
  tileVisibility: 'Visibilité & lumière',
  tileCloudSub: 'Nébulosité {pct}%',

  tileBestWindow: 'Meilleur créneau 3h',
  tileBestWindowSub: 'Score {score}/100 aujourd’hui',
  tileDaylight: 'Lumière du jour',
  tileSunsetSub: 'Coucher {time}',
  tileTrailCond: 'État du sentier',
  tileLightningSub: 'Risque foudre : {risk}',
  tileSummitWind: 'Vent & UV sommet',
  tileUvSub: 'UV {uv} · Rafales {gust}',

  showSkiWindow: 'Fenêtre ski 5 jours',
  hideSkiWindow: 'Masquer fenêtre ski',
  skiWindowTitle: 'Fenêtre ski 5 jours',
  showHikeWindow: 'Fenêtre rando 5 jours',
  hideHikeWindow: 'Masquer fenêtre rando',
  hikeWindowTitle: 'Fenêtre rando 5 jours',
  windowBest: 'Meilleur : {time} ({score}/100)',
  windowBarTitle: '{time} : {score}/100',

  linkDriveTrip: 'Voir la route dans The Trip',
  linkSmokeAir: 'Voir fumée & AQI dans The Air',

  timelineAria: 'Chronologie montagne',
  forecastHourAria: 'Heure de prévision',
  forecastHourOffset: '+{hour}h',

  sourceGfsName: 'NOAA GFS 0.25°',
  sourceGfsAgency: 'Domaine public américain',
  sourceGfsScope: 'Grilles mondiales 7 jours de neige, rafales et température',
  sourceOpenMeteoName: 'Open-Meteo Forecast',
  sourceOpenMeteoAgency: 'CC BY 4.0',
  sourceOpenMeteoScope: 'Altitude horaire, isotherme 0 °C, neige, vent, CAPE, UV et lumière',
};
