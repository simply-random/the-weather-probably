import type { AirMessages } from './en';

export const messages: AirMessages = {
  title: 'The Air, Probably',
  subtitle: '大気質・煙・山火事',

  railFires: '火災',
  railFiresLabel: '発生中の山火事を表示切替',
  railLayersLabel: '大気質レイヤー',
  layerPm25Short: 'PM2.5',
  layerPm10Short: 'PM10',
  layerDustShort: '黄砂',

  layerPm25: '微小粒子状物質 (PM2.5)',
  layerPm10: '粗大粒子状物質 (PM10)',
  layerDust: '地表ダスト・黄砂プルーム',
  layerSourceGefs: 'GEFS-Aerosols 0.25°',

  scaleUnit: 'µg/m³',
  scaleDescription: '粒子状物質濃度 (µg/m³)',

  usAqi: '米国 AQI',
  forecastHourOffset: '+{hours}時間',
  tilePm: 'PM2.5 / PM10',
  pm10Label: 'PM10: {value}',
  tileGases: 'オゾン (O₃) / NO₂',
  no2Label: 'NO₂: {value}',
  cleanestWindow: '最も澄んだ時間帯',
  cleanestWindowSub: '本日最小の3時間平均AQI',
  cleanestWindowValue: '{start}–{end} (AQI ~{aqi})',
  pollenPeak: '花粉 (24時間最大)',
  pollenTypes: 'イネ科 · シラカバ · ブタクサ',
  pollenNone: '低い / 該当なし',
  pollenLow: '低い ({value} 個/m³)',
  pollenModerate: 'やや多い ({value} 個/m³)',
  pollenHigh: '多い ({value} 個/m³)',

  showAqiChart: '48時間AQIグラフ',
  hideAqiChart: '48時間AQIグラフを隠す',
  aqiChartTitle: '48時間 米国AQI予報',
  aqiPeak: '最大 {value}',
  aqiBarTooltip: '{time}: AQI {value}',

  aqiUnknown: '不明',
  aqiGood: '良好',
  aqiModerate: '普通',
  aqiSensitive: '敏感な人に不健康',
  aqiUnhealthy: '不健康',
  aqiVeryUnhealthy: '非常に不健康',
  aqiHazardous: '危険',

  timelineLabel: '大気質予報タイムライン',
  forecastHourLabel: '予報時間',
  dockMeta: 'GEFS-Aerosols · 発生中の火災 {count}件',

  wildfireFallback: '山火事',

  sourceGefsAgency: '米国政府パブリックドメイン',
  sourceGefsScope: '全球5日間のPM2.5・PM10・ダスト濃度グリッド',
  sourceOpenMeteoScope: '任意地点の毎時米国AQI・PM2.5・PM10・オゾン (O₃)・NO₂・UV指数',
  sourceEonetName: 'NASA EONET 山火事',
  sourceEonetScope: '世界の発生中山火事イベント位置',
};
