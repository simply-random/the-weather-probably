import type { SkyMessages } from './en';

export const messages: SkyMessages = {
  title: 'The Sky, Probably',
  subtitle: '极光与观星',

  // Action rail
  railNight: '夜空',
  railClear: '晴空',
  railAurora: '极光',
  railSpace: '空间',

  // Hover readout
  hoverDark: '{pct}% 暗夜',
  hoverAurora: '{pct}% 极光',

  // Scale legend
  scaleSkyTitle: '夜空',
  scaleDarknessDesc: '暗夜程度',
  scaleAuroraDesc: '极光概率 (%)',
  scaleDay: '白天',
  scaleDusk: '暮光',
  scaleDark: '黑夜',

  // Layers drawer
  layerAuroraClear: '晴空极光',
  layerAuroraClearSrc: 'OVATION × GFS 云量',
  layerAurora: 'OVATION 极光卵',
  layerAuroraSrc: 'NOAA SWPC · 30分钟',
  layerNight: '天文黑夜',
  layerNightSrc: '实时晨昏线',

  // Place card
  magLat: '磁纬 {deg}°',
  tonightsSky: '今夜天象',
  auroraCloudAdj: '极光（云量校正）',
  overheadPct: '天顶概率：{pct}%',
  stargazingScore: '观星指数',
  cloudsPct: '云量：{pct}%',
  moon: '月相',
  nextMeteorShower: '下一次流星雨',
  showerPeakInDays: '{peak}（{days}天后）',
  hideHourlySky: '隐藏逐小时天象',
  showHourlySky: '逐小时观测窗口（18小时）',
  hourlyStargazingTitle: '逐小时观星质量',
  higherClearer: '越高越晴朗',
  hourlyBarTooltip: '{hour}：{score}/100（云量 {clouds}%）',

  // Moon phases
  moonNew: '新月',
  moonWaxingCrescent: '娥眉月',
  moonFirstQuarter: '上弦月',
  moonWaxingGibbous: '盈凸月',
  moonFull: '满月',
  moonWaningGibbous: '亏凸月',
  moonLastQuarter: '下弦月',
  moonWaningCrescent: '残月',

  // Meteor showers
  showerQuadrantids: '象限仪座流星雨',
  showerLyrids: '天琴座流星雨',
  showerEtaAquariids: '宝瓶座η流星雨',
  showerPerseids: '英仙座流星雨',
  showerOrionids: '猎户座流星雨',
  showerLeonids: '狮子座流星雨',
  showerGeminids: '双子座流星雨',
  showerUrsids: '小熊座流星雨',

  // Bottom Kp dock
  kpTimelineAria: 'Kp 指数时间轴',
  kpSliderAria: 'Kp 时间轴',
  liveOvation: '实时 OVATION',
  dockWind: '太阳风 {speed} km/s',

  // Space Weather drawer
  spaceWeather: '空间天气',
  solarWindSpeed: '太阳风速',
  densityValue: '密度：{value} p/cm³',
  imfBzBt: '行星际磁场 Bz / Bt',
  imfSouthwardHint: '南向 (<0) 有利于极光爆发',
  currentPeakKp: '当前 / 3日峰值 Kp',
  kpStormThreshold: '≥ 5 = G1 地磁暴',
  noaaScales: 'NOAA 空间天气等级',
  noaaScalesDesc: '地磁 · 无线电 · 太阳辐射',
  kpForecastTitle: '3日行星 Kp 指数预报',
  kpChartAria: '3日 Kp 指数预报',
  kpChartEndLabel: '{date} (Kp 5 = G1)',
  peakKp: '峰值 {kp}',
  imfBzTrendTitle: 'IMF Bz（2小时趋势）',

  // Data sources
  sourceAgencyUsGov: '美国政府公有领域',
  sourceScopeSwpc: 'OVATION Prime 极光概率、行星 Kp 预报、DSCOVR 太阳风及 R/S/G 风暴等级',
  sourceNameGfs: 'NOAA GFS 0.25° 云量',
  sourceScopeGfs: '用于晴空极光可见度评估的实时全球云量掩膜',
  sourceScopeOpenMeteo: '用于今夜观星与极光评分的逐小时云量和能见度数据',
};
