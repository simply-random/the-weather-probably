export const messages = {
  title: 'The Trip, Probably',
  subtitle: 'Route & Weekend Weather',

  // Action rail
  swap: 'Swap',
  swapTitle: 'Swap start and destination',
  overlayTitle: 'Toggle live GFS weather overlay (Off / Precip / Wind)',
  overlayOff: 'Layer',
  overlayRain: 'Rain',
  overlayWind: 'Wind',

  // Card header & tabs
  corridorAria: 'Trip weather corridor',
  driveSummary: '{dist} · {dur} drive',
  routing: 'Routing…',
  fallbackNotice: 'Direct estimate (road router unavailable)',
  saveDest: 'Save destination',
  tabSetA: 'Set A',
  tabSetB: 'Set B',
  tabWeekend: 'Weekend ({count})',

  // Routes & alternatives
  altRoutesAria: 'Alternative routes',
  routeFastest: 'Fastest',
  routeAlt: 'Alt {n}',
  routeDirect: 'Direct estimate',
  routeReturn: '{label} (Return)',

  // 48h outlook & heatmap
  outlookTitle: '48h Departure Outlook',
  updating: 'Updating…',
  heatmapAria: '48 hour departure risk strip',
  now: 'Now',
  plusHours: '+{h}h',

  // Stop list
  stopStart: 'Start',
  stopArrive: 'Arrive',
  stopLeg: 'Leg {n}',
  nightDriving: 'Night driving',
  metaCrosswind: 'X-wind {wind}',
  metaSnow: 'Snow {cm} cm',
  metaVis: 'Vis {vis}',
  metaGust: 'Gust {wind}',

  // Return leg & optimizer
  returnLeg: 'Return leg:',
  returnOff: 'Off',
  viewOutbound: 'Outbound',
  viewReturn: 'View return',
  bestDaytime: 'Best daytime',
  bestAnyHour: 'Best any hour',
  adviceDayNow: 'Best daytime window: Leave now ({hazard}, avg {rain}% rain)',
  adviceAnyNow: 'Best window: Leave now ({hazard}, avg {rain}% rain)',
  adviceDayLater: 'Best daytime window: {day} {clock} (+{hours}h · {hazard}, {rain}% rain)',
  adviceAnyLater: 'Best window: {day} {clock} (+{hours}h · {hazard}, {rain}% rain)',

  // Hazards & reasons
  'hazard.clear': 'Clear',
  'hazard.caution': 'Caution',
  'hazard.severe': 'Severe',
  'reason.freezingRain': 'Freezing rain',
  'reason.thunderstorm': 'Thunderstorm',
  'reason.snow': 'Snow',
  'reason.icyRoad': 'Icy roads',
  'reason.heavyRain': 'Heavy rain',
  'reason.rain': 'Rain',
  'reason.fog': 'Low visibility',
  'reason.crosswind': 'Crosswind',
  'reason.gusts': 'High gusts',

  // Scale
  scaleTitle: 'Road',
  scaleDesc: 'Driving weather hazard',

  // Bottom dock
  dockAria: 'Departure time offset',
  dockReturn: 'Return leg (+{h}h)',
  dockArriveIn: 'Arrive in +{h}h',
  dockLeaveNow: 'Leave Now',
  dockLeaveIn: 'Leave in +{h}h',
  dockFallback: 'Time-shifted weather along route',
  modeDepart: 'Depart',
  modeArriveBy: 'Arrive by',
  sliderAria: 'Departure offset in hours',

  // Weekend Destination Finder
  weekendTitle: 'Weekend Destination Finder',
  weekendRanking: 'Ranking…',
  savedPlaces: 'Saved Places',
  weekendEmpty: 'Star a few destinations (or open Saved Places) to rank which trip has the best upcoming weekend weather.',
  weekendRain: 'Rain {pct}%',
  planDrive: 'Plan drive →',
  weekendWet: 'Wet weekend',
  weekendBreezy: 'Breezy',
  weekendDryClear: 'Dry & clear',
  weekendMostlyFair: 'Mostly fair',

  // Units & duration
  durHM: '{h}h {m}m',
  durH: '{h}h',
  durM: '{m}m',
  unitMi: '{v} mi',
  unitKm: '{v} km',

  // Data source scopes
  'source.osrm': 'Driving route geometry, alternatives, and segment travel durations',
  'source.openMeteo': 'Batched hourly temperature, rain, snow, icing, visibility, and wind gusts along the route',
  'source.gfs': 'Optional live precipitation rate and wind speed map overlays',
} as const;

export type TripMessageKey = keyof typeof messages;
export type TripMessages = Record<TripMessageKey, string>;
