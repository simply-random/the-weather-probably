import type { TripMessages } from './en';

export const messages: TripMessages = {
  title: 'The Trip, Probably',
  subtitle: 'Routen- & Wochenendwetter',

  // Action rail
  swap: 'Tauschen',
  swapTitle: 'Start und Ziel tauschen',
  overlayTitle: 'Live-GFS-Wetterebene umschalten (Aus / Regen / Wind)',
  overlayOff: 'Ebene',
  overlayRain: 'Regen',
  overlayWind: 'Wind',

  // Card header & tabs
  corridorAria: 'Wetterkorridor der Route',
  driveSummary: '{dist} · {dur} Fahrt',
  routing: 'Route wird berechnet…',
  fallbackNotice: 'Luftlinien-Schätzung (Routenplaner nicht erreichbar)',
  saveDest: 'Ziel speichern',
  tabSetA: 'Start A',
  tabSetB: 'Ziel B',
  tabWeekend: 'Wochenende ({count})',

  // Routes & alternatives
  altRoutesAria: 'Alternativrouten',
  routeFastest: 'Schnellste',
  routeAlt: 'Alt. {n}',
  routeDirect: 'Direktschätzung',
  routeReturn: '{label} (Rückfahrt)',

  // 48h outlook & heatmap
  outlookTitle: '48-Std.-Abfahrtsausblick',
  updating: 'Aktualisiere…',
  heatmapAria: '48-Stunden-Abfahrtsrisiko',
  now: 'Jetzt',
  plusHours: '+{h}h',

  // Stop list
  stopStart: 'Start',
  stopArrive: 'Ankunft',
  stopLeg: 'Abschnitt {n}',
  nightDriving: 'Nachtfahrt',
  metaCrosswind: 'Seitenwind {wind}',
  metaSnow: 'Schnee {cm} cm',
  metaVis: 'Sicht {vis}',
  metaGust: 'Böen {wind}',

  // Return leg & optimizer
  returnLeg: 'Rückfahrt:',
  returnOff: 'Aus',
  viewOutbound: 'Hinfahrt',
  viewReturn: 'Rückfahrt ansehen',
  bestDaytime: 'Beste Tageszeit',
  bestAnyHour: 'Beste Zeit (24h)',
  adviceDayNow: 'Bestes Tagesfenster: Jetzt starten ({hazard}, Ø {rain}% Regen)',
  adviceAnyNow: 'Bestes Fenster: Jetzt starten ({hazard}, Ø {rain}% Regen)',
  adviceDayLater: 'Bestes Tagesfenster: {day} {clock} (+{hours}h · {hazard}, {rain}% Regen)',
  adviceAnyLater: 'Bestes Fenster: {day} {clock} (+{hours}h · {hazard}, {rain}% Regen)',

  // Hazards & reasons
  'hazard.clear': 'Frei',
  'hazard.caution': 'Vorsicht',
  'hazard.severe': 'Gefahr',
  'reason.freezingRain': 'Eisregen',
  'reason.thunderstorm': 'Gewitter',
  'reason.snow': 'Schnee',
  'reason.icyRoad': 'Glätte',
  'reason.heavyRain': 'Starkregen',
  'reason.rain': 'Regen',
  'reason.fog': 'Schlechte Sicht',
  'reason.crosswind': 'Seitenwind',
  'reason.gusts': 'Starke Böen',

  // Scale
  scaleTitle: 'Straße',
  scaleDesc: 'Wettergefahr im Straßenverkehr',

  // Bottom dock
  dockAria: 'Abfahrtszeitpunkt',
  dockReturn: 'Rückfahrt (+{h}h)',
  dockArriveIn: 'Ankunft in +{h}h',
  dockLeaveNow: 'Jetzt starten',
  dockLeaveIn: 'Abfahrt in +{h}h',
  dockFallback: 'Zeitversetztes Wetter entlang der Route',
  modeDepart: 'Abfahrt',
  modeArriveBy: 'Ankunft bis',
  sliderAria: 'Abfahrtsversatz in Stunden',

  // Weekend Destination Finder
  weekendTitle: 'Wochenendziel-Finder',
  weekendRanking: 'Bewerte…',
  savedPlaces: 'Gespeicherte Orte',
  weekendEmpty: 'Markiere ein paar Ziele mit einem Stern (oder öffne Gespeicherte Orte), um das beste Wochenendwetter zu vergleichen.',
  weekendRain: 'Regen {pct}%',
  planDrive: 'Fahrt planen →',
  weekendWet: 'Nasses Wochenende',
  weekendBreezy: 'Windig',
  weekendDryClear: 'Trocken & klar',
  weekendMostlyFair: 'Meist freundlich',

  // Units & duration
  durHM: '{h} Std. {m} Min.',
  durH: '{h} Std.',
  durM: '{m} Min.',
  unitMi: '{v} mi',
  unitKm: '{v} km',

  // Data source scopes
  'source.osrm': 'Streckenverlauf, Alternativrouten und Fahrzeiten pro Abschnitt',
  'source.openMeteo': 'Stündliche Temperatur, Regen, Schnee, Glätte, Sichtweite und Windböen entlang der Route',
  'source.gfs': 'Optionale Live-Kartenebenen für Niederschlagsrate und Windgeschwindigkeit',
};
