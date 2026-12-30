import type { AirMessages } from './en';

export const messages: AirMessages = {
  title: 'The Air, Probably',
  subtitle: '空气质量、烟雾与野火',

  railFires: '火点',
  railFiresLabel: '切换活跃野火显示',
  railLayersLabel: '空气质量图层',
  layerPm25Short: 'PM2.5',
  layerPm10Short: 'PM10',
  layerDustShort: '沙尘',

  layerPm25: '细颗粒物 (PM2.5)',
  layerPm10: '可吸入颗粒物 (PM10)',
  layerDust: '近地面沙尘羽流',
  layerSourceGefs: 'GEFS-Aerosols 0.25°',

  scaleUnit: 'µg/m³',
  scaleDescription: '颗粒物浓度 (µg/m³)',

  usAqi: '美标 AQI',
  forecastHourOffset: '+{hours}小时',
  tilePm: 'PM2.5 / PM10',
  pm10Label: 'PM10：{value}',
  tileGases: '臭氧 (O₃) / NO₂',
  no2Label: 'NO₂：{value}',
  cleanestWindow: '最洁净时段',
  cleanestWindowSub: '今日最低 3 小时均值 AQI',
  cleanestWindowValue: '{start}–{end} (AQI ~{aqi})',
  pollenPeak: '花粉 (24小时峰值)',
  pollenTypes: '禾本科 · 桦树 · 豚草',
  pollenNone: '低 / 暂无',
  pollenLow: '低 ({value} 粒/m³)',
  pollenModerate: '中等 ({value} 粒/m³)',
  pollenHigh: '高 ({value} 粒/m³)',

  showAqiChart: '48 小时 AQI 曲线',
  hideAqiChart: '收起 48 小时 AQI 曲线',
  aqiChartTitle: '48 小时美标 AQI 预报',
  aqiPeak: '峰值 {value}',
  aqiBarTooltip: '{time}：AQI {value}',

  aqiUnknown: '未知',
  aqiGood: '优',
  aqiModerate: '良',
  aqiSensitive: '对敏感人群不健康',
  aqiUnhealthy: '不健康',
  aqiVeryUnhealthy: '非常不健康',
  aqiHazardous: '危险',

  timelineLabel: '空气质量预报时间轴',
  forecastHourLabel: '预报时效',
  dockMeta: 'GEFS-Aerosols · {count} 处活跃火点',

  wildfireFallback: '野火',

  sourceGefsAgency: '美国政府公有领域',
  sourceGefsScope: '全球 5 天 PM2.5、PM10 与沙尘浓度网格数据',
  sourceOpenMeteoScope: '任意地点逐小时美标 AQI、PM2.5、PM10、臭氧 (O₃)、NO₂ 及紫外线指数',
  sourceEonetName: 'NASA EONET 野火',
  sourceEonetScope: '全球活跃野火事件位置',
};
