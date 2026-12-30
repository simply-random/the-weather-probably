import type { SkyMessages } from './en';

export const messages: SkyMessages = {
  title: 'The Sky, Probably',
  subtitle: 'Aurores & observation du ciel',

  // Action rail
  railNight: 'Nuit',
  railClear: 'Clair',
  railAurora: 'Aurore',
  railSpace: 'Espace',

  // Hover readout
  hoverDark: '{pct}% obscurité',
  hoverAurora: '{pct}% aurore',

  // Scale legend
  scaleSkyTitle: 'Ciel',
  scaleDarknessDesc: 'Obscurité',
  scaleAuroraDesc: "Probabilité d'aurore (%)",
  scaleDay: 'Jour',
  scaleDusk: 'Crépuscule',
  scaleDark: 'Nuit noire',

  // Layers drawer
  layerAuroraClear: 'Aurore par ciel dégagé',
  layerAuroraClearSrc: 'OVATION × Nuages GFS',
  layerAurora: 'Ovale auroral OVATION',
  layerAuroraSrc: 'NOAA SWPC · 30 min',
  layerNight: 'Nuit astronomique',
  layerNightSrc: 'Terminateur solaire en direct',

  // Place card
  magLat: 'Mag. {deg}°',
  tonightsSky: 'Ciel de cette nuit',
  auroraCloudAdj: 'Aurore (ajust. nuages)',
  overheadPct: 'Au zénith : {pct}%',
  stargazingScore: "Indice d'observation",
  cloudsPct: 'Nuages : {pct}%',
  moon: 'Lune',
  nextMeteorShower: 'Prochaine pluie de météores',
  showerPeakInDays: '{peak} (dans {days} j)',
  hideHourlySky: 'Masquer les prévisions horaires',
  showHourlySky: "Fenêtre d'observation horaire (18 h)",
  hourlyStargazingTitle: "Qualité d'observation horaire",
  higherClearer: 'Plus haut = plus dégagé',
  hourlyBarTooltip: '{hour} : {score}/100 ({clouds}% nuages)',

  // Moon phases
  moonNew: 'Nouvelle lune',
  moonWaxingCrescent: 'Premier croissant',
  moonFirstQuarter: 'Premier quartier',
  moonWaxingGibbous: 'Gibbeuse croissante',
  moonFull: 'Pleine lune',
  moonWaningGibbous: 'Gibbeuse décroissante',
  moonLastQuarter: 'Dernier quartier',
  moonWaningCrescent: 'Dernier croissant',

  // Meteor showers
  showerQuadrantids: 'Quadrantides',
  showerLyrids: 'Lyrides',
  showerEtaAquariids: 'Êta aquarides',
  showerPerseids: 'Perséides',
  showerOrionids: 'Orionides',
  showerLeonids: 'Léonides',
  showerGeminids: 'Géminides',
  showerUrsids: 'Ursides',

  // Bottom Kp dock
  kpTimelineAria: "Chronologie de l'indice Kp",
  kpSliderAria: 'Chronologie Kp',
  liveOvation: 'OVATION en direct',
  dockWind: 'Vent {speed} km/s',

  // Space Weather drawer
  spaceWeather: 'Météo spatiale',
  solarWindSpeed: 'Vitesse du vent solaire',
  densityValue: 'Densité : {value} p/cm³',
  imfBzBt: 'IMF Bz / Bt',
  imfSouthwardHint: 'Orientation sud (<0) favorable aux aurores',
  currentPeakKp: 'Kp actuel / pic 3 j',
  kpStormThreshold: '≥ 5 = Tempête G1',
  noaaScales: 'Échelles NOAA',
  noaaScalesDesc: 'Géomagnétique · Radio · Solaire',
  kpForecastTitle: 'Prévision planétaire Kp sur 3 jours',
  kpChartAria: 'Prévision Kp sur 3 jours',
  kpChartEndLabel: '{date} (Kp 5 = G1)',
  peakKp: 'Pic {kp}',
  imfBzTrendTitle: 'IMF Bz (tendance 2 heures)',

  // Data sources
  sourceAgencyUsGov: 'Domaine public du gouvernement américain',
  sourceScopeSwpc: "Probabilité d'aurores OVATION Prime, prévision Kp planétaire, vent solaire DSCOVR et échelles d'orages R/S/G",
  sourceNameGfs: 'Nuages NOAA GFS 0,25°',
  sourceScopeGfs: "Masque mondial de nébulosité en direct pour la visibilité des aurores par ciel dégagé",
  sourceScopeOpenMeteo: "Nébulosité et visibilité horaires pour les scores d'observation et d'aurores de cette nuit",
};
