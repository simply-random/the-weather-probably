import type { TripMessages } from './en';

export const messages: TripMessages = {
  title: 'The Trip, Probably',
  subtitle: 'Meteo viaggio e weekend',

  // Action rail
  swap: 'Inverti',
  swapTitle: 'Scambia partenza e destinazione',
  overlayTitle: 'Attiva livello meteo GFS live (Off / Pioggia / Vento)',
  overlayOff: 'Livello',
  overlayRain: 'Pioggia',
  overlayWind: 'Vento',

  // Card header & tabs
  corridorAria: 'Corridoio meteo del viaggio',
  driveSummary: '{dist} · {dur} di guida',
  routing: 'Calcolo percorso…',
  fallbackNotice: 'Stima diretta (router stradale non disponibile)',
  saveDest: 'Salva destinazione',
  tabSetA: 'Partenza A',
  tabSetB: 'Arrivo B',
  tabWeekend: 'Weekend ({count})',

  // Routes & alternatives
  altRoutesAria: 'Percorsi alternativi',
  routeFastest: 'Più veloce',
  routeAlt: 'Alt. {n}',
  routeDirect: 'Stima diretta',
  routeReturn: '{label} (Ritorno)',

  // 48h outlook & heatmap
  outlookTitle: 'Previsione partenze 48 h',
  updating: 'Aggiornamento…',
  heatmapAria: 'Fascia di rischio partenza 48 ore',
  now: 'Ora',
  plusHours: '+{h}h',

  // Stop list
  stopStart: 'Partenza',
  stopArrive: 'Arrivo',
  stopLeg: 'Tratta {n}',
  nightDriving: 'Guida notturna',
  metaCrosswind: 'Vento lat. {wind}',
  metaSnow: 'Neve {cm} cm',
  metaVis: 'Vis. {vis}',
  metaGust: 'Raffica {wind}',

  // Return leg & optimizer
  returnLeg: 'Ritorno:',
  returnOff: 'Off',
  viewOutbound: 'Andata',
  viewReturn: 'Vedi ritorno',
  bestDaytime: 'Migliore di giorno',
  bestAnyHour: 'Migliore ora',
  adviceDayNow: 'Migliore fascia diurna: Parti ora ({hazard}, media {rain}% pioggia)',
  adviceAnyNow: 'Migliore fascia: Parti ora ({hazard}, media {rain}% pioggia)',
  adviceDayLater: 'Migliore fascia diurna: {day} {clock} (+{hours}h · {hazard}, {rain}% pioggia)',
  adviceAnyLater: 'Migliore fascia: {day} {clock} (+{hours}h · {hazard}, {rain}% pioggia)',

  // Hazards & reasons
  'hazard.clear': 'Sereno',
  'hazard.caution': 'Cautela',
  'hazard.severe': 'Grave',
  'reason.freezingRain': 'Pioggia gelata',
  'reason.thunderstorm': 'Temporale',
  'reason.snow': 'Neve',
  'reason.icyRoad': 'Strade ghiacciate',
  'reason.heavyRain': 'Pioggia intensa',
  'reason.rain': 'Pioggia',
  'reason.fog': 'Scarsa visibilità',
  'reason.crosswind': 'Vento laterale',
  'reason.gusts': 'Raffiche forti',

  // Scale
  scaleTitle: 'Strada',
  scaleDesc: 'Rischio meteo alla guida',

  // Bottom dock
  dockAria: 'Spostamento ora di partenza',
  dockReturn: 'Ritorno (+{h}h)',
  dockArriveIn: 'Arriva tra +{h}h',
  dockLeaveNow: 'Parti ora',
  dockLeaveIn: 'Parti tra +{h}h',
  dockFallback: 'Meteo sincronizzato lungo il percorso',
  modeDepart: 'Partenza',
  modeArriveBy: 'Arriva entro',
  sliderAria: 'Scostamento partenza in ore',

  // Weekend Destination Finder
  weekendTitle: 'Mete per il weekend',
  weekendRanking: 'Classifica…',
  savedPlaces: 'Luoghi salvati',
  weekendEmpty: 'Aggiungi qualche destinazione ai preferiti (o apri Luoghi salvati) per vedere dove sarà il meteo migliore nel weekend.',
  weekendRain: 'Pioggia {pct}%',
  planDrive: 'Pianifica viaggio →',
  weekendWet: 'Weekend piovoso',
  weekendBreezy: 'Ventoso',
  weekendDryClear: 'Asciutto e sereno',
  weekendMostlyFair: 'Per lo più buono',

  // Units & duration
  durHM: '{h} h {m} min',
  durH: '{h} h',
  durM: '{m} min',
  unitMi: '{v} mi',
  unitKm: '{v} km',

  // Data source scopes
  'source.osrm': 'Geometria del percorso stradale, alternative e tempi di percorrenza per tratta',
  'source.openMeteo': 'Temperatura oraria, pioggia, neve, ghiaccio, visibilità e raffiche di vento lungo il tragitto',
  'source.gfs': 'Livelli mappa opzionali live di intensità di precipitazione e velocità del vento',
};
