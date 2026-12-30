import type { SkyMessages } from './en';

export const messages: SkyMessages = {
  title: 'The Sky, Probably',
  subtitle: '오로라 및 별 관측',

  // Action rail
  railNight: '밤하늘',
  railClear: '맑음',
  railAurora: '오로라',
  railSpace: '우주',

  // Hover readout
  hoverDark: '어두움 {pct}%',
  hoverAurora: '오로라 {pct}%',

  // Scale legend
  scaleSkyTitle: '하늘',
  scaleDarknessDesc: '어두움',
  scaleAuroraDesc: '오로라 확률 (%)',
  scaleDay: '낮',
  scaleDusk: '박명',
  scaleDark: '암야',

  // Layers drawer
  layerAuroraClear: '맑은 하늘 오로라',
  layerAuroraClearSrc: 'OVATION × GFS 구름',
  layerAurora: 'OVATION 오로라 타원대',
  layerAuroraSrc: 'NOAA SWPC · 30분',
  layerNight: '천문 박명 · 암야',
  layerNightSrc: '실시간 태양 명암 경계선',

  // Place card
  magLat: '지자기 위도 {deg}°',
  tonightsSky: '오늘 밤하늘',
  auroraCloudAdj: '오로라 (구름 보정)',
  overheadPct: '천정 확률: {pct}%',
  stargazingScore: '별 관측 점수',
  cloudsPct: '구름: {pct}%',
  moon: '달',
  nextMeteorShower: '다음 유성우',
  showerPeakInDays: '{peak} ({days}일 후)',
  hideHourlySky: '시간별 보기 숨기기',
  showHourlySky: '시간별 관측 창 (18시간)',
  hourlyStargazingTitle: '시간별 별 관측 품질',
  higherClearer: '높을수록 맑음',
  hourlyBarTooltip: '{hour}: {score}/100 (구름 {clouds}%)',

  // Moon phases
  moonNew: '신월',
  moonWaxingCrescent: '초승달',
  moonFirstQuarter: '상현달',
  moonWaxingGibbous: '차오르는 달',
  moonFull: '보름달',
  moonWaningGibbous: '기우는 달',
  moonLastQuarter: '하현달',
  moonWaningCrescent: '그믐달',

  // Meteor showers
  showerQuadrantids: '사분의자리 유성우',
  showerLyrids: '거문고자리 유성우',
  showerEtaAquariids: '물병자리 에타 유성우',
  showerPerseids: '페르세우스자리 유성우',
  showerOrionids: '오리온자리 유성우',
  showerLeonids: '사자자리 유성우',
  showerGeminids: '쌍둥이자리 유성우',
  showerUrsids: '작은곰자리 유성우',

  // Bottom Kp dock
  kpTimelineAria: 'Kp 지수 타임라인',
  kpSliderAria: 'Kp 타임라인',
  liveOvation: '실시간 OVATION',
  dockWind: '태양풍 {speed} km/s',

  // Space Weather drawer
  spaceWeather: '우주 기상',
  solarWindSpeed: '태양풍 속도',
  densityValue: '밀도: {value} p/cm³',
  imfBzBt: 'IMF Bz / Bt',
  imfSouthwardHint: '남향 (<0)일수록 오로라 활발',
  currentPeakKp: '현재 / 3일 최대 Kp',
  kpStormThreshold: '≥ 5 = G1 지자기 폭풍',
  noaaScales: 'NOAA 등급',
  noaaScalesDesc: '지자기 · 전파 · 태양복사',
  kpForecastTitle: '3일 행성 Kp 지수 예보',
  kpChartAria: '3일 Kp 예보',
  kpChartEndLabel: '{date} (Kp 5 = G1)',
  peakKp: '최대 {kp}',
  imfBzTrendTitle: 'IMF Bz (2시간 추이)',

  // Data sources
  sourceAgencyUsGov: '미국 정부 퍼블릭 도메인',
  sourceScopeSwpc: 'OVATION Prime 오로라 확률, 행성 Kp 예보, DSCOVR 태양풍 및 R/S/G 폭풍 등급',
  sourceNameGfs: 'NOAA GFS 0.25° 구름',
  sourceScopeGfs: '맑은 하늘 오로라 가시성을 위한 실시간 전 지구 구름 마스크',
  sourceScopeOpenMeteo: '오늘 밤 별 관측 및 오로라 점수를 위한 시간별 운량 및 시정',
};
