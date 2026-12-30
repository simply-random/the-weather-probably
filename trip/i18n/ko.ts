import type { TripMessages } from './en';

export const messages: TripMessages = {
  title: 'The Trip, Probably',
  subtitle: '경로 및 주말 드라이브 날씨',

  // Action rail
  swap: '교체',
  swapTitle: '출발지와 목적지 바꾸기',
  overlayTitle: '실시간 GFS 날씨 레이어 전환 (끔 / 강수 / 바람)',
  overlayOff: '레이어',
  overlayRain: '비',
  overlayWind: '바람',

  // Card header & tabs
  corridorAria: '여행 경로 날씨 구간',
  driveSummary: '{dist} · 운전 {dur}',
  routing: '경로 탐색 중…',
  fallbackNotice: '직선 추정 (도로 경로 서비스 이용 불가)',
  saveDest: '목적지 저장',
  tabSetA: '출발 A',
  tabSetB: '도착 B',
  tabWeekend: '주말 ({count})',

  // Routes & alternatives
  altRoutesAria: '대체 경로',
  routeFastest: '최단 시간',
  routeAlt: '대체 {n}',
  routeDirect: '직선 추정',
  routeReturn: '{label} (귀가)',

  // 48h outlook & heatmap
  outlookTitle: '48시간 출발 전망',
  updating: '업데이트 중…',
  heatmapAria: '48시간 출발 위험도 막대',
  now: '지금',
  plusHours: '+{h}h',

  // Stop list
  stopStart: '출발',
  stopArrive: '도착',
  stopLeg: '구간 {n}',
  nightDriving: '야간 운전',
  metaCrosswind: '횡풍 {wind}',
  metaSnow: '적설 {cm} cm',
  metaVis: '가시거리 {vis}',
  metaGust: '돌풍 {wind}',

  // Return leg & optimizer
  returnLeg: '귀가편:',
  returnOff: '끄기',
  viewOutbound: '가는 길',
  viewReturn: '오는 길 보기',
  bestDaytime: '주간 최적',
  bestAnyHour: '전체 시간 최적',
  adviceDayNow: '최적 주간 시간대: 지금 출발 ({hazard}, 평균 강수확률 {rain}%)',
  adviceAnyNow: '최적 시간대: 지금 출발 ({hazard}, 평균 강수확률 {rain}%)',
  adviceDayLater: '최적 주간 시간대: {day} {clock} (+{hours}시간 · {hazard}, 강수확률 {rain}%)',
  adviceAnyLater: '최적 시간대: {day} {clock} (+{hours}시간 · {hazard}, 강수확률 {rain}%)',

  // Hazards & reasons
  'hazard.clear': '양호',
  'hazard.caution': '주의',
  'hazard.severe': '위험',
  'reason.freezingRain': '어는 비',
  'reason.thunderstorm': '뇌우',
  'reason.snow': '눈',
  'reason.icyRoad': '도로 결빙',
  'reason.heavyRain': '폭우',
  'reason.rain': '비',
  'reason.fog': '저시정',
  'reason.crosswind': '횡풍',
  'reason.gusts': '강한 돌풍',

  // Scale
  scaleTitle: '도로',
  scaleDesc: '운전 기상 위험도',

  // Bottom dock
  dockAria: '출발 시간 오프셋',
  dockReturn: '귀가편 (+{h}시간)',
  dockArriveIn: '+{h}시간 후 도착',
  dockLeaveNow: '지금 출발',
  dockLeaveIn: '+{h}시간 후 출발',
  dockFallback: '도착 시각 기준 경로 날씨',
  modeDepart: '출발',
  modeArriveBy: '도착 기준',
  sliderAria: '출발 시간 오프셋(시간)',

  // Weekend Destination Finder
  weekendTitle: '주말 여행지 추천',
  weekendRanking: '순위 계산 중…',
  savedPlaces: '저장된 장소',
  weekendEmpty: '목적지 몇 곳을 즐겨찾기(또는 저장된 장소 열기)하면 이번 주말 날씨가 가장 좋은 여행지 순위를 보여드립니다.',
  weekendRain: '강수 {pct}%',
  planDrive: '경로 계획 →',
  weekendWet: '비 오는 주말',
  weekendBreezy: '바람 강함',
  weekendDryClear: '맑고 쾌청',
  weekendMostlyFair: '대체로 양호',

  // Units & duration
  durHM: '{h}시간 {m}분',
  durH: '{h}시간',
  durM: '{m}분',
  unitMi: '{v} mi',
  unitKm: '{v} km',

  // Data source scopes
  'source.osrm': '운전 경로 지오메트리, 대체 경로 및 구간별 소요 시간',
  'source.openMeteo': '경로별 시간당 기온, 비, 눈, 결빙, 가시거리 및 돌풍 예보',
  'source.gfs': '선택적 실시간 강수량 및 풍속 지도 오버레이',
};
