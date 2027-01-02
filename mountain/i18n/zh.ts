import type { MountainMessages } from './en';

export const messages: MountainMessages = {
  appName: 'The Mountain, Probably',
  title: 'The Mountain, Probably — 滑雪、积雪与高山徒步',
  subtitle: '滑雪、积雪与高山徒步',

  modeSki: '滑雪',
  modeHike: '徒步',

  railSnowDepth: '积雪',
  railSnowfall: '降雪',
  railGusts: '阵风',
  railTemp: '气温',

  layerSnowDepth: '积雪深度',
  layerSnowfall: '预报降雪量',
  layerGusts: '山脊阵风',
  layerTemp: '地表温度',
  layerSourceGfs: 'NOAA GFS 0.25°',

  unitCm: '厘米',
  unitIn: '英寸',
  unitM: '米',
  unitFt: '英尺',
  unitKmh: 'km/h',
  unitMph: 'mph',

  scaleSnowDepthDesc: '地面积雪深度（厘米）',
  scaleSnowfallDesc: '预报累计降雪量（厘米）',
  scaleGustDesc: '阵风风速（米/秒）',
  scaleTempDesc: '地表温度（°C）',

  scoreHour: '{mode} {score}/100 · +{hour}h',

  skiDeepPowder: '深粉雪',
  skiFreshSnow: '新雪',
  skiCrispGroomed: '干爽压雪',
  skiWindHold: '大风停缆风险',
  skiWetSlushy: '湿软融雪',
  skiThinCover: '积雪偏薄/无雪',

  snowQualityDryPowder: '干燥粉雪',
  snowQualityPacked: '压实雪面',
  snowQualityWetHeavy: '湿重雪',
  snowQualityIcyCrust: '冻融硬壳/结冰',
  snowQualityBare: '无积雪',

  hikePrime: '极佳徒步窗口',
  hikeGood: '条件良好',
  hikeBreezyCool: '微风偏凉',
  hikeStormRisk: '雷暴闪电风险',
  hikeHarsh: '恶劣/暴露风雪',

  trailDryClear: '干燥晴朗',
  trailMuddy: '可能泥泞',
  trailIcySpikes: '结冰——建议带冰爪',
  trailSnowy: '积雪覆盖路线',
  trailHighUv: '干燥 · 高海拔强紫外线',

  riskLow: '低',
  riskModerate: '中',
  riskHigh: '高',

  visClear: '清晰',
  visFlatLight: '平光',
  visWhiteout: '低能见度',

  elevTitle: '海拔剖面',
  elevFreezeLine: '雪线 {elev}',
  elevBase: '山脚',
  elevMid: '山腰',
  elevSummit: '山顶',
  phaseSnow: '雪',
  phaseMix: '雨夹雪',
  phaseRain: '雨',

  tileSnow24h: '24h / 72h 降雪',
  tileSnow7d: '7天累计：{val}',
  tileBaseDepth: '积雪深度',
  tileLiftWind: '山脊阵风',
  tileLiftRisk: '缆车停运风险：{risk}',
  tileVisibility: '能见度与光线',
  tileCloudSub: '云量 {pct}%',

  tileBestWindow: '今日最佳3小时',
  tileBestWindowSub: '今日评分 {score}/100',
  tileDaylight: '日照时间',
  tileSunsetSub: '日落 {time}',
  tileTrailCond: '路况预估',
  tileLightningSub: '雷电风险：{risk}',
  tileSummitWind: '山顶体感与紫外线',
  tileUvSub: 'UV {uv} · 阵风 {gust}',

  showSkiWindow: '5天滑雪窗口',
  hideSkiWindow: '隐藏5天滑雪窗口',
  skiWindowTitle: '5天滑雪窗口',
  showHikeWindow: '5天徒步窗口',
  hideHikeWindow: '隐藏5天徒步窗口',
  hikeWindowTitle: '5天徒步窗口',
  windowBest: '最佳：{time}（{score}/100）',
  windowBarTitle: '{time}：{score}/100',

  linkDriveTrip: '在 The Trip 查看自驾天气',
  linkSmokeAir: '在 The Air 查看烟雾与空气质量',

  timelineAria: '山地预报时间轴',
  forecastHourAria: '预报小时',
  forecastHourOffset: '+{hour}h',

  sourceGfsName: 'NOAA GFS 0.25°',
  sourceGfsAgency: '美国政府公有领域',
  sourceGfsScope: '全球7天积雪深度、降雪、阵风与气温网格',
  sourceOpenMeteoName: 'Open-Meteo 预报',
  sourceOpenMeteoAgency: 'CC BY 4.0',
  sourceOpenMeteoScope: '逐小时海拔、零度层高度、降雪、风速、CAPE、紫外线与日照',
};
