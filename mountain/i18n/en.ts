export const messages = {
  appName: 'The Mountain, Probably',
  title: 'The Mountain, Probably — Ski, Snow & Alpine Hiking',
  subtitle: 'Ski, Snow & Alpine Hiking',

  modeSki: 'Ski',
  modeHike: 'Hike',

  railSnowDepth: 'Snow',
  railSnowfall: 'Powder',
  railGusts: 'Gusts',
  railTemp: 'Temp',

  layerSnowDepth: 'Snow Depth',
  layerSnowfall: 'Forecast Snowfall',
  layerGusts: 'Ridge Wind Gusts',
  layerTemp: 'Surface Temperature',
  layerSourceGfs: 'NOAA GFS 0.25°',

  unitCm: 'cm',
  unitIn: 'in',
  unitM: 'm',
  unitFt: 'ft',
  unitKmh: 'km/h',
  unitMph: 'mph',

  scaleSnowDepthDesc: 'Snow depth on ground (cm)',
  scaleSnowfallDesc: 'Forecast snowfall total (cm)',
  scaleGustDesc: 'Wind gusts (m/s)',
  scaleTempDesc: 'Surface temperature (°C)',

  scoreHour: '{mode} {score}/100 · +{hour}h',

  skiDeepPowder: 'Deep Powder',
  skiFreshSnow: 'Fresh Snow',
  skiCrispGroomed: 'Crisp & Groomed',
  skiWindHold: 'Wind-Hold Risk',
  skiWetSlushy: 'Wet / Slushy',
  skiThinCover: 'Thin / No Snow',

  snowQualityDryPowder: 'Dry powder',
  snowQualityPacked: 'Packed / chalk',
  snowQualityWetHeavy: 'Wet / heavy',
  snowQualityIcyCrust: 'Freeze-thaw crust',
  snowQualityBare: 'Bare ground',

  hikePrime: 'Prime Trail Window',
  hikeGood: 'Good Conditions',
  hikeBreezyCool: 'Breezy / Cool',
  hikeStormRisk: 'Storm / Lightning Risk',
  hikeHarsh: 'Harsh / Exposed',

  trailDryClear: 'Dry & clear',
  trailMuddy: 'Likely muddy',
  trailIcySpikes: 'Icy — pack microspikes',
  trailSnowy: 'Snow-covered trail',
  trailHighUv: 'Dry · high alpine UV',

  riskLow: 'Low',
  riskModerate: 'Moderate',
  riskHigh: 'High',

  visClear: 'Clear',
  visFlatLight: 'Flat light',
  visWhiteout: 'Low visibility',

  elevTitle: 'Elevation Profile',
  elevFreezeLine: 'Snow line {elev}',
  elevBase: 'Base',
  elevMid: 'Mid',
  elevSummit: 'Summit',
  phaseSnow: 'Snow',
  phaseMix: 'Mix',
  phaseRain: 'Rain',

  tileSnow24h: '24h / 72h Snow',
  tileSnow7d: '7d total: {val}',
  tileBaseDepth: 'Snow Depth',
  tileLiftWind: 'Ridge Gusts',
  tileLiftRisk: 'Lift-hold risk: {risk}',
  tileVisibility: 'Visibility & Light',
  tileCloudSub: 'Cloud cover {pct}%',

  tileBestWindow: 'Best 3h Window',
  tileBestWindowSub: 'Score {score}/100 today',
  tileDaylight: 'Daylight',
  tileSunsetSub: 'Sunset {time}',
  tileTrailCond: 'Trail Condition',
  tileLightningSub: 'Lightning risk: {risk}',
  tileSummitWind: 'Summit Wind & UV',
  tileUvSub: 'UV {uv} · Gusts {gust}',

  showSkiWindow: '5-day snow & ski window',
  hideSkiWindow: 'Hide 5-day ski window',
  skiWindowTitle: '5-Day Ski Window',
  showHikeWindow: '5-day hiking window',
  hideHikeWindow: 'Hide 5-day hiking window',
  hikeWindowTitle: '5-Day Hiking Window',
  windowBest: 'Best: {time} ({score}/100)',
  windowBarTitle: '{time}: {score}/100',

  linkDriveTrip: 'Check drive weather in The Trip',
  linkSmokeAir: 'Check smoke & AQI in The Air',

  timelineAria: 'Mountain forecast timeline',
  forecastHourAria: 'Forecast hour',
  forecastHourOffset: '+{hour}h',

  sourceGfsName: 'NOAA GFS 0.25°',
  sourceGfsAgency: 'U.S. Government Public Domain',
  sourceGfsScope: 'Global 7-day snow depth, snowfall, wind gusts, temperature, and point-block forecasts',
  avalancheTitle: 'Avalanche Danger',
  avalancheOverlay: 'US Avalanche Danger Zones',
  avalancheBulletin: 'Read official avalanche forecast',
  sourceTerrariumName: 'AWS Terrain Tiles',
  sourceTerrariumAgency: 'Public Domain / AWS Open Data',
  sourceTerrariumScope: 'Global elevation DEM and topographic hillshade tiles',
  sourceNacName: 'USFS National Avalanche Center',
  sourceNacAgency: 'U.S. Government Public Domain',
  sourceNacScope: 'Active US backcountry avalanche danger zones and bulletins',
} as const;

export type MountainMessageKey = keyof typeof messages;
export type MountainMessages = Record<MountainMessageKey, string>;
