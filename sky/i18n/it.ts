import type { SkyMessages } from './en';

export const messages: SkyMessages = {
  title: 'The Sky, Probably',
  subtitle: 'Aurore e osservazione del cielo',

  // Action rail
  railNight: 'Notte',
  railClear: 'Sereno',
  railAurora: 'Aurora',
  railSpace: 'Spazio',

  // Hover readout
  hoverDark: '{pct}% buio',
  hoverAurora: '{pct}% aurora',

  // Scale legend
  scaleSkyTitle: 'Cielo',
  scaleDarknessDesc: 'Oscurità',
  scaleAuroraDesc: 'Probabilità di aurora (%)',
  scaleDay: 'Giorno',
  scaleDusk: 'Crepuscolo',
  scaleDark: 'Buio',

  // Layers drawer
  layerAuroraClear: 'Aurora a cielo sereno',
  layerAuroraClearSrc: 'OVATION × Nuvole GFS',
  layerAurora: 'Ovale aurorale OVATION',
  layerAuroraSrc: 'NOAA SWPC · 30 min',
  layerNight: 'Notte astronomica',
  layerNightSrc: 'Terminatore solare dal vivo',

  // Place card
  magLat: 'Mag. {deg}°',
  tonightsSky: 'Cielo di stasera',
  auroraCloudAdj: 'Aurora (con copertura nuvolosa)',
  overheadPct: 'Allo zenit: {pct}%',
  stargazingScore: 'Osservazione stelle',
  cloudsPct: 'Nuvole: {pct}%',
  moon: 'Luna',
  nextMeteorShower: 'Prossimo sciame meteorico',
  showerPeakInDays: '{peak} (tra {days} g)',
  hideHourlySky: 'Nascondi cielo orario',
  showHourlySky: 'Finestra oraria di osservazione (18 h)',
  hourlyStargazingTitle: 'Qualità osservazione oraria',
  higherClearer: 'Più alto = più sereno',
  hourlyBarTooltip: '{hour}: {score}/100 ({clouds}% nuvole)',

  // Moon phases
  moonNew: 'Luna nuova',
  moonWaxingCrescent: 'Luna crescente',
  moonFirstQuarter: 'Primo quarto',
  moonWaxingGibbous: 'Gibbosa crescente',
  moonFull: 'Luna piena',
  moonWaningGibbous: 'Gibbosa calante',
  moonLastQuarter: 'Ultimo quarto',
  moonWaningCrescent: 'Luna calante',

  // Meteor showers
  showerQuadrantids: 'Quadrantidi',
  showerLyrids: 'Liridi',
  showerEtaAquariids: 'Eta Aquaridi',
  showerPerseids: 'Perseidi',
  showerOrionids: 'Orionidi',
  showerLeonids: 'Leonidi',
  showerGeminids: 'Geminidi',
  showerUrsids: 'Ursidi',

  // Bottom Kp dock
  kpTimelineAria: 'Sequenza temporale indice Kp',
  kpSliderAria: 'Sequenza temporale Kp',
  liveOvation: 'OVATION dal vivo',
  dockWind: 'Vento {speed} km/s',

  // Space Weather drawer
  spaceWeather: 'Meteo spaziale',
  solarWindSpeed: 'Velocità del vento solare',
  densityValue: 'Densità: {value} p/cm³',
  imfBzBt: 'IMF Bz / Bt',
  imfSouthwardHint: 'Componente sud (<0) favorisce le aurore',
  currentPeakKp: 'Kp attuale / picco 3 g',
  kpStormThreshold: '≥ 5 = Tempesta G1',
  noaaScales: 'Scale NOAA',
  noaaScalesDesc: 'Geomagnetica · Radio · Solare',
  kpForecastTitle: 'Previsione planetaria Kp a 3 giorni',
  kpChartAria: 'Previsione Kp a 3 giorni',
  kpChartEndLabel: '{date} (Kp 5 = G1)',
  peakKp: 'Picco {kp}',
  imfBzTrendTitle: 'IMF Bz (andamento 2 ore)',

  // Data sources
  sourceAgencyUsGov: 'Pubblico dominio del Governo USA',
  sourceScopeSwpc: 'Probabilità aurorale OVATION Prime, previsione Kp planetaria, vento solare DSCOVR e scale di tempesta R/S/G',
  sourceNameGfs: 'Nuvole NOAA GFS 0,25°',
  sourceScopeGfs: 'Maschera globale di nuvolosità dal vivo per la visibilità delle aurore a cielo sereno',
  sourceScopeOpenMeteo: 'Nuvolosità e visibilità orarie per i punteggi di osservazione stellare e aurore di stasera',
};
