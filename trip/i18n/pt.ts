import type { TripMessages } from './en';

export const messages: TripMessages = {
  title: 'The Trip, Probably',
  subtitle: 'Clima na estrada e fim de semana',

  // Action rail
  swap: 'Inverter',
  swapTitle: 'Inverter origem e destino',
  overlayTitle: 'Alternar camada GFS ao vivo (Off / Chuva / Vento)',
  overlayOff: 'Camada',
  overlayRain: 'Chuva',
  overlayWind: 'Vento',

  // Card header & tabs
  corridorAria: 'Corredor climático da viagem',
  driveSummary: '{dist} · {dur} de viagem',
  routing: 'Calculando rota…',
  fallbackNotice: 'Estimativa direta (roteador viário indisponível)',
  saveDest: 'Salvar destino',
  tabSetA: 'Origem A',
  tabSetB: 'Destino B',
  tabWeekend: 'Fim de sem. ({count})',

  // Routes & alternatives
  altRoutesAria: 'Rotas alternativas',
  routeFastest: 'Mais rápida',
  routeAlt: 'Alt. {n}',
  routeDirect: 'Estimativa direta',
  routeReturn: '{label} (Volta)',

  // 48h outlook & heatmap
  outlookTitle: 'Previsão de saída 48 h',
  updating: 'Atualizando…',
  heatmapAria: 'Faixa de risco de saída em 48 horas',
  now: 'Agora',
  plusHours: '+{h}h',

  // Stop list
  stopStart: 'Partida',
  stopArrive: 'Chegada',
  stopLeg: 'Trecho {n}',
  nightDriving: 'Direção noturna',
  metaCrosswind: 'Vento lat. {wind}',
  metaSnow: 'Neve {cm} cm',
  metaVis: 'Vis. {vis}',
  metaGust: 'Rajada {wind}',

  // Return leg & optimizer
  returnLeg: 'Volta:',
  returnOff: 'Não',
  viewOutbound: 'Ida',
  viewReturn: 'Ver volta',
  bestDaytime: 'Melhor de dia',
  bestAnyHour: 'Melhor hora',
  adviceDayNow: 'Melhor janela diurna: Sair agora ({hazard}, média {rain}% chuva)',
  adviceAnyNow: 'Melhor janela: Sair agora ({hazard}, média {rain}% chuva)',
  adviceDayLater: 'Melhor janela diurna: {day} {clock} (+{hours}h · {hazard}, {rain}% chuva)',
  adviceAnyLater: 'Melhor janela: {day} {clock} (+{hours}h · {hazard}, {rain}% chuva)',

  // Hazards & reasons
  'hazard.clear': 'Livre',
  'hazard.caution': 'Atenção',
  'hazard.severe': 'Severo',
  'reason.freezingRain': 'Chuva congelante',
  'reason.thunderstorm': 'Tempestade',
  'reason.snow': 'Neve',
  'reason.icyRoad': 'Pista com gelo',
  'reason.heavyRain': 'Chuva forte',
  'reason.rain': 'Chuva',
  'reason.fog': 'Baixa visibilidade',
  'reason.crosswind': 'Vento lateral',
  'reason.gusts': 'Rajadas fortes',

  // Scale
  scaleTitle: 'Estrada',
  scaleDesc: 'Risco climático ao dirigir',

  // Bottom dock
  dockAria: 'Deslocamento do horário de saída',
  dockReturn: 'Volta (+{h}h)',
  dockArriveIn: 'Chegar em +{h}h',
  dockLeaveNow: 'Sair agora',
  dockLeaveIn: 'Sair em +{h}h',
  dockFallback: 'Clima sincronizado ao longo da rota',
  modeDepart: 'Partida',
  modeArriveBy: 'Chegar até',
  sliderAria: 'Deslocamento de partida em horas',

  // Weekend Destination Finder
  weekendTitle: 'Destinos para o fim de semana',
  weekendRanking: 'Classificando…',
  savedPlaces: 'Locais salvos',
  weekendEmpty: 'Favorite alguns destinos (ou abra Locais salvos) para classificar qual viagem tem o melhor clima no próximo fim de semana.',
  weekendRain: 'Chuva {pct}%',
  planDrive: 'Planejar viagem →',
  weekendWet: 'Fim de semana chuvoso',
  weekendBreezy: 'Ventoso',
  weekendDryClear: 'Seco e aberto',
  weekendMostlyFair: 'Predominantemente bom',

  // Units & duration
  durHM: '{h} h {m} min',
  durH: '{h} h',
  durM: '{m} min',
  unitMi: '{v} mi',
  unitKm: '{v} km',

  // Data source scopes
  'source.osrm': 'Geometria de rotas rodoviárias, alternativas e duração por trecho',
  'source.openMeteo': 'Temperatura horária, chuva, neve, gelo, visibilidade e rajadas de vento ao longo da rota',
  'source.gfs': 'Camadas opcionais ao vivo de taxa de precipitação e velocidade do vento',
};
