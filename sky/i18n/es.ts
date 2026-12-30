import type { SkyMessages } from './en';

export const messages: SkyMessages = {
  title: 'The Sky, Probably',
  subtitle: 'Auroras y observación astronómica',

  // Action rail
  railNight: 'Noche',
  railClear: 'Despej.',
  railAurora: 'Aurora',
  railSpace: 'Espacio',

  // Hover readout
  hoverDark: '{pct}% oscuridad',
  hoverAurora: '{pct}% aurora',

  // Scale legend
  scaleSkyTitle: 'Cielo',
  scaleDarknessDesc: 'Oscuridad',
  scaleAuroraDesc: 'Probabilidad de aurora (%)',
  scaleDay: 'Día',
  scaleDusk: 'Ocaso',
  scaleDark: 'Oscuro',

  // Layers drawer
  layerAuroraClear: 'Aurora en cielo despejado',
  layerAuroraClearSrc: 'OVATION × Nubes GFS',
  layerAurora: 'Óvalo auroral OVATION',
  layerAuroraSrc: 'NOAA SWPC · 30 min',
  layerNight: 'Noche astronómica',
  layerNightSrc: 'Terminador solar en vivo',

  // Place card
  magLat: 'Mag. {deg}°',
  tonightsSky: 'Cielo de esta noche',
  auroraCloudAdj: 'Aurora (ajust. por nubes)',
  overheadPct: 'En el cenit: {pct}%',
  stargazingScore: 'Observación de estrellas',
  cloudsPct: 'Nubes: {pct}%',
  moon: 'Luna',
  nextMeteorShower: 'Próxima lluvia de meteoros',
  showerPeakInDays: '{peak} (en {days} d)',
  hideHourlySky: 'Ocultar cielo por horas',
  showHourlySky: 'Ventana horaria de observación (18 h)',
  hourlyStargazingTitle: 'Calidad astronómica por hora',
  higherClearer: 'Más alto = más despejado',
  hourlyBarTooltip: '{hour}: {score}/100 ({clouds}% nubes)',

  // Moon phases
  moonNew: 'Luna nueva',
  moonWaxingCrescent: 'Luna creciente',
  moonFirstQuarter: 'Cuarto creciente',
  moonWaxingGibbous: 'Gibosa creciente',
  moonFull: 'Luna llena',
  moonWaningGibbous: 'Gibosa menguante',
  moonLastQuarter: 'Cuarto menguante',
  moonWaningCrescent: 'Luna menguante',

  // Meteor showers
  showerQuadrantids: 'Cuadrántidas',
  showerLyrids: 'Líridas',
  showerEtaAquariids: 'Eta Acuáridas',
  showerPerseids: 'Perseidas',
  showerOrionids: 'Oriónidas',
  showerLeonids: 'Leónidas',
  showerGeminids: 'Gemínidas',
  showerUrsids: 'Úrsidas',

  // Bottom Kp dock
  kpTimelineAria: 'Línea temporal del índice Kp',
  kpSliderAria: 'Línea temporal Kp',
  liveOvation: 'OVATION en vivo',
  dockWind: 'Viento {speed} km/s',

  // Space Weather drawer
  spaceWeather: 'Clima espacial',
  solarWindSpeed: 'Velocidad del viento solar',
  densityValue: 'Densidad: {value} p/cm³',
  imfBzBt: 'IMF Bz / Bt',
  imfSouthwardHint: 'Componente sur (<0) impulsa auroras',
  currentPeakKp: 'Kp actual / máximo 3 días',
  kpStormThreshold: '≥ 5 = Tormenta G1',
  noaaScales: 'Escalas NOAA',
  noaaScalesDesc: 'Geomagnética · Radio · Solar',
  kpForecastTitle: 'Pronóstico planetario Kp a 3 días',
  kpChartAria: 'Pronóstico Kp a 3 días',
  kpChartEndLabel: '{date} (Kp 5 = G1)',
  peakKp: 'Máx. {kp}',
  imfBzTrendTitle: 'IMF Bz (tendencia de 2 horas)',

  // Data sources
  sourceAgencyUsGov: 'Dominio público del Gobierno de EE. UU.',
  sourceScopeSwpc: 'Probabilidad auroral OVATION Prime, pronóstico Kp planetario, viento solar DSCOVR y escalas de tormenta R/S/G',
  sourceNameGfs: 'Nubes NOAA GFS 0,25°',
  sourceScopeGfs: 'Máscara global de nubosidad en vivo para visibilidad de auroras en cielo despejado',
  sourceScopeOpenMeteo: 'Nubosidad y visibilidad horaria para las puntuaciones de observación y auroras de esta noche',
};
