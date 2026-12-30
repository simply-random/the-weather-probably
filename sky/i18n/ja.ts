import type { SkyMessages } from './en';

export const messages: SkyMessages = {
  title: 'The Sky, Probably',
  subtitle: 'オーロラ・星空観測',

  // Action rail
  railNight: '夜空',
  railClear: '晴天',
  railAurora: 'オーロラ',
  railSpace: '宇宙',

  // Hover readout
  hoverDark: '暗さ {pct}%',
  hoverAurora: 'オーロラ {pct}%',

  // Scale legend
  scaleSkyTitle: '空',
  scaleDarknessDesc: '暗さ',
  scaleAuroraDesc: 'オーロラ出現確率 (%)',
  scaleDay: '昼',
  scaleDusk: '薄明',
  scaleDark: '暗夜',

  // Layers drawer
  layerAuroraClear: '晴天オーロラ',
  layerAuroraClearSrc: 'OVATION × GFS 雲量',
  layerAurora: 'OVATION オーロラオーバル',
  layerAuroraSrc: 'NOAA SWPC · 30分',
  layerNight: '天文薄明・暗夜',
  layerNightSrc: 'リアルタイム昼夜境界線',

  // Place card
  magLat: '磁気緯度 {deg}°',
  tonightsSky: '今夜の空',
  auroraCloudAdj: 'オーロラ（雲量補正）',
  overheadPct: '天頂確率: {pct}%',
  stargazingScore: '星空観測スコア',
  cloudsPct: '雲量: {pct}%',
  moon: '月',
  nextMeteorShower: '次の流星群',
  showerPeakInDays: '{peak}（あと{days}日）',
  hideHourlySky: '時間別を閉じる',
  showHourlySky: '時間別観測ウィンドウ（18時間）',
  hourlyStargazingTitle: '時間別の星空観測コンディション',
  higherClearer: '高いほど好条件',
  hourlyBarTooltip: '{hour}: {score}/100（雲量 {clouds}%）',

  // Moon phases
  moonNew: '新月',
  moonWaxingCrescent: '三日月',
  moonFirstQuarter: '上弦の月',
  moonWaxingGibbous: '十三夜月',
  moonFull: '満月',
  moonWaningGibbous: '寝待月',
  moonLastQuarter: '下弦の月',
  moonWaningCrescent: '有明の月',

  // Meteor showers
  showerQuadrantids: 'しぶんぎ座流星群',
  showerLyrids: 'こと座流星群',
  showerEtaAquariids: 'みずがめ座η流星群',
  showerPerseids: 'ペルセウス座流星群',
  showerOrionids: 'オリオン座流星群',
  showerLeonids: 'しし座流星群',
  showerGeminids: 'ふたご座流星群',
  showerUrsids: 'こぐま座流星群',

  // Bottom Kp dock
  kpTimelineAria: 'Kp指数タイムライン',
  kpSliderAria: 'Kpタイムライン',
  liveOvation: 'リアルタイム OVATION',
  dockWind: '太陽風 {speed} km/s',

  // Space Weather drawer
  spaceWeather: '宇宙天気',
  solarWindSpeed: '太陽風速度',
  densityValue: '密度: {value} p/cm³',
  imfBzBt: 'IMF Bz / Bt',
  imfSouthwardHint: '南向き (<0) でオーロラ活発化',
  currentPeakKp: '現在 / 3日間最大 Kp',
  kpStormThreshold: '≥ 5 = G1 磁気嵐',
  noaaScales: 'NOAA スケール',
  noaaScalesDesc: '地磁気 · 電波 · 太陽放射',
  kpForecastTitle: '3日間 惑星 Kp 指数予報',
  kpChartAria: '3日間 Kp 予報',
  kpChartEndLabel: '{date} (Kp 5 = G1)',
  peakKp: '最大 {kp}',
  imfBzTrendTitle: 'IMF Bz（2時間推移）',

  // Data sources
  sourceAgencyUsGov: '米国政府パブリックドメイン',
  sourceScopeSwpc: 'OVATION Prime オーロラ確率、惑星 Kp 予報、DSCOVR 太陽風、R/S/G 嵐スケール',
  sourceNameGfs: 'NOAA GFS 0.25° 雲量',
  sourceScopeGfs: '晴天オーロラ視認性のためのリアルタイム全球雲量マスク',
  sourceScopeOpenMeteo: '今夜の星空・オーロラスコア用の時間別雲量および視程',
};
