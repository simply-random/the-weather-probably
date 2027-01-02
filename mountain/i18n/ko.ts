import type { MountainMessages } from './en';

export const messages: MountainMessages = {
  appName: 'The Mountain, Probably',
  title: 'The Mountain, Probably — 스키, 적설 및 산악 하이킹',
  subtitle: '스키, 적설 및 산악 하이킹',

  modeSki: '스키',
  modeHike: '하이킹',

  railSnowDepth: '적설',
  railSnowfall: '강설',
  railGusts: '돌풍',
  railTemp: '기온',

  layerSnowDepth: '적설 깊이',
  layerSnowfall: '예상 적설량',
  layerGusts: '능선 돌풍',
  layerTemp: '지표 기온',
  layerSourceGfs: 'NOAA GFS 0.25°',

  unitCm: 'cm',
  unitIn: 'in',
  unitM: 'm',
  unitFt: 'ft',
  unitKmh: 'km/h',
  unitMph: 'mph',

  scaleSnowDepthDesc: '지면 적설 깊이 (cm)',
  scaleSnowfallDesc: '예상 누적 강설량 (cm)',
  scaleGustDesc: '돌풍 (m/s)',
  scaleTempDesc: '지표 기온 (°C)',

  scoreHour: '{mode} {score}/100 · +{hour}h',

  skiDeepPowder: '딥 파우더',
  skiFreshSnow: '신설',
  skiCrispGroomed: '쾌적한 정설',
  skiWindHold: '강풍 리프트 중단 위험',
  skiWetSlushy: '습설 / 슬러시',
  skiThinCover: '적설 부족 / 없음',

  snowQualityDryPowder: '건조 파우더',
  snowQualityPacked: '다져진 설면',
  snowQualityWetHeavy: '습하고 무거운 눈',
  snowQualityIcyCrust: '결빙 / 크러스트',
  snowQualityBare: '눈 없음',

  hikePrime: '최적 산행 시간대',
  hikeGood: '양호한 조건',
  hikeBreezyCool: '바람 많음 / 쌀쌀함',
  hikeStormRisk: '뇌우 · 낙뢰 위험',
  hikeHarsh: '열악 / 노출 환경',

  trailDryClear: '건조하고 맑음',
  trailMuddy: '진흙길 예상',
  trailIcySpikes: '결빙 — 아이젠 필수',
  trailSnowy: '적설 등산로',
  trailHighUv: '건조 · 고산 강자외선',

  riskLow: '낮음',
  riskModerate: '보통',
  riskHigh: '높음',

  visClear: '맑음',
  visFlatLight: '평면광',
  visWhiteout: '시정 불량',

  elevTitle: '고도별 예보',
  elevFreezeLine: '적설 한계 {elev}',
  elevBase: '기저',
  elevMid: '중턱',
  elevSummit: '정상',
  phaseSnow: '눈',
  phaseMix: '진눈깨비',
  phaseRain: '비',

  tileSnow24h: '24h / 72h 강설',
  tileSnow7d: '7일 합계: {val}',
  tileBaseDepth: '적설 깊이',
  tileLiftWind: '능선 돌풍',
  tileLiftRisk: '리프트 중단 위험: {risk}',
  tileVisibility: '시정 및 채광',
  tileCloudSub: '운량 {pct}%',

  tileBestWindow: '오늘 최적 3시간',
  tileBestWindowSub: '오늘 점수 {score}/100',
  tileDaylight: '일조 시간',
  tileSunsetSub: '일몰 {time}',
  tileTrailCond: '등산로 상태',
  tileLightningSub: '낙뢰 위험: {risk}',
  tileSummitWind: '정상 체감 · UV',
  tileUvSub: 'UV {uv} · 돌풍 {gust}',

  showSkiWindow: '5일 스키 시간대',
  hideSkiWindow: '5일 스키 시간대 숨기기',
  skiWindowTitle: '5일 스키 시간대',
  showHikeWindow: '5일 하이킹 시간대',
  hideHikeWindow: '5일 하이킹 시간대 숨기기',
  hikeWindowTitle: '5일 하이킹 시간대',
  windowBest: '최적: {time} ({score}/100)',
  windowBarTitle: '{time}: {score}/100',

  linkDriveTrip: 'The Trip에서 이동 경로 날씨 보기',
  linkSmokeAir: 'The Air에서 연기 및 대기질 보기',

  timelineAria: '산악 예보 타임라인',
  forecastHourAria: '예보 시간',
  forecastHourOffset: '+{hour}h',

  sourceGfsName: 'NOAA GFS 0.25°',
  sourceGfsAgency: '미국 정부 퍼블릭 도메인',
  sourceGfsScope: '전 세계 7일 적설 깊이, 강설, 돌풍 및 기온 격자',
  sourceOpenMeteoName: 'Open-Meteo Forecast',
  sourceOpenMeteoAgency: 'CC BY 4.0',
  sourceOpenMeteoScope: '시간별 고도, 결빙 고도, 강설, 바람, CAPE, UV 및 일조',
};
