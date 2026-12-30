import type { TripMessages } from './en';

export const messages: TripMessages = {
  title: 'The Trip, Probably',
  subtitle: 'Météo routière et week-end',

  // Action rail
  swap: 'Inverser',
  swapTitle: 'Inverser départ et destination',
  overlayTitle: 'Activer la couche météo GFS en direct (Non / Pluie / Vent)',
  overlayOff: 'Couche',
  overlayRain: 'Pluie',
  overlayWind: 'Vent',

  // Card header & tabs
  corridorAria: 'Corridor météo du trajet',
  driveSummary: '{dist} · {dur} de route',
  routing: 'Calcul d’itinéraire…',
  fallbackNotice: 'Estimation directe (calculateur routier indisponible)',
  saveDest: 'Enregistrer la destination',
  tabSetA: 'Départ A',
  tabSetB: 'Arrivée B',
  tabWeekend: 'Week-end ({count})',

  // Routes & alternatives
  altRoutesAria: 'Itinéraires alternatifs',
  routeFastest: 'Le plus rapide',
  routeAlt: 'Alt. {n}',
  routeDirect: 'Estimation directe',
  routeReturn: '{label} (Retour)',

  // 48h outlook & heatmap
  outlookTitle: 'Aperçu des départs 48 h',
  updating: 'Mise à jour…',
  heatmapAria: 'Bande de risque de départ sur 48 heures',
  now: 'Maintenant',
  plusHours: '+{h}h',

  // Stop list
  stopStart: 'Départ',
  stopArrive: 'Arrivée',
  stopLeg: 'Étape {n}',
  nightDriving: 'Conduite de nuit',
  metaCrosswind: 'Vent lat. {wind}',
  metaSnow: 'Neige {cm} cm',
  metaVis: 'Vis. {vis}',
  metaGust: 'Rafale {wind}',

  // Return leg & optimizer
  returnLeg: 'Trajet retour :',
  returnOff: 'Non',
  viewOutbound: 'Aller',
  viewReturn: 'Voir le retour',
  bestDaytime: 'Meilleur de jour',
  bestAnyHour: 'Meilleure heure',
  adviceDayNow: 'Meilleur créneau diurne : Partir maintenant ({hazard}, {rain}% pluie moy.)',
  adviceAnyNow: 'Meilleur créneau : Partir maintenant ({hazard}, {rain}% pluie moy.)',
  adviceDayLater: 'Meilleur créneau diurne : {day} {clock} (+{hours}h · {hazard}, {rain}% pluie)',
  adviceAnyLater: 'Meilleur créneau : {day} {clock} (+{hours}h · {hazard}, {rain}% pluie)',

  // Hazards & reasons
  'hazard.clear': 'Dégagé',
  'hazard.caution': 'Vigilance',
  'hazard.severe': 'Sévère',
  'reason.freezingRain': 'Pluie verglaçante',
  'reason.thunderstorm': 'Orage',
  'reason.snow': 'Neige',
  'reason.icyRoad': 'Verglas',
  'reason.heavyRain': 'Forte pluie',
  'reason.rain': 'Pluie',
  'reason.fog': 'Faible visibilité',
  'reason.crosswind': 'Vent latéral',
  'reason.gusts': 'Fortes rafales',

  // Scale
  scaleTitle: 'Route',
  scaleDesc: 'Risque météo routier',

  // Bottom dock
  dockAria: 'Décalage de l’heure de départ',
  dockReturn: 'Retour (+{h}h)',
  dockArriveIn: 'Arriver dans +{h}h',
  dockLeaveNow: 'Partir maintenant',
  dockLeaveIn: 'Partir dans +{h}h',
  dockFallback: 'Météo synchronisée le long du trajet',
  modeDepart: 'Départ',
  modeArriveBy: 'Arriver pour',
  sliderAria: 'Décalage de départ en heures',

  // Weekend Destination Finder
  weekendTitle: 'Idées week-end',
  weekendRanking: 'Classement…',
  savedPlaces: 'Lieux enregistrés',
  weekendEmpty: 'Ajoutez quelques destinations en favoris (ou ouvrez Lieux enregistrés) pour classer celles qui auront la meilleure météo ce week-end.',
  weekendRain: 'Pluie {pct}%',
  planDrive: 'Planifier le trajet →',
  weekendWet: 'Week-end humide',
  weekendBreezy: 'Venteux',
  weekendDryClear: 'Sec et dégagé',
  weekendMostlyFair: 'Plutôt clément',

  // Units & duration
  durHM: '{h} h {m} min',
  durH: '{h} h',
  durM: '{m} min',
  unitMi: '{v} mi',
  unitKm: '{v} km',

  // Data source scopes
  'source.osrm': 'Tracé routier, itinéraires alternatifs et durées par tronçon',
  'source.openMeteo': 'Température horaire, pluie, neige, verglas, visibilité et rafales de vent le long de l’itinéraire',
  'source.gfs': 'Couches cartographiques en direct optionnelles de précipitations et de vitesse du vent',
};
