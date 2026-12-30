import type { AirMessages } from './en';

export const messages: AirMessages = {
  title: 'The Air, Probably',
  subtitle: '대기질, 연기 및 산불',

  railFires: '산불',
  railFiresLabel: '활성 산불 표시 전환',
  railLayersLabel: '대기질 레이어',
  layerPm25Short: 'PM2.5',
  layerPm10Short: 'PM10',
  layerDustShort: '황사',

  layerPm25: '초미세먼지 (PM2.5)',
  layerPm10: '미세먼지 (PM10)',
  layerDust: '지표 황사·먼지 기류',
  layerSourceGefs: 'GEFS-Aerosols 0.25°',

  scaleUnit: 'µg/m³',
  scaleDescription: '미세먼지 농도 (µg/m³)',

  usAqi: '미국 AQI',
  forecastHourOffset: '+{hours}시간',
  tilePm: 'PM2.5 / PM10',
  pm10Label: 'PM10: {value}',
  tileGases: '오존 (O₃) / NO₂',
  no2Label: 'NO₂: {value}',
  cleanestWindow: '가장 쾌적한 시간대',
  cleanestWindowSub: '오늘 최저 3시간 평균 AQI',
  cleanestWindowValue: '{start}–{end} (AQI ~{aqi})',
  pollenPeak: '꽃가루 (24시간 최고)',
  pollenTypes: '잔디 · 자작나무 · 돼지풀',
  pollenNone: '낮음 / 정보 없음',
  pollenLow: '낮음 ({value} 개/m³)',
  pollenModerate: '보통 ({value} 개/m³)',
  pollenHigh: '높음 ({value} 개/m³)',

  showAqiChart: '48시간 AQI 차트',
  hideAqiChart: '48시간 AQI 차트 숨기기',
  aqiChartTitle: '48시간 미국 AQI 예보',
  aqiPeak: '최고 {value}',
  aqiBarTooltip: '{time}: AQI {value}',

  aqiUnknown: '알 수 없음',
  aqiGood: '좋음',
  aqiModerate: '보통',
  aqiSensitive: '민감군 나쁨',
  aqiUnhealthy: '나쁨',
  aqiVeryUnhealthy: '매우 나쁨',
  aqiHazardous: '위험',

  timelineLabel: '대기질 예보 타임라인',
  forecastHourLabel: '예보 시간',
  dockMeta: 'GEFS-Aerosols · 활성 산불 {count}건',

  wildfireFallback: '산불',

  sourceGefsAgency: '미국 정부 퍼블릭 도메인',
  sourceGefsScope: '전 세계 5일 PM2.5, PM10 및 먼지 농도 격자 데이터',
  sourceOpenMeteoScope: '모든 지역의 시간별 미국 AQI, PM2.5, PM10, 오존 (O₃), NO₂ 및 자외선 지수',
  sourceEonetName: 'NASA EONET 산불',
  sourceEonetScope: '전 세계 활성 산불 발생 위치',
};
