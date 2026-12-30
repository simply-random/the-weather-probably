import type { TripMessages } from './en';

export const messages: TripMessages = {
  title: 'The Trip, Probably',
  subtitle: 'Clima en ruta y fin de semana',

  // Action rail
  swap: 'Invertir',
  swapTitle: 'Intercambiar origen y destino',
  overlayTitle: 'Alternar capa GFS en vivo (No / Lluvia / Viento)',
  overlayOff: 'Capa',
  overlayRain: 'Lluvia',
  overlayWind: 'Viento',

  // Card header & tabs
  corridorAria: 'Corredor meteorológico del viaje',
  driveSummary: '{dist} · {dur} en coche',
  routing: 'Calculando ruta…',
  fallbackNotice: 'Estimación directa (enrutador vial no disponible)',
  saveDest: 'Guardar destino',
  tabSetA: 'Origen A',
  tabSetB: 'Destino B',
  tabWeekend: 'Fin de sem. ({count})',

  // Routes & alternatives
  altRoutesAria: 'Rutas alternativas',
  routeFastest: 'Más rápida',
  routeAlt: 'Alt. {n}',
  routeDirect: 'Estimación directa',
  routeReturn: '{label} (Vuelta)',

  // 48h outlook & heatmap
  outlookTitle: 'Previsión de salida 48 h',
  updating: 'Actualizando…',
  heatmapAria: 'Franja de riesgo de salida a 48 horas',
  now: 'Ahora',
  plusHours: '+{h}h',

  // Stop list
  stopStart: 'Salida',
  stopArrive: 'Llegada',
  stopLeg: 'Tramo {n}',
  nightDriving: 'Conducción nocturna',
  metaCrosswind: 'Viento lat. {wind}',
  metaSnow: 'Nieve {cm} cm',
  metaVis: 'Vis. {vis}',
  metaGust: 'Racha {wind}',

  // Return leg & optimizer
  returnLeg: 'Vuelta:',
  returnOff: 'No',
  viewOutbound: 'Ida',
  viewReturn: 'Ver vuelta',
  bestDaytime: 'Mejor de día',
  bestAnyHour: 'Mejor hora',
  adviceDayNow: 'Mejor franja diurna: Salir ahora ({hazard}, {rain}% lluvia prom.)',
  adviceAnyNow: 'Mejor franja: Salir ahora ({hazard}, {rain}% lluvia prom.)',
  adviceDayLater: 'Mejor franja diurna: {day} {clock} (+{hours}h · {hazard}, {rain}% lluvia)',
  adviceAnyLater: 'Mejor franja: {day} {clock} (+{hours}h · {hazard}, {rain}% lluvia)',

  // Hazards & reasons
  'hazard.clear': 'Despejado',
  'hazard.caution': 'Precaución',
  'hazard.severe': 'Severo',
  'reason.freezingRain': 'Lluvia helada',
  'reason.thunderstorm': 'Tormenta eléctrica',
  'reason.snow': 'Nieve',
  'reason.icyRoad': 'Hielo en calzada',
  'reason.heavyRain': 'Lluvia intensa',
  'reason.rain': 'Lluvia',
  'reason.fog': 'Baja visibilidad',
  'reason.crosswind': 'Viento lateral',
  'reason.gusts': 'Rachas fuertes',

  // Scale
  scaleTitle: 'Ruta',
  scaleDesc: 'Riesgo meteorológico al conducir',

  // Bottom dock
  dockAria: 'Desfase de hora de salida',
  dockReturn: 'Vuelta (+{h}h)',
  dockArriveIn: 'Llegar en +{h}h',
  dockLeaveNow: 'Salir ahora',
  dockLeaveIn: 'Salir en +{h}h',
  dockFallback: 'Clima sincronizado a lo largo de la ruta',
  modeDepart: 'Salida',
  modeArriveBy: 'Llegar antes de',
  sliderAria: 'Desfase de salida en horas',

  // Weekend Destination Finder
  weekendTitle: 'Buscador de escapadas',
  weekendRanking: 'Clasificando…',
  savedPlaces: 'Lugares guardados',
  weekendEmpty: 'Marca algunos destinos con estrella (o abre Lugares guardados) para ordenar qué viaje tiene mejor tiempo este fin de semana.',
  weekendRain: 'Lluvia {pct}%',
  planDrive: 'Planificar ruta →',
  weekendWet: 'Fin de semana lluvioso',
  weekendBreezy: 'Ventoso',
  weekendDryClear: 'Seco y despejado',
  weekendMostlyFair: 'Mayormente bueno',

  // Units & duration
  durHM: '{h} h {m} min',
  durH: '{h} h',
  durM: '{m} min',
  unitMi: '{v} mi',
  unitKm: '{v} km',

  // Data source scopes
  'source.osrm': 'Trazado de rutas por carretera, alternativas y tiempos por tramo',
  'source.openMeteo': 'Temperatura horaria, lluvia, nieve, hielo, visibilidad y rachas de viento a lo largo del recorrido',
  'source.gfs': 'Capas opcionales en vivo de intensidad de precipitación y velocidad del viento',
};
