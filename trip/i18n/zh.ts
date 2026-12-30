import type { TripMessages } from './en';

export const messages: TripMessages = {
  title: 'The Trip, Probably',
  subtitle: '沿途与周末出行天气',

  // Action rail
  swap: '互换',
  swapTitle: '互换起点与终点',
  overlayTitle: '切换实时 GFS 天气图层（关闭 / 降水 / 风速）',
  overlayOff: '图层',
  overlayRain: '降水',
  overlayWind: '风速',

  // Card header & tabs
  corridorAria: '行程沿途天气走廊',
  driveSummary: '{dist} · 车程约 {dur}',
  routing: '正在规划路线…',
  fallbackNotice: '直线估算（道路规划服务暂不可用）',
  saveDest: '收藏目的地',
  tabSetA: '设起点 A',
  tabSetB: '设终点 B',
  tabWeekend: '周末 ({count})',

  // Routes & alternatives
  altRoutesAria: '备选路线',
  routeFastest: '最快路线',
  routeAlt: '备选 {n}',
  routeDirect: '直线估算',
  routeReturn: '{label}（返程）',

  // 48h outlook & heatmap
  outlookTitle: '未来 48 小时出发展望',
  updating: '正在更新…',
  heatmapAria: '48 小时出发风险条',
  now: '现在',
  plusHours: '+{h}时',

  // Stop list
  stopStart: '起点',
  stopArrive: '抵达',
  stopLeg: '第 {n} 段',
  nightDriving: '夜间驾驶',
  metaCrosswind: '侧风 {wind}',
  metaSnow: '降雪 {cm} cm',
  metaVis: '能见度 {vis}',
  metaGust: '阵风 {wind}',

  // Return leg & optimizer
  returnLeg: '返程：',
  returnOff: '无',
  viewOutbound: '去程',
  viewReturn: '查看返程',
  bestDaytime: '最佳日间出发',
  bestAnyHour: '全天最佳出发',
  adviceDayNow: '最佳日间窗口：现在出发（{hazard}，平均降雨概率 {rain}%）',
  adviceAnyNow: '最佳窗口：现在出发（{hazard}，平均降雨概率 {rain}%）',
  adviceDayLater: '最佳日间窗口：{day} {clock}（+{hours}小时 · {hazard}，降雨概率 {rain}%）',
  adviceAnyLater: '最佳窗口：{day} {clock}（+{hours}小时 · {hazard}，降雨概率 {rain}%）',

  // Hazards & reasons
  'hazard.clear': '畅通',
  'hazard.caution': '注意',
  'hazard.severe': '危险',
  'reason.freezingRain': '冻雨',
  'reason.thunderstorm': '雷暴',
  'reason.snow': '降雪',
  'reason.icyRoad': '路面结冰',
  'reason.heavyRain': '暴雨',
  'reason.rain': '降雨',
  'reason.fog': '低能见度',
  'reason.crosswind': '横风',
  'reason.gusts': '强阵风',

  // Scale
  scaleTitle: '路况',
  scaleDesc: '行车天气风险等级',

  // Bottom dock
  dockAria: '出发时间偏移',
  dockReturn: '返程（+{h}小时）',
  dockArriveIn: '+{h}小时后抵达',
  dockLeaveNow: '现在出发',
  dockLeaveIn: '+{h}小时后出发',
  dockFallback: '沿途动态时移天气',
  modeDepart: '出发时间',
  modeArriveBy: '预计抵达',
  sliderAria: '出发偏移小时数',

  // Weekend Destination Finder
  weekendTitle: '周末目的地推荐',
  weekendRanking: '正在评估…',
  savedPlaces: '已收藏地点',
  weekendEmpty: '收藏几个目的地（或打开已收藏地点），即可对比本周末天气最佳的出游路线。',
  weekendRain: '降雨 {pct}%',
  planDrive: '规划行程 →',
  weekendWet: '周末多雨',
  weekendBreezy: '风力较大',
  weekendDryClear: '晴朗干爽',
  weekendMostlyFair: '总体良好',

  // Units & duration
  durHM: '{h}小时{m}分',
  durH: '{h}小时',
  durM: '{m}分钟',
  unitMi: '{v} 英里',
  unitKm: '{v} 公里',

  // Data source scopes
  'source.osrm': '驾车路线几何路径、备选路线与分段行驶时间',
  'source.openMeteo': '沿途逐小时气温、降雨、降雪、结冰、能见度与阵风预报',
  'source.gfs': '可选的实时降水率与风速地图叠加层',
};
