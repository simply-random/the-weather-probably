import type { SkyMessages } from './en';

export const messages: SkyMessages = {
  title: 'The Sky, Probably',
  subtitle: 'Auroras e observação do céu',

  // Action rail
  railNight: 'Noite',
  railClear: 'Limpo',
  railAurora: 'Aurora',
  railSpace: 'Espaço',

  // Hover readout
  hoverDark: '{pct}% escuridão',
  hoverAurora: '{pct}% aurora',

  // Scale legend
  scaleSkyTitle: 'Céu',
  scaleDarknessDesc: 'Escuridão',
  scaleAuroraDesc: 'Probabilidade de aurora (%)',
  scaleDay: 'Dia',
  scaleDusk: 'Crepúsculo',
  scaleDark: 'Escuro',

  // Layers drawer
  layerAuroraClear: 'Aurora em céu limpo',
  layerAuroraClearSrc: 'OVATION × Nuvens GFS',
  layerAurora: 'Oval auroral OVATION',
  layerAuroraSrc: 'NOAA SWPC · 30 min',
  layerNight: 'Noite astronômica',
  layerNightSrc: 'Terminador solar ao vivo',

  // Place card
  magLat: 'Mag. {deg}°',
  tonightsSky: 'Céu de hoje à noite',
  auroraCloudAdj: 'Aurora (ajust. nuvens)',
  overheadPct: 'No zênite: {pct}%',
  stargazingScore: 'Observação de estrelas',
  cloudsPct: 'Nuvens: {pct}%',
  moon: 'Lua',
  nextMeteorShower: 'Próxima chuva de meteoros',
  showerPeakInDays: '{peak} (em {days} d)',
  hideHourlySky: 'Ocultar céu por hora',
  showHourlySky: 'Janela horária de observação (18 h)',
  hourlyStargazingTitle: 'Qualidade astronômica por hora',
  higherClearer: 'Maior = mais limpo',
  hourlyBarTooltip: '{hour}: {score}/100 ({clouds}% nuvens)',

  // Moon phases
  moonNew: 'Lua nova',
  moonWaxingCrescent: 'Lua crescente',
  moonFirstQuarter: 'Quarto crescente',
  moonWaxingGibbous: 'Gibosa crescente',
  moonFull: 'Lua cheia',
  moonWaningGibbous: 'Gibosa minguante',
  moonLastQuarter: 'Quarto minguante',
  moonWaningCrescent: 'Lua minguante',

  // Meteor showers
  showerQuadrantids: 'Quadrântidas',
  showerLyrids: 'Líridas',
  showerEtaAquariids: 'Eta Aquáridas',
  showerPerseids: 'Perseidas',
  showerOrionids: 'Oriônidas',
  showerLeonids: 'Leônidas',
  showerGeminids: 'Gemínidas',
  showerUrsids: 'Úrsidas',

  // Bottom Kp dock
  kpTimelineAria: 'Linha do tempo do índice Kp',
  kpSliderAria: 'Linha do tempo Kp',
  liveOvation: 'OVATION ao vivo',
  dockWind: 'Vento {speed} km/s',

  // Space Weather drawer
  spaceWeather: 'Clima espacial',
  solarWindSpeed: 'Velocidade do vento solar',
  densityValue: 'Densidade: {value} p/cm³',
  imfBzBt: 'IMF Bz / Bt',
  imfSouthwardHint: 'Componente sul (<0) impulsiona auroras',
  currentPeakKp: 'Kp atual / pico 3 dias',
  kpStormThreshold: '≥ 5 = Tempestade G1',
  noaaScales: 'Escalas NOAA',
  noaaScalesDesc: 'Geomagnética · Rádio · Solar',
  kpForecastTitle: 'Previsão planetária Kp para 3 dias',
  kpChartAria: 'Previsão Kp para 3 dias',
  kpChartEndLabel: '{date} (Kp 5 = G1)',
  peakKp: 'Pico {kp}',
  imfBzTrendTitle: 'IMF Bz (tendência de 2 horas)',

  // Data sources
  sourceAgencyUsGov: 'Domínio público do Governo dos EUA',
  sourceScopeSwpc: 'Probabilidade auroral OVATION Prime, previsão Kp planetária, vento solar DSCOVR e escalas de tempestade R/S/G',
  sourceNameGfs: 'Nuvens NOAA GFS 0,25°',
  sourceScopeGfs: 'Máscara global de nebulosidade ao vivo para visibilidade de auroras em céu limpo',
  sourceScopeOpenMeteo: 'Nebulosidade e visibilidade horárias para pontuações de observação e auroras desta noite',
};
