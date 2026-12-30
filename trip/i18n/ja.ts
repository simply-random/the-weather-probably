import type { TripMessages } from './en';

export const messages: TripMessages = {
  title: 'The Trip, Probably',
  subtitle: 'ルート＆週末ドライブ天気',

  // Action rail
  swap: '入替',
  swapTitle: '出発地と目的地を入れ替え',
  overlayTitle: 'ライブ GFS 天気レイヤー切替（オフ / 降水 / 風）',
  overlayOff: 'レイヤー',
  overlayRain: '雨',
  overlayWind: '風',

  // Card header & tabs
  corridorAria: 'ルート沿いの天気コリドー',
  driveSummary: '{dist} · 車で {dur}',
  routing: 'ルート検索中…',
  fallbackNotice: '直線推定（道路ルーティング利用不可）',
  saveDest: '目的地を保存',
  tabSetA: '出発 A',
  tabSetB: '到着 B',
  tabWeekend: '週末 ({count})',

  // Routes & alternatives
  altRoutesAria: '別ルート',
  routeFastest: '最速',
  routeAlt: '別ルート {n}',
  routeDirect: '直線推定',
  routeReturn: '{label}（復路）',

  // 48h outlook & heatmap
  outlookTitle: '48時間 出発予報',
  updating: '更新中…',
  heatmapAria: '48時間出発リスクバー',
  now: '現在',
  plusHours: '+{h}h',

  // Stop list
  stopStart: '出発',
  stopArrive: '到着',
  stopLeg: '区間 {n}',
  nightDriving: '夜間運転',
  metaCrosswind: '横風 {wind}',
  metaSnow: '降雪 {cm} cm',
  metaVis: '視程 {vis}',
  metaGust: '突風 {wind}',

  // Return leg & optimizer
  returnLeg: '復路:',
  returnOff: 'なし',
  viewOutbound: '往路',
  viewReturn: '復路を見る',
  bestDaytime: '日中の最適',
  bestAnyHour: '全時間帯の最適',
  adviceDayNow: '日中の最適な時間帯: 今すぐ出発（{hazard}・平均降水確率 {rain}%）',
  adviceAnyNow: '最適な時間帯: 今すぐ出発（{hazard}・平均降水確率 {rain}%）',
  adviceDayLater: '日中の最適な時間帯: {day} {clock}（+{hours}時間 · {hazard}・降水確率 {rain}%）',
  adviceAnyLater: '最適な時間帯: {day} {clock}（+{hours}時間 · {hazard}・降水確率 {rain}%）',

  // Hazards & reasons
  'hazard.clear': '良好',
  'hazard.caution': '注意',
  'hazard.severe': '警戒',
  'reason.freezingRain': '雨氷・着氷性の雨',
  'reason.thunderstorm': '雷雨',
  'reason.snow': '雪',
  'reason.icyRoad': '路面凍結',
  'reason.heavyRain': '大雨',
  'reason.rain': '雨',
  'reason.fog': '視界不良',
  'reason.crosswind': '横風',
  'reason.gusts': '強風・突風',

  // Scale
  scaleTitle: '道路',
  scaleDesc: '運転時の気象リスク',

  // Bottom dock
  dockAria: '出発時刻のオフセット',
  dockReturn: '復路（+{h}時間）',
  dockArriveIn: '+{h}時間後に到着',
  dockLeaveNow: '今すぐ出発',
  dockLeaveIn: '+{h}時間後に出発',
  dockFallback: '到着時刻に合わせたルート天気',
  modeDepart: '出発',
  modeArriveBy: '到着指定',
  sliderAria: '出発時間のオフセット（時間）',

  // Weekend Destination Finder
  weekendTitle: '週末のお出かけ先ランキング',
  weekendRanking: '集計中…',
  savedPlaces: '保存した場所',
  weekendEmpty: 'いくつかの目的地をお気に入り登録（または保存した場所を開く）すると、今週末の天気が最も良い順に並べ替えます。',
  weekendRain: '降水 {pct}%',
  planDrive: 'ルートを計画 →',
  weekendWet: '雨の週末',
  weekendBreezy: '風が強め',
  weekendDryClear: '晴れ・乾燥',
  weekendMostlyFair: 'おおむね良好',

  // Units & duration
  durHM: '{h}時間{m}分',
  durH: '{h}時間',
  durM: '{m}分',
  unitMi: '{v} mi',
  unitKm: '{v} km',

  // Data source scopes
  'source.osrm': '自動車ルート形状、別ルート、区間ごとの所要時間',
  'source.openMeteo': 'ルート沿いの1時間ごとの気温、雨、雪、路面凍結、視程、突風データ',
  'source.gfs': '降水強度・風速のライブマップ重ね合わせ（任意）',
};
