import type { MountainMessages } from './en';

export const messages: MountainMessages = {
  appName: 'The Mountain, Probably',
  title: 'The Mountain, Probably — スキー・積雪・登山天気',
  subtitle: 'スキー・積雪・登山天気',

  modeSki: 'スキー',
  modeHike: '登山',

  railSnowDepth: '積雪',
  railSnowfall: '降雪',
  railGusts: '突風',
  railTemp: '気温',

  layerSnowDepth: '積雪深',
  layerSnowfall: '予想降雪量',
  layerGusts: '稜線の突風',
  layerTemp: '地上気温',
  layerSourceGfs: 'NOAA GFS 0.25°',

  unitCm: 'cm',
  unitIn: 'in',
  unitM: 'm',
  unitFt: 'ft',
  unitKmh: 'km/h',
  unitMph: 'mph',

  scaleSnowDepthDesc: '積雪深 (cm)',
  scaleSnowfallDesc: '予想累積降雪量 (cm)',
  scaleGustDesc: '突風 (m/s)',
  scaleTempDesc: '地上気温 (°C)',

  scoreHour: '{mode} {score}/100 · +{hour}h',

  skiDeepPowder: 'ディープパウダー',
  skiFreshSnow: '新雪',
  skiCrispGroomed: '圧雪・快適',
  skiWindHold: '強風運休リスク',
  skiWetSlushy: '湿雪・シャバ雪',
  skiThinCover: '積雪少・なし',

  snowQualityDryPowder: 'ドライパウダー',
  snowQualityPacked: '圧雪・締まり雪',
  snowQualityWetHeavy: '湿った重い雪',
  snowQualityIcyCrust: 'クラスト・凍結',
  snowQualityBare: '無雪',

  hikePrime: '絶好の登山日和',
  hikeGood: '良好なコンディション',
  hikeBreezyCool: '風強め・肌寒い',
  hikeStormRisk: '雷・荒天リスク',
  hikeHarsh: '厳しい気象条件',

  trailDryClear: '乾燥・視界良好',
  trailMuddy: 'ぬかるみ注意',
  trailIcySpikes: '凍結 — 軽アイゼン推奨',
  trailSnowy: '積雪ルート',
  trailHighUv: '乾燥・高山UV強',

  riskLow: '低',
  riskModerate: '中',
  riskHigh: '高',

  visClear: '良好',
  visFlatLight: 'フラットライト',
  visWhiteout: '視界不良',

  elevTitle: '標高別予報',
  elevFreezeLine: '雪線 {elev}',
  elevBase: '山麓',
  elevMid: '中腹',
  elevSummit: '山頂',
  phaseSnow: '雪',
  phaseMix: 'みぞれ',
  phaseRain: '雨',

  tileSnow24h: '24h / 72h 降雪',
  tileSnow7d: '7日間合計: {val}',
  tileBaseDepth: '積雪深',
  tileLiftWind: '稜線突風',
  tileLiftRisk: 'リフト停止リスク: {risk}',
  tileVisibility: '視界と光',
  tileCloudSub: '雲量 {pct}%',

  tileBestWindow: '今日の最適3時間',
  tileBestWindowSub: '本日スコア {score}/100',
  tileDaylight: '日照時間',
  tileSunsetSub: '日没 {time}',
  tileTrailCond: '登山道コンディション',
  tileLightningSub: '落雷リスク: {risk}',
  tileSummitWind: '山頂体感・UV',
  tileUvSub: 'UV {uv} · 突風 {gust}',

  showSkiWindow: '5日間スキー予報',
  hideSkiWindow: '5日間スキー予報を隠す',
  skiWindowTitle: '5日間スキー予報',
  showHikeWindow: '5日間登山予報',
  hideHikeWindow: '5日間登山予報を隠す',
  hikeWindowTitle: '5日間登山予報',
  windowBest: '最適: {time} ({score}/100)',
  windowBarTitle: '{time}: {score}/100',

  linkDriveTrip: 'The Trip でアクセス道路の天気を見る',
  linkSmokeAir: 'The Air で煙と大気質を見る',

  timelineAria: '山岳予報タイムライン',
  forecastHourAria: '予報時刻',
  forecastHourOffset: '+{hour}h',

  sourceGfsName: 'NOAA GFS 0.25°',
  sourceGfsAgency: '米国政府パブリックドメイン',
  sourceGfsScope: '世界7日間の積雪深・降雪・突風・気温グリッド',
  sourceOpenMeteoName: 'Open-Meteo Forecast',
  sourceOpenMeteoAgency: 'CC BY 4.0',
  sourceOpenMeteoScope: '1時間ごとの標高・凍結高度・降雪・風・CAPE・UV・日照',
};
